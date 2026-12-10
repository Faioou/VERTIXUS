'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { URL } = require('url');
const ROOT = __dirname;
const DATA = path.join(ROOT,'data');
const BACKUPS = path.join(ROOT,'.local-backups');
const IMAGE_DIR = path.join(ROOT,'imagens');
const PORT = process.env.PORT || 3000;
const stores = {'/api/questions': 'perguntas.json','/api/expressions':'expressoes.json'};
const META = '__physics_chapters_catalogue_v1__';
const MAX_BYTES = 64*1024*1024;
function fail(status,message){const e=new Error(message);e.status=status;throw e;}
function send(res,status,body,type='application/json; charset=utf-8',headers={}){
 if(res.destroyed||res.headersSent)return;
 res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store',...headers});
 res.end(type.startsWith('application/json')?JSON.stringify(body):body);
}
const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
function validateRows(rows,kind){
 if(!Array.isArray(rows))fail(422,'A base tem de ser uma lista JSON.');
 const ids=new Set();
 for(const row of rows){
   if(!row||typeof row!=='object'||Array.isArray(row)||!['string','number'].includes(typeof row.id)||!String(row.id).trim())fail(422,'Registo sem identificador válido.');
   const id=String(row.id);
   if(ids.has(id))fail(422,`Identificador duplicado: ${id}.`);ids.add(id);
   if(kind==='perguntas.json'){
     if(id===META&&row.grupo==='__metadata__'){
       if(!Array.isArray(row.capitulos)||row.capitulos.some(c=>typeof c!=='string'))fail(422,'Catálogo de capítulos inválido.');
     }else if(typeof row.pergunta!=='string'||!row.pergunta.trim()||!['fill','choice','correct'].includes(row.tipo))fail(422,`Pergunta inválida: ${id}.`);
   }else if(typeof row.definicao!=='string'||!row.definicao.trim()||typeof row.expressao!=='string'||!row.expressao.trim())fail(422,`Expressão inválida: ${id}.`);
 }
 return rows;
}
function readStore(kind){
 const file=path.join(DATA,kind);let bytes,rows;
 try{bytes=fs.readFileSync(file);rows=JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/,''));validateRows(rows,kind);}
 catch(e){console.error('Leitura recusada:',kind,e.message);fail(503,`Não foi possível ler/validar data/${kind}. A gravação está bloqueada para proteger os dados. Verifique o ficheiro ou as cópias de segurança. (${e.message})`);}
 return {file,bytes,rows,revision:digest(bytes)};
}
function durableNew(file,bytes){
 let fd;
 try{fd=fs.openSync(file,'wx');fs.writeFileSync(fd,bytes);fs.fsyncSync(fd);}
 finally{if(fd!==undefined)fs.closeSync(fd);}
}
function syncDir(dir){if(process.platform==='win32')return;let fd;try{fd=fs.openSync(dir,'r');fs.fsyncSync(fd);}finally{if(fd!==undefined)fs.closeSync(fd);}}
// Uma cópia por versão de conteúdo: a versão confirmada da gravação anterior
// já é a cópia prévia da gravação seguinte. Não duplicar desnecessariamente.
function ensureBackup(dir,bytes,revision){
 const file=path.join(dir,revision+'.json');
 if(fs.existsSync(file)){
   if(digest(fs.readFileSync(file))!==revision)fail(500,'Foi encontrada uma cópia de segurança danificada. Verifique a pasta de cópias.');
   return;
 }
 const temp=path.join(dir,'.'+revision+'-'+crypto.randomUUID()+'.tmp');
 try{
   durableNew(temp,bytes);
   if(digest(fs.readFileSync(temp))!==revision)fail(500,'A cópia de segurança não foi confirmada.');
   fs.renameSync(temp,file);syncDir(dir);
 }finally{try{fs.unlinkSync(temp);}catch(e){if(e.code!=='ENOENT')console.error(e.message);}}
}
function commit(kind,body){
 const before=readStore(kind);
 if(!body||typeof body!=='object'||Array.isArray(body)||typeof body.revision!=='string')fail(428,'Atualize o servidor e a página (Ctrl+F5). É obrigatória uma revisão válida antes de gravar.');
 if(body.revision!==before.revision)fail(409,'A base foi alterada noutra aba ou processo. Nada foi sobrescrito. Copie a sua edição antes de atualizar a página.');
 const upserts=body.upserts, removes=body.removes;
 if(!Array.isArray(upserts)||!Array.isArray(removes)||removes.some(x=>typeof x!=='string'))fail(400,'Operação de gravação inválida.');
 validateRows(upserts,kind);
 const ids=new Set(before.rows.map(q=>String(q.id)));
 const del=new Set(removes);
 if(del.size!==removes.length||removes.some(id=>!ids.has(id)||id===META)||upserts.some(q=>del.has(String(q.id))))fail(422,'Eliminação não autorizada ou incoerente.');
 const map=new Map(upserts.map(q=>[String(q.id),q]));
 const next=before.rows.filter(q=>!del.has(String(q.id))).map(q=>map.get(String(q.id))||q);
 for(const q of upserts)if(!ids.has(String(q.id)))next.push(q);
 validateRows(next,kind);
 if(next.length!==before.rows.length-del.size+upserts.filter(q=>!ids.has(String(q.id))).length)fail(500,'Contagem de registos incoerente.');
 if(!upserts.length&&!removes.length)return {ok:true,count:next.length,revision:before.revision,verified:true};
 const bytes=Buffer.from(JSON.stringify(next,null,2)+'\n','utf8');
 const revision=digest(bytes);
 const token=new Date().toISOString().replace(/[:.]/g,'-')+'-'+crypto.randomUUID();
 const backupDir=path.join(BACKUPS,kind.replace('.json',''));
 fs.mkdirSync(backupDir,{recursive:true});
 const ignore=path.join(BACKUPS,'.gitignore');
 if(!fs.existsSync(ignore))try{fs.writeFileSync(ignore,'*\n!.gitignore\n',{flag:'wx'});}catch(e){if(e.code!=='EEXIST')throw e;}
 ensureBackup(backupDir,before.bytes,before.revision);
 syncDir(BACKUPS);
 const temp=path.join(DATA,'.'+kind+'.'+token+'.tmp');
 try{
   durableNew(temp,bytes);
   if(digest(fs.readFileSync(temp))!==revision)fail(500,'A gravação temporária não passou na verificação.');
   if(digest(fs.readFileSync(before.file))!==before.revision)fail(409,'O ficheiro mudou durante a gravação. Nada foi sobrescrito.');
   fs.renameSync(temp,before.file);
   syncDir(DATA);
   const after=readStore(kind);
   if(after.revision!==revision||after.rows.length!==next.length)fail(500,'Não foi possível confirmar a gravação. Existe uma cópia de segurança.');
   // Conservar também a versão acabada de confirmar (inclui novas perguntas).
   ensureBackup(backupDir,after.bytes,revision);
   return {ok:true,count:after.rows.length,revision,verified:true};
 }finally{try{fs.unlinkSync(temp);}catch(e){if(e.code!=='ENOENT')console.error(e.message);}}
}
function collectJSON(req){return new Promise((resolve,reject)=>{
 let size=0,chunks=[],tooLarge=false;
 req.on('data',c=>{size+=c.length;if(size>MAX_BYTES){tooLarge=true;chunks=[];}else if(!tooLarge)chunks.push(c);});
 req.on('end',()=>{if(tooLarge)return reject(Object.assign(new Error('Pedido demasiado grande.'),{status:413}));try{resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));}catch{reject(Object.assign(new Error('JSON inválido.'),{status:400}));}});
 req.on('error',reject);req.on('aborted',()=>reject(new Error('Pedido interrompido.')));
});}
function staticFile(reqPath,res){
 let rel=decodeURIComponent(reqPath);if(rel==='/')rel='/index.html';
 const file=path.resolve(ROOT,'.'+rel);
 const relative=path.relative(ROOT,file);
 if(relative.startsWith('..')||path.isAbsolute(relative)||relative.split(path.sep).some(p=>p.startsWith('.')))return send(res,403,'Forbidden','text/plain');
 if(!fs.existsSync(file)||!fs.statSync(file).isFile())return send(res,404,'Not found','text/plain');
 const types={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.svg':'image/svg+xml','.gif':'image/gif'};
 res.writeHead(200,{'Content-Type':types[path.extname(file).toLowerCase()]||'application/octet-stream','Cache-Control':'no-cache'});
 const stream=fs.createReadStream(file);stream.on('error',()=>res.destroy());stream.pipe(res);
}
const server=http.createServer(async(req,res)=>{
 try{
  const u=new URL(req.url,'http://localhost');const kind=stores[u.pathname];
  if(kind){
   if(req.method==='GET'){const data=readStore(kind);return send(res,200,data.rows,'application/json; charset=utf-8',{'X-Data-Revision':data.revision});}
   if(req.method==='PATCH'){const body=await collectJSON(req);return send(res,200,commit(kind,body));}
   if(req.method==='PUT'){await collectJSON(req);fail(428,'Esta versão antiga não pode gravar a base completa. Atualize a página e os ficheiros da aplicação.');}
   fail(405,'Método não permitido.');
  }
  if(u.pathname==='/api/upload-image'&&req.method==='POST'){
   const body=await collectJSON(req);const match=typeof body.dataUrl==='string'&&body.dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=\r\n]+)$/);
   if(!match||typeof body.filename!=='string')fail(400,'Imagem inválida.');
   const name=crypto.randomUUID()+'-'+path.basename(body.filename).replace(/[^a-zA-Z0-9._-]/g,'-');
   fs.mkdirSync(IMAGE_DIR,{recursive:true});const bytes=Buffer.from(match[2],'base64');if(!bytes.length)fail(400,'Imagem vazia.');
   durableNew(path.join(IMAGE_DIR,name),bytes);syncDir(IMAGE_DIR);return send(res,200,{ok:true,path:`imagens/${name}`});
  }
  return staticFile(u.pathname,res);
 }catch(e){console.error(e.message);send(res,e.status||500,{error:e.status?e.message:'Falha de gravação/leitura. Não foi confirmada a operação; consulte o terminal e as cópias de segurança.'});}
});
server.listen(PORT,()=>console.log(`Código da Estrada PT: http://localhost:${PORT}\nGravação verificada e cópias de segurança locais ativas.`));
