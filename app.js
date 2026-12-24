const IS_ADMIN = ['localhost','127.0.0.1'].includes(location.hostname);
let questions = [];
// A revisão corresponde aos bytes que o servidor leu, antes de qualquer migração local.
const durableStores={questions:{revision:null,rows:null,busy:false},expressions:{revision:null,rows:null,busy:false}};
let newQuestionId=null, expressionSaveInFlight=false, newExpressionId=null, questionsLoading=true;
let inlineImageUploads=0,generalImageReads=0;
function freshRecordId(prefix){return prefix+'-'+(globalThis.crypto?.randomUUID?.()||Date.now()+'-'+Math.random().toString(36).slice(2));}
async function readDurableStore(name,response){
 if(!response.ok){const error=await response.json().catch(()=>({}));throw new Error(error.error||'Não foi possível carregar a base.');}
 const rows=await response.json();if(!Array.isArray(rows))throw new Error('Formato inválido da base.');
 const ids=new Set();for(const q of rows){const id=String(q?.id??'');if(!id||ids.has(id))throw new Error('Base com identificadores inválidos ou duplicados.');ids.add(id);}
 if(IS_ADMIN){const revision=response.headers.get('X-Data-Revision');if(!revision)throw new Error('Servidor desatualizado. Instale o novo server.js e reinicie o servidor.');durableStores[name].revision=revision;durableStores[name].rows=JSON.parse(JSON.stringify(rows));}
 return rows;
}
async function writeDurableStore(name,next,explicitDeletes=[]){
 const store=durableStores[name];
 if(!IS_ADMIN||!store.revision||!store.rows)throw new Error('Base não carregada com segurança. A gravação foi bloqueada.');
 if(store.busy)throw new Error('Outra gravação está em curso. Tente novamente.');
 store.busy=true;
 try{
   const snapshot=JSON.parse(JSON.stringify(next));
   const old=new Map(store.rows.map(q=>[String(q.id),q]));
   const ids=new Set(snapshot.map(q=>String(q.id)));
   if(ids.size!==snapshot.length)throw new Error('Foram detetados identificadores duplicados. Nada foi gravado.');
   const removes=[...old.keys()].filter(id=>!ids.has(id));
   if(removes.length!==explicitDeletes.length||removes.some(id=>!explicitDeletes.includes(id)))throw new Error('A operação iria eliminar registos sem autorização. Nada foi gravado.');
   const upserts=snapshot.filter(q=>!old.has(String(q.id))||JSON.stringify(old.get(String(q.id)))!==JSON.stringify(q));
   if(!upserts.length&&!removes.length)return;
   const response=await fetch('/api/'+name,{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:store.revision,upserts,removes})});
   const ack=await response.json().catch(()=>({}));
   if(!response.ok)throw new Error(ack.error||'A gravação não foi confirmada.');
   if(ack.ok!==true||ack.verified!==true||typeof ack.revision!=='string'||ack.count!==snapshot.length)throw new Error('A confirmação do servidor é inválida. A edição foi conservada.');
   store.revision=ack.revision;store.rows=snapshot;
 }finally{store.busy=false;}
}
function questionWriteBusy(){return questionsLoading||durableStores.questions.busy||questionSaveInFlight||physicsChapterSaving;}
function bankWriteError(e){alert(e.message||'Não foi possível confirmar a gravação.');}
const PENDING_QUESTION_KEY='codigoEstrada.pendingQuestionWrite.v1';
function pendingQuestion(){try{return JSON.parse(sessionStorage.getItem(PENDING_QUESTION_KEY)||'null');}catch{return null;}}
function recordPendingQuestion(q){try{sessionStorage.setItem(PENDING_QUESTION_KEY,JSON.stringify(q));}catch(e){console.warn('Não foi possível conservar o rascunho na sessão.',e);}updatePendingDraftButton();}
function clearPendingQuestion(id){try{if(String(pendingQuestion()?.id)===String(id))sessionStorage.removeItem(PENDING_QUESTION_KEY);}catch{}updatePendingDraftButton();}
function updatePendingDraftButton(){const b=document.getElementById('recoverPendingQuestion');if(b)b.hidden=!IS_ADMIN||!pendingQuestion();}
function recoverPendingQuestion(){
 if(!IS_ADMIN||questionWriteBusy()||!durableStores.questions.revision)return;
 const q=pendingQuestion();if(!q)return;
 const saved=questions.find(x=>String(x.id)===String(q.id));
 if(saved&&JSON.stringify(saved)===JSON.stringify(q)){clearPendingQuestion(q.id);alert('Este rascunho já corresponde à pergunta guardada.');return;}
 if(!confirm('Reabrir a última gravação não confirmada? Se a pergunta já existir, compare o conteúdo antes de guardar. O rascunho atual do editor será substituído.'))return;
 loadQuestionIntoEditor(q,!!saved);
 saveMsg('Rascunho recuperado. Reveja-o antes de guardar.',true);
}


let currentImage = '';
let correct = 0;
let answered = 0;
let expressions = [];
let exprCorrect = 0;
let exprAnswered = 0;
let expressionPendingIds = [];
let currentExpressionId = null;
let previousExpressionId = null;
let trainingPendingIds = [];
let currentTrainingId = null;
let previousTrainingId = null;
let currentChoiceOrder = [];
let questionEditContext = null;
let practicePendingIds = [];
let currentPracticeId = null;
let previousPracticeId = null;
let practiceCorrect = 0;
let practiceAnswered = 0;
let currentPracticeChoiceOrder = [];

let croatianPendingIds=[];
let croatianCorrect=0;
let croatianAnswered=0;
let currentCroatianId=null;
let previousCroatianId=null;
let currentCroatianChoiceOrder=[];
let croatianMasteredIds=new Set();
const CROATIAN_PROGRESS_KEY='codigoEstrada.croatianProgress.v1';

let physicsPendingIds=[];
let physicsCorrect=0;
let physicsAnswered=0;
let currentPhysicsId=null;
let previousPhysicsId=null;
let currentPhysicsChoiceOrder=[];
let physicsMasteredIds=new Set();
const PHYSICS_PROGRESS_KEY='codigoEstrada.physicsProgress.v1';
const PHYSICS_CATEGORY_SELECTION_KEY='codigoEstrada.physicsCategorySelection.v1';
const PHYSICS_CATEGORY_PROGRESS_PREFIX='codigoEstrada.physicsCategoryProgress.v1:';
let physicsSelectedCategories=[];
let physicsCategorySelectionLoaded=false;


const PHYSICS_SEED_FORMULAS={"phy-seed-0001":{"formula":"[[q]] = \\frac{\\Delta Q}{\\Delta t}","units":["W","watt","watts"],"kind":"original","focus":"q"},"phy-seed-0002":{"formula":"[[ΔQ|Delta Q]] = q \\Delta t","units":["J","joule","joules"],"kind":"derivada","focus":"ΔQ"},"phy-seed-0003":{"formula":"[[Δt|Delta t]] = \\frac{\\Delta Q}{q}","units":["s","segundo","segundos"],"kind":"derivada","focus":"Δt"},"phy-seed-0004":{"formula":"[[q]] = \\frac{k A \\Delta T}{\\Delta x}","units":["W","watt","watts"],"kind":"original","focus":"q"},"phy-seed-0005":{"formula":"[[ΔT|Delta T]] = \\frac{q \\Delta x}{\\left(k A\\right)}","units":["K","kelvin"],"kind":"derivada","focus":"ΔT"},"phy-seed-0006":{"formula":"[[k]] = \\frac{q \\Delta x}{\\left(A \\Delta T\\right)}","units":["W/(m·K)","W/(m K)","W/mK","watt por metro kelvin"],"kind":"derivada","focus":"k"},"phy-seed-0007":{"formula":"[[A]] = \\frac{q \\Delta x}{\\left(k \\Delta T\\right)}","units":["m²","m2","metro quadrado","metros quadrados"],"kind":"derivada","focus":"A"},"phy-seed-0008":{"formula":"[[Δx|Delta x]] = \\frac{k A \\Delta T}{q}","units":["m","metro","metros"],"kind":"derivada","focus":"Δx"},"phy-seed-0009":{"formula":"[[R]] = \\frac{\\Delta x}{\\left(k A\\right)}","units":["K/W","K por W","kelvin por watt"],"kind":"original","focus":"R"},"phy-seed-0010":{"formula":"[[Δx|Delta x]] = R k A","units":["m","metro","metros"],"kind":"derivada","focus":"Δx"},"phy-seed-0011":{"formula":"[[k]] = \\frac{\\Delta x}{\\left(R A\\right)}","units":["W/(m·K)","W/(m K)","W/mK","watt por metro kelvin"],"kind":"derivada","focus":"k"},"phy-seed-0012":{"formula":"[[A]] = \\frac{\\Delta x}{\\left(R k\\right)}","units":["m²","m2","metro quadrado","metros quadrados"],"kind":"derivada","focus":"A"},"phy-seed-0013":{"formula":"[[q]] = \\frac{\\Delta T}{R}","units":["W","watt","watts"],"kind":"derivada","focus":"q"},"phy-seed-0014":{"formula":"[[ΔT|Delta T]] = q R","units":["K","kelvin"],"kind":"derivada","focus":"ΔT"},"phy-seed-0015":{"formula":"[[R]] = \\frac{\\Delta T}{q}","units":["K/W","K por W","kelvin por watt"],"kind":"derivada","focus":"R"},"phy-seed-0016":{"formula":"[[ΔT|Delta T]] = T_{\\mathrm{quente}}-T_{\\mathrm{frio}}","units":["K","kelvin"],"kind":"derivada","focus":"ΔT"},"phy-seed-0017":{"formula":"[[T_frio]] = T_{\\mathrm{quente}}-q R","units":["K","kelvin"],"kind":"derivada","focus":"T_frio"},"phy-seed-0018":{"formula":"[[T_quente]] = T_{\\mathrm{frio}}+q R","units":["K","kelvin"],"kind":"derivada","focus":"T_quente"},"phy-seed-0019":{"formula":"[[q]] = k A\\frac{\\partial T}{\\partial x}","units":["W","watt","watts"],"kind":"original","focus":"q"},"phy-seed-0020":{"formula":"[[q]] = \\frac{\\partial}{\\partial x}\\!\\left(k\\frac{\\partial T}{\\partial x}\\right)+\\frac{\\partial}{\\partial y}\\!\\left(k\\frac{\\partial T}{\\partial y}\\right)+\\frac{\\partial}{\\partial z}\\!\\left(k\\frac{\\partial T}{\\partial z}\\right)","units":["não indicada como W","não indicada","nao indicada","não é W","nao e W"],"kind":"original","focus":"q"},"phy-seed-0021":{"formula":"[[R_eq]] = R_{1}+R_{2}+\\cdots+R_n","units":["K/W","K por W","kelvin por watt"],"kind":"regime estacionário","focus":"R_eq"},"phy-seed-0022":{"formula":"[[q]] = \\frac{\\Delta T_{\\mathrm{total}}}{R_{\\mathrm{eq}}}","units":["W","watt","watts"],"kind":"regime estacionário","focus":"q"},"phy-seed-0023":{"formula":"[[q_total]] = q_{1}=q_{2}=\\cdots=q_n","units":["W","watt","watts"],"kind":"regime estacionário","focus":"q_total"},"phy-seed-0024":{"formula":"[[ΔT_total|Delta T_total]] = \\Delta T_{1}+\\Delta T_{2}+\\cdots","units":["K","kelvin"],"kind":"regime estacionário","focus":"ΔT_total"},"phy-seed-0025":{"formula":"[[1/R_eq]] = \\frac{1}{R_{1}}+\\frac{1}{R_{2}}+\\cdots+\\frac{1}{R_n}","units":["W/K","watt por kelvin"],"kind":"regime estacionário","focus":"1/R_eq"},"phy-seed-0026":{"formula":"[[R_eq]] = \\frac{R_{1} R_{2}}{\\left(R_{1}+R_{2}\\right)}","units":["K/W","K por W","kelvin por watt"],"kind":"derivada","focus":"R_eq"},"phy-seed-0027":{"formula":"[[ΔT_total|Delta T_total]] = \\Delta T_{1}=\\Delta T_{2}","units":["K","kelvin"],"kind":"regime estacionário","focus":"ΔT_total"},"phy-seed-0028":{"formula":"[[q_total]] = q_{1}+q_{2}+\\cdots+q_n","units":["W","watt","watts"],"kind":"regime estacionário","focus":"q_total"},"phy-seed-0029":{"formula":"[[q]] = h A \\Delta T","units":["W","watt","watts"],"kind":"original","focus":"q"},"phy-seed-0030":{"formula":"[[ΔT|Delta T]] = \\frac{q}{\\left(h A\\right)}","units":["K","kelvin"],"kind":"derivada","focus":"ΔT"},"phy-seed-0031":{"formula":"[[h]] = \\frac{q}{\\left(A \\Delta T\\right)}","units":["W/(m²·K)","W/(m2 K)","W/m2K","watt por metro quadrado kelvin"],"kind":"derivada","focus":"h"},"phy-seed-0032":{"formula":"[[A]] = \\frac{q}{\\left(h \\Delta T\\right)}","units":["m²","m2","metro quadrado","metros quadrados"],"kind":"derivada","focus":"A"},"phy-seed-0033":{"formula":"[[R]] = \\frac{1}{\\left(h A\\right)}","units":["K/W","K por W","kelvin por watt"],"kind":"original","focus":"R"},"phy-seed-0034":{"formula":"[[h]] = \\frac{1}{\\left(R A\\right)}","units":["W/(m²·K)","W/(m2 K)","W/m2K","watt por metro quadrado kelvin"],"kind":"derivada","focus":"h"},"phy-seed-0035":{"formula":"[[A]] = \\frac{1}{\\left(R h\\right)}","units":["m²","m2","metro quadrado","metros quadrados"],"kind":"derivada","focus":"A"},"phy-seed-0036":{"formula":"[[q]] = \\frac{\\Delta T}{R}","units":["W","watt","watts"],"kind":"derivada","focus":"q"},"phy-seed-0037":{"formula":"[[ΔT|Delta T]] = q R","units":["K","kelvin"],"kind":"derivada","focus":"ΔT"},"phy-seed-0038":{"formula":"[[P]] = \\varepsilon\\sigma A T^{4}","units":["W","watt","watts"],"kind":"original","focus":"P"},"phy-seed-0039":{"formula":"\\sigma = [[5,6697×10⁻⁸|5.6697e-8|5,6697e-8|5.6697x10^-8]]","units":["W/(m²·K⁴)","W/(m2 K4)","W/m2K4"],"kind":"referência","focus":"σ"},"phy-seed-0040":{"formula":"\\varepsilon = [[0≤ε≤1|0<=epsilon<=1|0<=e<=1]]","units":["sem unidade","adimensional","1"],"kind":"referência","focus":"ε"},"phy-seed-0041":{"formula":"\\varepsilon = [[1|1,0]]","units":["sem unidade","adimensional","1"],"kind":"referência","focus":"ε"},"phy-seed-0042":{"formula":"[[q]] = \\varepsilon\\sigma A\\left(T_f^{4}-T_{\\mathrm{viz}}^{4}\\right)","units":["W","watt","watts"],"kind":"original","focus":"q"},"phy-seed-0043":{"formula":"[[P_emitida]] = \\varepsilon\\sigma A T_f^{4}","units":["W","watt","watts"],"kind":"derivada","focus":"P_emitida"},"phy-seed-0044":{"formula":"[[P_absorvida]] = \\varepsilon\\sigma A T_{\\mathrm{viz}}^{4}","units":["W","watt","watts"],"kind":"derivada","focus":"P_absorvida"},"phy-seed-0045":{"formula":"[[q_perdida]] = \\varepsilon\\sigma A\\left(T_f^{4}-T_{\\mathrm{viz}}^{4}\\right)","units":["W","watt","watts"],"kind":"derivada","focus":"q_perdida"},"phy-seed-0046":{"formula":"[[q_recebida]] = \\varepsilon\\sigma A\\left(T_{\\mathrm{viz}}^{4}-T_f^{4}\\right)","units":["W","watt","watts"],"kind":"derivada","focus":"q_recebida"},"phy-seed-0047":{"formula":"[[q_perdida]] = P_{\\mathrm{emitida}}-P_{\\mathrm{absorvida}}","units":["W","watt","watts"],"kind":"derivada","focus":"q_perdida"},"phy-seed-0048":{"formula":"[[λ_max·T|lambda max T]] = 2{,}898\\times10^{-3}","units":["m·K","m K","metro kelvin"],"kind":"original","focus":"λ_max·T"},"phy-seed-0049":{"formula":"[[λ_max|lambda max]] = \\frac{2{,}898\\times10^{-3}}{T}","units":["m","metro","metros"],"kind":"derivada","focus":"λ_max"},"phy-seed-0050":{"formula":"[[T]] = \\frac{2{,}898\\times10^{-3}}{\\lambda_{\\max}}","units":["K","kelvin"],"kind":"derivada","focus":"T"},"phy-seed-0051":{"formula":"[[Q]] = c m \\Delta T","units":["J","joule","joules"],"kind":"original","focus":"Q"},"phy-seed-0052":{"formula":"[[c]] = \\frac{Q}{\\left(m \\Delta T\\right)}","units":["J/(kg·K)","J/(kg K)","J/kgK","joule por quilograma kelvin"],"kind":"derivada","focus":"c"},"phy-seed-0053":{"formula":"[[m]] = \\frac{Q}{\\left(c \\Delta T\\right)}","units":["kg","quilograma","quilogramas"],"kind":"derivada","focus":"m"},"phy-seed-0054":{"formula":"[[ΔT|Delta T]] = \\frac{Q}{\\left(c m\\right)}","units":["K","kelvin"],"kind":"derivada","focus":"ΔT"},"phy-seed-0055":{"formula":"c_{\\mathrm{água}} = [[4184|4184,0]]","units":["J/(kg·K)","J/(kg K)","J/kgK","joule por quilograma kelvin"],"kind":"referência","focus":"c_água"},"phy-seed-0056":{"formula":"c_{\\mathrm{gelo}} = [[2100|2100,0]]","units":["J/(kg·K)","J/(kg K)","J/kgK","joule por quilograma kelvin"],"kind":"referência","focus":"c_gelo"},"phy-seed-0057":{"formula":"[[Q]] = m \\lambda","units":["J","joule","joules"],"kind":"original","focus":"Q"},"phy-seed-0058":{"formula":"[[m]] = \\frac{Q}{\\lambda}","units":["kg","quilograma","quilogramas"],"kind":"derivada","focus":"m"},"phy-seed-0059":{"formula":"[[λ|lambda]] = \\frac{Q}{m}","units":["J/kg","joule por quilograma"],"kind":"derivada","focus":"λ"},"phy-seed-0060":{"formula":"\\lambda_{\\mathrm{gelo}} = [[3,34×10⁵|3.34e5|3,34e5|334000]]","units":["J/kg","joule por quilograma"],"kind":"referência","focus":"λ_gelo"},"phy-seed-0061":{"formula":"[[mλ|m lambda]] = q\\Delta t","units":["J","joule","joules"],"kind":"derivada","focus":"mλ"},"phy-seed-0062":{"formula":"[[m]] = \\frac{q \\Delta t}{\\lambda}","units":["kg","quilograma","quilogramas"],"kind":"derivada","focus":"m"},"phy-seed-0063":{"formula":"[[Δt|Delta t]] = \\frac{m \\lambda}{q}","units":["s","segundo","segundos"],"kind":"derivada","focus":"Δt"},"phy-seed-0064":{"formula":"[[Δl|Delta l]] = l\\alpha\\Delta T","units":["m","metro","metros"],"kind":"original","focus":"Δl"},"phy-seed-0065":{"formula":"[[l_f]] = l_i+\\Delta l","units":["m","metro","metros"],"kind":"derivada","focus":"l_f"},"phy-seed-0066":{"formula":"[[l_f]] = l_i\\left(1+\\alpha\\Delta T\\right)","units":["m","metro","metros"],"kind":"derivada","focus":"l_f"},"phy-seed-0067":{"formula":"[[ΔV|Delta V]] = V\\beta\\Delta T","units":["m³","m3","metro cubico","metros cubicos"],"kind":"original","focus":"ΔV"},"phy-seed-0068":{"formula":"[[V_f]] = V_i+\\Delta V","units":["m³","m3","metro cubico","metros cubicos"],"kind":"derivada","focus":"V_f"},"phy-seed-0069":{"formula":"[[V_f]] = V_i\\left(1+\\beta\\Delta T\\right)","units":["m³","m3","metro cubico","metros cubicos"],"kind":"derivada","focus":"V_f"},"phy-seed-0070":{"formula":"[[ΔE_int|Delta E_int]] = Q+W","units":["J","joule","joules"],"kind":"original","focus":"ΔE_int"},"phy-seed-0071":{"formula":"[[Q]] = \\Delta E_{\\mathrm{int}}-W","units":["J","joule","joules"],"kind":"derivada","focus":"Q"},"phy-seed-0072":{"formula":"[[W]] = \\Delta E_{\\mathrm{int}}-Q","units":["J","joule","joules"],"kind":"derivada","focus":"W"},"phy-seed-0073":{"formula":"Q = [[>0|positivo|Q>0]]","units":["J","joule","joules"],"kind":"sinais","focus":"Q"},"phy-seed-0074":{"formula":"Q = [[<0|negativo|Q<0]]","units":["J","joule","joules"],"kind":"sinais","focus":"Q"},"phy-seed-0075":{"formula":"W = [[>0|positivo|W>0]]","units":["J","joule","joules"],"kind":"sinais","focus":"W"},"phy-seed-0076":{"formula":"W = [[<0|negativo|W<0]]","units":["J","joule","joules"],"kind":"sinais","focus":"W"},"phy-seed-0077":{"formula":"[[A]] = L \\, l","units":["m²","m2","metro quadrado","metros quadrados"],"kind":"geometria","focus":"A"},"phy-seed-0078":{"formula":"[[A_total]] = 6 L^{2}","units":["m²","m2","metro quadrado","metros quadrados"],"kind":"geometria","focus":"A_total"},"phy-seed-0079":{"formula":"[[A_face]] = \\frac{A_{\\mathrm{total}}}{6}","units":["m²","m2","metro quadrado","metros quadrados"],"kind":"geometria","focus":"A_face"},"phy-seed-0080":{"formula":"[[A]] = \\pi r^{2}","units":["m²","m2","metro quadrado","metros quadrados"],"kind":"geometria","focus":"A"},"phy-seed-0081":{"formula":"[[A]] = 4\\pi r^{2}","units":["m²","m2","metro quadrado","metros quadrados"],"kind":"geometria","focus":"A"},"phy-seed-0082":{"formula":"T(\\mathrm{K}) = [[t(°C)+273,15|t+273.15|t(C)+273,15]]","units":["K","kelvin"],"kind":"conversão","focus":"T(K)"},"phy-seed-0083":{"formula":"t(^{\\circ}\\mathrm{C}) = [[T(K)−273,15|T-273.15|T(K)-273,15]]","units":["°C","C","graus Celsius"],"kind":"conversão","focus":"t(°C)"},"phy-seed-0084":{"formula":"1\\,\\mathrm{K} = [[1|1,0]]","units":["°C","C","grau Celsius"],"kind":"conversão","focus":"1 K"},"phy-seed-0085":{"formula":"1\\,\\mathrm{cm} = [[0,01|0.01]]","units":["m","metro","metros"],"kind":"conversão","focus":"1 cm"},"phy-seed-0086":{"formula":"1\\,\\mathrm{mm} = [[0,001|0.001]]","units":["m","metro","metros"],"kind":"conversão","focus":"1 mm"},"phy-seed-0087":{"formula":"1\\,\\mathrm{cm}^2 = [[10⁻⁴|1e-4|0.0001|10^-4]]","units":["m²","m2","metro quadrado","metros quadrados"],"kind":"conversão","focus":"1 cm²"},"phy-seed-0088":{"formula":"1\\,\\mathrm{g} = [[0,001|0.001]]","units":["kg","quilograma"],"kind":"conversão","focus":"1 g"},"phy-seed-0089":{"formula":"1\\,\\mathrm{min} = [[60]]","units":["s","segundo","segundos"],"kind":"conversão","focus":"1 min"},"phy-seed-0090":{"formula":"1\\,\\mathrm{h} = [[3600]]","units":["s","segundo","segundos"],"kind":"conversão","focus":"1 h"},"phy-seed-0091":{"formula":"1\\,\\mathrm{cal} = [[4,184|4.184]]","units":["J","joule","joules"],"kind":"conversão","focus":"1 cal"},"phy-seed-0092":{"formula":"1\\,\\mathrm{kcal} = [[4184]]","units":["J","joule","joules"],"kind":"conversão","focus":"1 kcal"},"phy-seed-0093":{"formula":"1\\,\\mathrm{W} = [[1|1,0]]","units":["J/s","joule por segundo"],"kind":"conversão","focus":"1 W"},"phy-seed-0094":{"formula":"\\sigma = [[5,6697×10⁻⁸|5.6697e-8|5,6697e-8]]","units":["W/(m²·K⁴)","W/(m2 K4)","W/m2K4"],"kind":"referência","focus":"σ"},"phy-seed-0095":{"formula":"b = [[2,898×10⁻³|2.898e-3|2,898e-3]]","units":["m·K","m K","metro kelvin"],"kind":"referência","focus":"b"},"phy-seed-0096":{"formula":"\\lambda_{\\mathrm{gelo}} = [[3,34×10⁵|3.34e5|334000]]","units":["J/kg","joule por quilograma"],"kind":"referência","focus":"λ_gelo"},"phy-seed-0097":{"formula":"\\varepsilon = [[1]]","units":["sem unidade","adimensional","1"],"kind":"referência","focus":"ε"},"phy-seed-0098":{"formula":"[[A_face]] = \\frac{A_{\\mathrm{total}}}{6}","units":["m²","m2","metro quadrado","metros quadrados"],"kind":"geometria","focus":"A_face"},"phy-seed-0099":{"formula":"[[R_m]] = \\frac{\\Delta x_m}{k_m A_{\\mathrm{face}}}","units":["K/W","K por W","kelvin por watt"],"kind":"regime estacionário","focus":"R_m"},"phy-seed-0100":{"formula":"[[R_p]] = \\frac{\\Delta x_p}{k_p A_{\\mathrm{face}}}","units":["K/W","K por W","kelvin por watt"],"kind":"regime estacionário","focus":"R_p"},"phy-seed-0101":{"formula":"[[R_eq]] = R_m+R_p","units":["K/W","K por W","kelvin por watt"],"kind":"regime estacionário","focus":"R_eq"},"phy-seed-0102":{"formula":"[[ΔT|Delta T]] = T_{\\mathrm{ext}}-T_{\\mathrm{int}}","units":["K","kelvin"],"kind":"regime estacionário","focus":"ΔT"},"phy-seed-0103":{"formula":"[[q_face]] = \\frac{\\Delta T}{R_{\\mathrm{eq}}}","units":["W","watt","watts"],"kind":"regime estacionário","focus":"q_face"}};
const PHYSICS_SEED_NAMES={"phy-seed-0001":["potência térmica","fluxo de calor"],"phy-seed-0002":["quantidade de calor transferida","quantidade de calor"],"phy-seed-0003":["intervalo de tempo","tempo"],"phy-seed-0063":["intervalo de tempo","tempo"],"phy-seed-0004":["fluxo de calor","potência térmica"],"phy-seed-0013":["fluxo de calor","potência térmica"],"phy-seed-0019":["fluxo de calor","potência térmica"],"phy-seed-0022":["fluxo de calor","potência térmica"],"phy-seed-0005":["diferença de temperatura"],"phy-seed-0014":["diferença de temperatura"],"phy-seed-0016":["diferença de temperatura"],"phy-seed-0006":["condutividade térmica"],"phy-seed-0007":["área perpendicular ao fluxo de calor","área de transferência","área"],"phy-seed-0012":["área perpendicular ao fluxo de calor","área de transferência","área"],"phy-seed-0008":["espessura do material","espessura"],"phy-seed-0010":["espessura do material","espessura"],"phy-seed-0009":["resistência térmica"],"phy-seed-0015":["resistência térmica"],"phy-seed-0011":["condutividade térmica"],"phy-seed-0017":["temperatura da interface fria","temperatura fria"],"phy-seed-0018":["temperatura da interface quente","temperatura quente"],"phy-seed-0020":["fluxo de calor","notação de condução tridimensional"],"phy-seed-0021":["resistência térmica equivalente","resistência equivalente"],"phy-seed-0026":["resistência térmica equivalente","resistência equivalente"],"phy-seed-0101":["resistência térmica equivalente","resistência equivalente"],"phy-seed-0023":["fluxo de calor total","potência térmica total"],"phy-seed-0028":["fluxo de calor total","potência térmica total"],"phy-seed-0024":["diferença de temperatura total","queda de temperatura total"],"phy-seed-0027":["diferença de temperatura total","queda de temperatura total"],"phy-seed-0025":["inverso da resistência térmica equivalente","inverso da resistência equivalente"],"phy-seed-0029":["potência térmica","fluxo de calor por convecção"],"phy-seed-0036":["potência térmica","fluxo de calor por convecção"],"phy-seed-0030":["diferença de temperatura entre superfície e fluido","diferença de temperatura"],"phy-seed-0037":["diferença de temperatura entre superfície e fluido","diferença de temperatura"],"phy-seed-0031":["coeficiente de convecção térmica","coeficiente de convecção"],"phy-seed-0034":["coeficiente de convecção térmica","coeficiente de convecção"],"phy-seed-0032":["área de troca térmica","área"],"phy-seed-0035":["área de troca térmica","área"],"phy-seed-0033":["resistência térmica por convecção","resistência térmica"],"phy-seed-0038":["potência térmica emitida","potência emitida"],"phy-seed-0039":["constante de Stefan-Boltzmann"],"phy-seed-0094":["constante de Stefan-Boltzmann"],"phy-seed-0040":["emissividade"],"phy-seed-0041":["emissividade"],"phy-seed-0097":["emissividade"],"phy-seed-0042":["potência térmica líquida","potência térmica líquida por radiação"],"phy-seed-0043":["potência térmica emitida","potência emitida"],"phy-seed-0044":["potência térmica absorvida","potência absorvida"],"phy-seed-0045":["potência térmica líquida perdida","potência líquida perdida"],"phy-seed-0047":["potência térmica líquida perdida","potência líquida perdida"],"phy-seed-0046":["potência térmica líquida recebida","potência líquida recebida"],"phy-seed-0048":["produto do comprimento de onda de máxima emissão pela temperatura","constante de Wien"],"phy-seed-0049":["comprimento de onda de máxima emissão","comprimento de onda máximo"],"phy-seed-0050":["temperatura absoluta","temperatura"],"phy-seed-0051":["quantidade de calor","calor"],"phy-seed-0052":["calor específico"],"phy-seed-0053":["massa"],"phy-seed-0058":["massa"],"phy-seed-0054":["variação da temperatura","diferença de temperatura"],"phy-seed-0055":["calor específico da água líquida","calor específico da água"],"phy-seed-0056":["calor específico do gelo"],"phy-seed-0057":["quantidade de calor","calor"],"phy-seed-0059":["calor latente específico","calor latente"],"phy-seed-0060":["calor latente de fusão do gelo","calor latente específico do gelo"],"phy-seed-0096":["calor latente de fusão do gelo","calor latente específico do gelo"],"phy-seed-0061":["quantidade de calor de mudança de estado","energia de mudança de estado"],"phy-seed-0062":["massa de gelo que derrete","massa"],"phy-seed-0064":["variação do comprimento","dilatação linear"],"phy-seed-0065":["comprimento final"],"phy-seed-0066":["comprimento final"],"phy-seed-0067":["variação do volume","dilatação volumétrica"],"phy-seed-0068":["volume final"],"phy-seed-0069":["volume final"],"phy-seed-0070":["variação da energia interna","variação de energia interna"],"phy-seed-0071":["calor recebido pelo sistema","calor recebido"],"phy-seed-0073":["calor recebido pelo sistema","calor recebido"],"phy-seed-0072":["trabalho realizado sobre o sistema","trabalho sobre o sistema"],"phy-seed-0074":["calor perdido pelo sistema","calor perdido"],"phy-seed-0075":["trabalho realizado sobre o sistema","trabalho sobre o sistema"],"phy-seed-0076":["trabalho realizado pelo sistema","trabalho pelo sistema"],"phy-seed-0077":["área do retângulo","área"],"phy-seed-0078":["área total do cubo","área total"],"phy-seed-0079":["área de uma face do cubo","área de uma face"],"phy-seed-0098":["área de uma face do cubo","área de uma face"],"phy-seed-0080":["área do círculo","área"],"phy-seed-0081":["área superficial da esfera","área superficial"],"phy-seed-0082":["temperatura em kelvin","temperatura absoluta"],"phy-seed-0083":["temperatura em graus Celsius","temperatura Celsius"],"phy-seed-0084":["diferença de temperatura de um kelvin","diferença de temperatura"],"phy-seed-0085":["centímetro"],"phy-seed-0086":["milímetro"],"phy-seed-0087":["centímetro quadrado"],"phy-seed-0088":["grama"],"phy-seed-0089":["minuto"],"phy-seed-0090":["hora"],"phy-seed-0091":["caloria"],"phy-seed-0092":["quilocaloria"],"phy-seed-0093":["watt","unidade de potência"],"phy-seed-0095":["constante de Wien"],"phy-seed-0099":["resistência térmica da madeira","resistência da madeira"],"phy-seed-0100":["resistência térmica do poliuretano","resistência do poliuretano"],"phy-seed-0102":["diferença de temperatura exterior-interior","diferença de temperatura"],"phy-seed-0103":["fluxo de calor através de uma face","fluxo de calor por face"]};
let currentPhysicsFormulaState=null;
let physicsFormulaTypesetTimer=null;

const PHYSICS_SYMBOLS=[
 'q','Q','P','R','k','h','A','T','t','m','c','l','L','V','W','g','J','K','kg',
 'ΔQ','Δt','ΔT','Δx','Δl','ΔV','ΔE_int',
 'R_eq','R₁','R₂','Rₙ','q_total','q₁','q₂','qₙ','q_face',
 'T_f','T_viz','T_quente','T_frio','T_ext','T_int','T_0','T_1','T_2','T_3','R₃','q₃','ΔT_1','ΔT_2','ΔT_3',
 'λ','λ_max','λ_gelo','ε','σ','α','β','π','∂','x','y','z','n',
 'A_total','A_face','R_m','R_p','Δx_m','Δx_p','k_m','k_p',
 'l_i','l_f','V_i','V_f','c_água','c_gelo','P_emitida','P_absorvida',
 'q_perdida','q_recebida','b','1/R_eq','λ_max·T','mλ','ΔQ_caixa','Q_gelo','q_caixa','m_gelo'
];

function ensurePhysicsFormulaMetadata(q){
 if(!q || q.grupo!=='fisica')return false;
 const meta=PHYSICS_SEED_FORMULAS[String(q.id)];
 let changed=false;
 if(q.fisica_formula_latex==null && meta?.formula){q.fisica_formula_latex=meta.formula;changed=true;}
 if(q.fisica_exige_unidade!==false && (!Array.isArray(q.fisica_unidades)||!q.fisica_unidades.length) && meta?.units?.length){q.fisica_unidades=[...meta.units];changed=true;}
 if(!q.fisica_tipo && meta?.kind){q.fisica_tipo=meta.kind;changed=true;}
 if(!q.fisica_foco && meta?.focus){q.fisica_foco=meta.focus;changed=true;}
 const seedNames=PHYSICS_SEED_NAMES[String(q.id)];
 if(q.fisica_exige_nome!==false && (!Array.isArray(q.fisica_nomes)||!q.fisica_nomes.length) && seedNames?.length){q.fisica_nomes=[...seedNames];changed=true;}
 return changed;
}

function physicsFormulaMarkers(template){
 const out=[];
 String(template||'').replace(/\[\[([\s\S]*?)\]\]/g,(_,body)=>{
   const answers=String(body||'').split('|').map(x=>x.trim()).filter(Boolean);
   out.push({raw:body,answers,correct:answers[0]||''});
   return _;
 });
 return out;
}

function physicsSymbolToTex(value){
 const s=String(value||'').trim();
 const map={
  'ΔQ_caixa':'\\Delta Q_{\\mathrm{caixa}}','Q_gelo':'Q_{\\mathrm{gelo}}','q_caixa':'q_{\\mathrm{caixa}}','m_gelo':'m_{\\mathrm{gelo}}',
  'ΔQ':'\\Delta Q','Δt':'\\Delta t','ΔT':'\\Delta T','Δx':'\\Delta x','Δl':'\\Delta l','ΔV':'\\Delta V','ΔE_int':'\\Delta E_{\\mathrm{int}}',
  'R_eq':'R_{\\mathrm{eq}}','R₁':'R_1','R₂':'R_2','Rₙ':'R_n','q_total':'q_{\\mathrm{total}}','q₁':'q_1','q₂':'q_2','qₙ':'q_n','q_face':'q_{\\mathrm{face}}',
  'T_0':'T_0','T_1':'T_1','T_2':'T_2','T_3':'T_3','R₃':'R_3','q₃':'q_3','ΔT_1':'\\Delta T_1','ΔT_2':'\\Delta T_2','ΔT_3':'\\Delta T_3',
  'T_f':'T_f','T_viz':'T_{\\mathrm{viz}}','T_quente':'T_{\\mathrm{quente}}','T_frio':'T_{\\mathrm{frio}}','T_ext':'T_{\\mathrm{ext}}','T_int':'T_{\\mathrm{int}}',
  'λ':'\\lambda','λ_max':'\\lambda_{\\max}','λ_gelo':'\\lambda_{\\mathrm{gelo}}','ε':'\\varepsilon','σ':'\\sigma','α':'\\alpha','β':'\\beta','π':'\\pi','∂':'\\partial',
  'A_total':'A_{\\mathrm{total}}','A_face':'A_{\\mathrm{face}}','R_m':'R_m','R_p':'R_p',"R''":'R^{\\prime\\prime}',"R''_eq":'R^{\\prime\\prime}_{\\mathrm{eq}}',"q''":'q^{\\prime\\prime}','Δx_m':'\\Delta x_m','Δx_p':'\\Delta x_p','k_m':'k_m','k_p':'k_p',
  'l_i':'l_i','l_f':'l_f','V_i':'V_i','V_f':'V_f','c_água':'c_{\\mathrm{água}}','c_gelo':'c_{\\mathrm{gelo}}',
  'P_emitida':'P_{\\mathrm{emitida}}','P_absorvida':'P_{\\mathrm{absorvida}}','q_perdida':'q_{\\mathrm{perdida}}','q_recebida':'q_{\\mathrm{recebida}}',
  '1/R_eq':'\\frac{1}{R_{\\mathrm{eq}}}','λ_max·T':'\\lambda_{\\max}T','mλ':'m\\lambda'
 };
 if(map[s])return map[s];
 if(/^\\/.test(s))return s;
 if(/^[-+<>]?\d/.test(s) || /[×⁰¹²³⁴⁵⁶⁷⁸⁹≤≥]/.test(s)){
   return physicsValueToTex(s);
 }
 if(/^([A-Za-z]+)_([A-Za-zÀ-ÿ]+|\d+)$/.test(s)){
   const m=s.match(/^([A-Za-z]+)_([A-Za-zÀ-ÿ]+|\d+)$/);
   return `${m[1]}_{${/^\d+$/.test(m[2])?m[2]:`\\mathrm{${m[2]}}`}}`;
 }
 return s.replace(/([{}\\])/g,'\\$1');
}

function physicsValueToTex(value){
 let s=String(value||'').trim();
 if(!s)return '';
 if(/^[⁻⁺⁰¹²³⁴⁵⁶⁷⁸⁹]+$/.test(s))s=s.normalize('NFKC').replace(/−/g,'-');
 const numeric=physicsNumericParts(s);
 if(numeric?.scientific)return `${numeric.coefficient.replace(/,/g,'{,}')}\\times 10^{${numeric.exponent}}`;
 // While a power is being entered, keep an incomplete exponent renderable.
 if(/[×xX*·]10(?:\^|⁻|⁺|\^[-+])?$/.test(s)){
   const m=s.match(/^([+-]?[\d.,]+)[×xX*·]10(.*)$/);
   if(m)return `${m[1].replace(/,/g,'{,}')}\\times 10${m[2]?`^{${/[⁻-]/.test(m[2])?'-':/[⁺+]/.test(m[2])?'+':'\\phantom{0}'}}`:''}`;
 }
 if(/^\\/.test(s))return s;
 s=s.replace(/Delta\s*Q/gi,'ΔQ').replace(/Delta\s*t/g,'Δt').replace(/Delta\s*T/g,'ΔT').replace(/Delta\s*x/gi,'Δx')
    .replace(/lambda\s*max/gi,'λ_max').replace(/lambda\s*gelo/gi,'λ_gelo').replace(/lambda/gi,'λ')
    .replace(/epsilon/gi,'ε').replace(/sigma/gi,'σ').replace(/alpha/gi,'α').replace(/beta/gi,'β');
 if(PHYSICS_SYMBOLS.includes(s))return physicsSymbolToTex(s);
 s=s.replace(/([TqR])([₀₁₂₃])/g,(_,a,b)=>a+'_'+('₀₁₂₃'.indexOf(b))).replace(/ΔT([₀₁₂₃])/g,(_,b)=>'ΔT_'+('₀₁₂₃'.indexOf(b)));
 if(PHYSICS_SYMBOLS.includes(s))return physicsSymbolToTex(s);
 s=s.replace(/×/g,'\\times ').replace(/≤/g,'\\le ').replace(/≥/g,'\\ge ');
 const sup={'⁰':'0','¹':'1','²':'2','³':'3','⁴':'4','⁵':'5','⁶':'6','⁷':'7','⁸':'8','⁹':'9','⁻':'-'};
 s=s.replace(/([⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+)/g,m=>`^{${[...m].map(c=>sup[c]||c).join('')}}`);
 s=s.replace(/,/g,'{,}');
 s=s.replace(/°C/g,'^{\\circ}\\mathrm{C}');
 return s;
}

// Interpret numerical answers without losing the exponent or its sign.
function physicsNumericParts(value){
 const supers={'⁰':'0','¹':'1','²':'2','³':'3','⁴':'4','⁵':'5','⁶':'6','⁷':'7','⁸':'8','⁹':'9','⁻':'-','⁺':'+'};
 let s=String(value??'').trim().replace(/\{,\}/g,',').replace(/\\times|\\cdot/g,'×').replace(/\s/g,'').replace(/−/g,'-');
 s=/^[⁻⁺⁰¹²³⁴⁵⁶⁷⁸⁹]+$/.test(s)?[...s].map(c=>supers[c]).join(''):s.replace(/([⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺]+)/g,m=>'^'+[...m].map(c=>supers[c]).join(''));
 const match=s.match(/^([+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+))(?:(?:[eE]([+-]?\d+))|(?:[×xX*·]10\^(?:\{([+-]?\d+)\}|([+-]?\d+))))?$/);
 if(!match)return null;
 const exponent=Number(match[2]??match[3]??match[4]??0);
 if(!Number.isSafeInteger(exponent)||Math.abs(exponent)>100000)return null;
 return {coefficient:match[1],exponent,scientific:match[2]!==undefined||match[3]!==undefined||match[4]!==undefined};
}
function physicsNumericKey(parts){
 const s=parts.coefficient.replace(',','.');
 const negative=s.startsWith('-');
 const [whole,fraction='']=s.replace(/^[+-]/,'').split('.');
 let digits=(whole+fraction).replace(/^0+/,'');
 if(!digits)return '0';
 let power=parts.exponent-fraction.length;
 while(digits.endsWith('0')){digits=digits.slice(0,-1);power++;}
 return `${negative?'-':''}${digits}e${power}`;
}

function physicsFormulaNorm(value){
 let s=String(value??'').trim().normalize('NFKC');
 s=s.replace(/\\Delta\s*/g,'Δ').replace(/\\lambda/g,'λ').replace(/\\varepsilon/g,'ε').replace(/\\sigma/g,'σ').replace(/\\alpha/g,'α').replace(/\\beta/g,'β');
 s=s.replace(/Delta\s*/g,'Δ').replace(/lambda/gi,'λ').replace(/epsilon/gi,'ε').replace(/sigma/gi,'σ').replace(/alpha/gi,'α').replace(/beta/gi,'β');
 s=s.replace(/\\mathrm\{([^}]*)\}/g,'$1').replace(/[{}\\\s_]/g,'').replace(/,/g,'.').replace(/·/g,'').replace(/\*/g,'');
 return s;
}

function physicsFormulaAnswerMatches(value,accepted){
 const numeric=physicsNumericParts(value);
 const v=physicsFormulaNorm(value);
 return (accepted||[]).some(a=>{
   const expected=physicsNumericParts(a);
   if(numeric||expected)return !!numeric&&!!expected&&physicsNumericKey(numeric)===physicsNumericKey(expected);
   return physicsFormulaNorm(a)===v;
 });
}

// Textual answers are prose, not products of mathematical variables. Keep
// ordinary whitespace in \text, while preserving the original math path.
function physicsIsProseAnswer(value){
 const text=String(value??'').trim().replace(/~/g,' ');
 if(!text || /[\\{}_^=<>*/×·≤≥]/.test(text))return false;
 const words=text.match(/\p{L}+/gu)||[];
 if(!/\s/.test(text)||words.length<2)return false;
 // Common ASCII spellings of mathematical symbols are not prose.
 const aliases=new Set(['delta','lambda','epsilon','varepsilon','sigma','alpha','beta','gamma','theta','phi','rho','mu','tau','omega','max','min','sin','sen','cos','tan','tg','log','ln','exp','lim','sqrt','frac','kg','km','cm','mm','dm','dam','hm','nm','μm','µm','mol','pa','hz','kw','mw','kj','mj','pi']);
 if(/^(?:lambda|λ)\s+gelo$/i.test(text))return false;
 return words.some(w=>w.length>=2&&!aliases.has(w.toLowerCase()));
}
function physicsAnswerToTex(value,proseHint=false){
 const raw=String(value??'').trim();
 const plain=raw.replace(/[\s~]+/g,' ');
 if(physicsIsProseAnswer(raw)||(proseHint&&plain&&!/[\\{}_^=<>*/×·≤≥]/.test(plain))){
   // Escape TeX metacharacters in natural-language text, not the formula.
   return '\\text{'+plain.replace(/[$%&#]/g,c=>'\\'+c)+'}';
 }
 return physicsValueToTex(raw);
}

// MathJax handles mathematical arrays, but not LaTeX's text-mode tabular.
// Translate ordinary l/c/r tables at display time only; leave stored source intact.
function physicsNormalizeTabular(source){
 return String(source??'').replace(/\\begin\{tabular\}\s*\{([lcr|\s]+)\}([\s\S]*?)\\end\{tabular\}/g,(_,columns,body)=>{
   let result='',cell='',depth=0,math=false;
   const flush=()=>{
     const text=cell.trim();cell='';
     if(!text)return;
     // Tabular cells are text by default; $...$ remains inline mathematics.
     result+='\\text{'+text.replace(/\\\((.*?)\\\)/gs,(_,m)=>'$'+m+'$').replace(/\r?\n/g,' ')+'}';
   };
   for(let i=0;i<body.length;){
     const rest=body.slice(i);
     const marker=rest.match(/^\[\[[\s\S]*?\]\]/);
     if(marker){cell+=marker[0];i+=marker[0].length;continue;}
     if(depth===0&&!math){
       const rule=rest.match(/^\\hline(?![A-Za-z])/);
       if(rule&&!cell.trim()){cell='';result+='\\hline ';i+=rule[0].length;continue;}
       const br=rest.match(/^\\\\(?:\[[^\]\n]*\])?/);
       if(br){flush();result+=br[0]+'\n';i+=br[0].length;continue;}
       if(body[i]==='&'){flush();result+=' & ';i++;continue;}
     }
     if(body[i]==='\\'){
       const cmd=rest.match(/^\\(?:[A-Za-z]+|[^\n])/);
       if(cmd){cell+=cmd[0];i+=cmd[0].length;continue;}
     }
     if(body[i]==='$')math=!math;
     if(body[i]==='{')depth++;
     if(body[i]==='}')depth=Math.max(0,depth-1);
     cell+=body[i++];
   }
   flush();return '\\begin{array}{'+columns.replace(/\s/g,'')+'}'+result+'\\end{array}';
 });
}

// Track text-mode scopes so boxes inside \text{...} become inline mathematics
// ($...$), rather than literal backslash commands. Ignore the marker contents.
function physicsTemplateToTex(template,state=null,reveal=false){
 const src=physicsNormalizeTabular(template);
 let idx=0,pos=0,output='';const scopes=[null];
 function current(){return scopes[scopes.length-1];}
 while(pos<src.length){
   const rest=src.slice(pos);
   const marker=rest.match(/^\[\[([\s\S]*?)\]\]/);
   if(marker){
     const answers=marker[1].split('|').map(x=>x.trim()).filter(Boolean);
     const correct=answers[0]||'?';
     const entered=reveal?correct:(state?.values?.[idx]||'');idx++;
     const inText=!!current()&&!current().math;
     const hint=inText||physicsIsProseAnswer(correct);
     const content=entered?physicsAnswerToTex(entered,hint):'\\phantom{'+(physicsAnswerToTex(correct,hint)||'M')+'}';
     const box='\\boxed{'+content+'}';
     output+=inText?'$'+box+'$':box;
     pos+=marker[0].length;continue;
   }
   const textStart=rest.match(/^\\text\s*\{/);
   if(textStart){scopes.push({math:false});output+=textStart[0];pos+=textStart[0].length;continue;}
   if(src[pos]==='\\'){
     const cmd=rest.match(/^\\(?:[A-Za-z]+|[^\n])/);
     if(cmd){output+=cmd[0];pos+=cmd[0].length;continue;}
   }
   const ch=src[pos++];
   if(ch==='{')scopes.push(current());
   else if(ch==='}'&&scopes.length>1)scopes.pop();
   else if(ch==='$'&&current())current().math=!current().math;
   output+=ch;
 }
 return output;
}

// Split at top-level line breaks, retaining exact source offsets for editing.
// Sticky matchers avoid allocating the remaining document on every character.
function physicsDisplayBlocks(source){
 const src=String(source??''),blocks=[];let start=0,i=0,depth=0,env=0;
 const boundary=/\\(begin|end)\{[^{}]+\}/y;
 const br=/\\(?:newline|linebreak)(?![a-zA-Z])|\\\\(?:\[[^\]\n]*\])?/y;
 const command=/\\(?:[a-zA-Z]+|[^\n])/y;
 function push(end,next){blocks.push({raw:src.slice(start,end),start,end});start=next;i=next;}
 while(i<src.length){
   if(src.startsWith('[[',i)){const end=src.indexOf(']]',i+2);if(end>=0){i=end+2;continue;}}
   if(src[i]==='\\'){
     boundary.lastIndex=i;const b=boundary.exec(src);
     if(b){env=Math.max(0,env+(b[1]==='begin'?1:-1));i=boundary.lastIndex;continue;}
     if(depth===0&&env===0){br.lastIndex=i;if(br.exec(src)){push(i,br.lastIndex);continue;}}
     command.lastIndex=i;if(command.exec(src)){i=command.lastIndex;continue;}
   }
   if(depth===0&&env===0&&(src[i]==='\n'||src[i]==='\r')){push(i,i+(src[i]==='\r'&&src[i+1]==='\n'?2:1));continue;}
   if(src[i]==='{')depth++;
   if(src[i]==='}')depth=Math.max(0,depth-1);
   i++;
 }
 push(src.length,src.length);return blocks;
}
function physicsDisplayLines(source){return physicsDisplayBlocks(source).map(block=>block.raw.replace(/\r\n?/g,'\n'));}

function physicsBoldSpanAt(text,pos){
 const src=String(text);
 if(pos>0&&src[pos-1]==='*')return null;
 const opening=src.slice(pos).match(/^(\*{4}|\*{2})(?!\*)/);
 if(!opening)return null;
 const mark=opening[0];
 let end=src.indexOf(mark,pos+mark.length);
 while(end>=0){
   if(src[end-1]!=='*'&&src[end+mark.length]!=='*'&&src[end-1]!=='\\'){
     const content=src.slice(pos+mark.length,end);
     if(content.trim())return {content,end:end+mark.length,weight:mark.length===4?800:600};
   }
   end=src.indexOf(mark,end+mark.length);
 }
 return null;
}
function physicsHasBoldSpan(text){
 for(let i=0;i<text.length;i++)if(text[i]==='*'&&physicsBoldSpanAt(text,i))return true;
 return false;
}

// Text can be written with normal spaces. A prefix makes even a single word unambiguous.
function physicsTextLine(line){
 const raw=line.trim();
 const explicit=raw.match(/^Texto\s*:\s*/i);
 if(explicit)return raw.slice(explicit[0].length);
 const wrapped=raw.match(/^\\text\{([^{}]*)\}$/s);
 if(wrapped)return wrapped[1];
 if(/^\\begin\b/.test(raw))return null;
 if(physicsHasBoldSpan(raw))return raw;
 if(/\$[^$\n]+\$|\\\([^\n]+?\\\)/.test(raw))return raw;
 // Do not treat words in \mathrm{...}, \frac{...}, etc. as prose.
 const candidate=raw.replace(/\\[a-zA-Z]+/g,' ').replace(/\{[^{}]*\}/g,' ').replace(/~/g,' ');
 const words=candidate.match(/(?:^|[\s,.;:!?])[\p{L}]{2,}(?=$|[\s,.;:!?])/gu)||[];
 // Equations remain mathematics by default; use Texto: for mixed ambiguous lines.
 if(words.length>=3&&words.some(word=>word.trim().replace(/^[,.;:!?]/,'').length>=4)&&!/[=^_<>]/.test(candidate))return raw;
 return null;
}

function physicsAppendTextLine(row,text){
 // Explicit inline math: $...$ or \(...\). Also support simple inline LaTeX symbols
 // in existing prose, such as \Delta x and a blank produced by \boxed{...}.
 const src=String(text);let pos=0,buffer='';
 function flush(){if(buffer){row.appendChild(document.createTextNode(buffer.replace(/~/g,' ')));buffer='';}}
 function inline(tex){flush();const el=document.createElement('span');el.className='physics-inline-math';el.textContent=`\\(${tex}\\)`;row.appendChild(el);}
 function groupEnd(start){let n=0;for(let k=start;k<src.length;k++){if(src[k]==='\\'){k++;continue;}if(src[k]==='{')n++;else if(src[k]==='}'&&--n===0)return k+1;}return -1;}
 while(pos<src.length){
   if(src[pos]==='*'){
     const bold=physicsBoldSpanAt(src,pos);
     if(bold){
       flush();
       const strong=document.createElement('strong');
       strong.className=bold.weight===800?'question-bold-heavy':'question-bold-soft';
       physicsAppendTextLine(strong,bold.content);
       row.appendChild(strong);pos=bold.end;continue;
     }
   }
   if(src[pos]==='$'&&src[pos+1]!=='$'){
     const end=src.indexOf('$',pos+1);if(end>pos+1){inline(src.slice(pos+1,end));pos=end+1;continue;}
   }
   if(src.startsWith('\\(',pos)){const end=src.indexOf('\\)',pos+2);if(end>=0){inline(src.slice(pos+2,end));pos=end+2;continue;}}
   const command=src.slice(pos).match(/^\\(boxed|frac|sqrt|text|mathrm)\{/);
   if(command){
     let end=groupEnd(pos+command[0].length-1);
     if(end>=0&&command[1]==='frac'){end=src[end]==='{'?groupEnd(end):-1;}
     if(end>=0){
       if(command[1]==='text'){flush();physicsAppendTextLine(row,src.slice(pos+command[0].length,end-1));}
       else inline(src.slice(pos,end));
       pos=end;continue;
     }
   }
   const symbol=src.slice(pos).match(/^\\(?:Delta|lambda|varepsilon|epsilon|sigma|alpha|beta|partial|pi|times|cdot|le|ge)(?![a-zA-Z])(?:[ \t]+[A-Za-z](?![\p{L}]))?/u);
   if(symbol){inline(symbol[0]);pos+=symbol[0].length;continue;}
   buffer+=src[pos++];
 }
 flush();
}

// MathJax v3 must not run overlapping typesetting jobs. Share a small queue
// with the bank/game so live-preview batches do not race other renderers.
let physicsMathQueue=Promise.resolve();
function physicsTypesetSerial(hosts,valid=()=>true){
 const job=physicsMathQueue.catch(()=>{}).then(async()=>{
   const mj=window.MathJax;if(!mj||!valid())return;
   await Promise.resolve(mj.startup?.promise);
   const connected=hosts.filter(el=>el.isConnected);
   if(connected.length&&valid()&&mj.typesetPromise)await mj.typesetPromise(connected);
 });
 physicsMathQueue=job.catch(()=>{});return job;
}
function typesetPhysicsMath(host){
 if(!host)return;
 clearTimeout(host._physicsMathTimer);
 const revision=(host._physicsMathRevision||0)+1;host._physicsMathRevision=revision;
 host._physicsMathTimer=setTimeout(()=>{
   physicsTypesetSerial([host],()=>host._physicsMathRevision===revision).then(()=>{
     if(host.isConnected&&host._physicsMathRevision===revision&&typeof host._physicsAfterTypeset==='function')host._physicsAfterTypeset();
   }).catch(()=>{});
 },65);
}

function appendPhysicsRenderedLines(host,tex){
 for(const line of physicsDisplayLines(tex)){
   if(line.trim()==='---'){const hr=document.createElement('hr');hr.className='physics-question-separator';host.appendChild(hr);continue;}
   const image=line.trim().match(/^\{\{img:([^}]+)\}\}$/);
   if(image){const wrap=document.createElement('div');wrap.className='physics-inline-illustration';const img=document.createElement('img');img.src=image[1].trim();img.alt='Imagem do enunciado';img.setAttribute('data-image-zoom','1');img.tabIndex=0;img.setAttribute('role','button');img.title='Ampliar imagem';img.setAttribute('aria-label','Ampliar imagem do enunciado');img.loading='lazy';const missing=document.createElement('div');missing.className='physics-image-missing';missing.hidden=true;missing.textContent='Não foi possível carregar a imagem: '+image[1].trim();img.addEventListener('error',()=>{img.hidden=true;missing.hidden=false;});wrap.append(img,missing);host.appendChild(wrap);continue;}
   if(!line.trim()){
     const space=document.createElement('div');space.className='physics-display-gap';host.appendChild(space);continue;
   }
   const text=physicsTextLine(line);
   if(text!==null){const row=document.createElement('div');row.className='physics-prose-line';physicsAppendTextLine(row,text);host.appendChild(row);continue;}
   const scroll=document.createElement('div');scroll.className='physics-math-line';
   const inner=document.createElement('div');inner.className='physics-math-inner';inner.textContent=`\\[${line}\\]`;
   scroll.appendChild(inner);host.appendChild(scroll);
 }
}
function setPhysicsMath(host,tex){
 if(!host)return;
 if(window.MathJax?.typesetClear)try{window.MathJax.typesetClear([host]);}catch{}
 host.replaceChildren();
 host.classList.add('physics-mixed-display');
 appendPhysicsRenderedLines(host,tex);
 typesetPhysicsMath(host);
}

// Make the explicit text mode convenient without changing existing stored templates.
function physicsEditorInsertTextLine(){
 const el=document.getElementById('physicsFormulaLatex');if(!el)return;
 if(el.readOnly)return;physicsHistoryPrepare();
 const a=el.selectionStart??el.value.length,b=el.selectionEnd??a;
 const selected=el.value.slice(a,b);const prefix=a>0&&el.value[a-1]!=='\n'?'\n':'';
 const suffix=b<el.value.length&&el.value[b]!=='\n'?'\n':'';
 const inserted=prefix+'Texto: '+selected+suffix;
 el.setRangeText(inserted,a,b,'end');el.focus();
 const pos=a+prefix.length+7+selected.length;el.setSelectionRange(pos,pos);
 updatePhysicsFormulaEditorPreview();
}

function physicsPaletteForQuestion(){
 // A mesma paleta para todo o banco: nunca ordenar pela resposta atual.
 const base=[...new Set([...PHYSICS_SYMBOLS,'ΔT_total'])];
 const extras=new Set();
 for(const q of physicsQuestions()){
   const focus=String(q.fisica_foco||'').trim();
   if(focus && !base.includes(focus) && !/^\d/.test(focus))extras.add(focus);
   for(const marker of physicsFormulaMarkers(q.fisica_formula_latex)){
     const symbol=marker.correct;
     if(symbol && !base.includes(symbol) && /^[\p{L}Δ∂][\p{L}\p{N}_·]*$/u.test(symbol))extras.add(symbol);
   }
 }
 return [...base,...[...extras].sort((a,b)=>a.localeCompare(b,'pt',{sensitivity:'variant'}))];
}

function physicsSymbolPaletteHTML(q){
 return `<div class="physics-symbol-palette" aria-label="Símbolos de Física">${physicsPaletteForQuestion(q).map(s=>`<button type="button" class="physics-symbol-key" onclick="physicsInsertSymbol(${JSON.stringify(s).replace(/"/g,'&quot;')})">${esc(s)}</button>`).join('')}</div>`;
}

function physicsNewFormulaState(q){
 const markers=physicsFormulaMarkers(q.fisica_formula_latex);
 return {questionId:String(q.id),markers,values:Array(markers.length).fill(''),active:0,reveal:false};
}

function physicsRenderCurrentFormula(){
 const q=currentPhysicsQuestion();
 const state=currentPhysicsFormulaState;
 if(!q||!state)return;
 const host=document.getElementById('physicsFormulaDisplay');
 setPhysicsMath(host,physicsTemplateToTex(q.fisica_formula_latex,state,state.reveal));
 const count=document.getElementById('physicsBlankCounter');
 if(count)count.textContent=state.markers.length?`Espaço ${Math.min(state.active+1,state.markers.length)} de ${state.markers.length}`:'Sem espaços';
 const input=document.getElementById('physicsFormulaEntry');
 if(input && document.activeElement!==input)input.value=state.values[state.active]||'';
 document.querySelectorAll('[data-physics-blank-index]').forEach(b=>b.classList.toggle('active',Number(b.dataset.physicsBlankIndex)===state.active));
}

function physicsSelectBlank(index){
 const state=currentPhysicsFormulaState;if(!state)return;
 state.active=Math.max(0,Math.min(state.markers.length-1,Number(index)||0));
 const input=document.getElementById('physicsFormulaEntry');if(input){input.value=state.values[state.active]||'';input.focus();}
 physicsRenderCurrentFormula();
}

function physicsInsertSymbol(symbol){
 const state=currentPhysicsFormulaState;if(!state||state.reveal||!state.markers.length)return;
 state.values[state.active]=symbol;
 const input=document.getElementById('physicsFormulaEntry');if(input)input.value=symbol;
 const next=state.values.findIndex((v,i)=>i>state.active&&!v);
 if(next>=0)state.active=next;
 physicsRenderCurrentFormula();
}

function physicsFormulaEntryChanged(value){
 const state=currentPhysicsFormulaState;if(!state||state.reveal||!state.markers.length)return;
 state.values[state.active]=value;
 physicsRenderCurrentFormula();
}

function physicsFormulaBlankButtonsHTML(state){
 return `<div class="physics-blank-selector">${state.markers.map((m,i)=>`<button type="button" data-physics-blank-index="${i}" onclick="physicsSelectBlank(${i})">${i+1}</button>`).join('')}<span id="physicsBlankCounter" class="small"></span></div>`;
}


const PHYSICS_VALUE_KEYS=['×10','×','·','/','+','-','^','(',')',',','.','≤','≥','=','⁻','⁺','⁰','¹','²','³','⁴','⁵','⁶','⁷','⁸','⁹'];
function physicsValuePaletteHTML(){
 return `<div class="physics-unit-symbols"><span class="small"><strong>Teclado da expressão / valor</strong></span><div class="physics-unit-palette" aria-label="Teclado matemático do espaço ativo">${PHYSICS_VALUE_KEYS.map(k=>`<button type="button" onpointerdown="event.preventDefault()" onclick="physicsInsertValue(${JSON.stringify(k).replace(/"/g,'&quot;')})">${esc(k)}</button>`).join('')}</div></div>`;
}
function physicsInsertValue(text){
 const state=currentPhysicsFormulaState;
 if(!state||state.reveal||!state.markers.length)return;
 physicsInsertAtInput(document.getElementById('physicsFormulaEntry'),text);
}

const PHYSICS_UNIT_KEYS=['W','J','K','m','kg','s','°C','²','³','⁴','⁵','⁻¹','⁻²','⁻³','⁻⁴','/','·','×','(',')','^','10'];
let physicsEditorNames=[];
let physicsEditorUnitTargetId='physicsUnit';

function physicsNamesForQuestion(q){
 return Array.isArray(q?.fisica_nomes)?q.fisica_nomes.map(x=>String(x||'').trim()).filter(Boolean):[];
}

function physicsUnitAnswers(q){
 const values=q?.fisica_unidades??q?.respostas?.[1]??[];
 return Array.isArray(values)?values.map(x=>String(x??'').trim()).filter(Boolean):[];
}
function physicsRequiresName(q){return q?.fisica_exige_nome??(physicsNamesForQuestion(q).length>0);}
function physicsRequiresUnit(q){return q?.fisica_exige_unidade??(physicsUnitAnswers(q).length>0);}
function physicsSetEditorRequirements(name=true,unit=true){
 const n=document.getElementById('physicsRequireName'),u=document.getElementById('physicsRequireUnit');
 if(n)n.checked=!!name;if(u)u.checked=!!unit;physicsSyncEditorRequirements();
}
function physicsSyncEditorRequirements(){
 const name=!!document.getElementById('physicsRequireName')?.checked;
 const unit=!!document.getElementById('physicsRequireUnit')?.checked;
 document.getElementById('physicsNameOptions')?.classList.toggle('hidden',!name);
 document.getElementById('physicsUnitOptions')?.classList.toggle('hidden',!unit);
}
function physicsUnitNorm(value){
 const supers={'⁰':'0','¹':'1','²':'2','³':'3','⁴':'4','⁵':'5','⁶':'6','⁷':'7','⁸':'8','⁹':'9','⁻':'-'};
 return String(value??'')
   .toLowerCase()
   .normalize('NFD').replace(/[\u0300-\u036f]/g,'')
   .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]/g,ch=>supers[ch]||ch)
   .replace(/\bpor\b/g,'/')
   .replace(/[·×*]/g,'')
   .replace(/[()\s]/g,'')
   .replace(/[^a-z0-9/^.\-]/g,'');
}

function physicsInsertAtInput(input,text){
 if(!input||input.disabled||input.readOnly)return;
 const value=String(input.value||'');
 const start=typeof input.selectionStart==='number'?input.selectionStart:value.length;
 const end=typeof input.selectionEnd==='number'?input.selectionEnd:start;
 input.value=value.slice(0,start)+text+value.slice(end);
 const pos=start+text.length;
 try{input.focus();input.setSelectionRange(pos,pos);}catch{}
 input.dispatchEvent(new Event('input',{bubbles:true}));
}

function physicsUnitPaletteHTML(target='game'){
 const handler=target==='editor'?'physicsEditorInsertUnit':'physicsInsertUnit';
 return `<div class="physics-unit-symbols"><span class="small"><strong>Teclado da unidade</strong></span><div class="physics-unit-palette">${PHYSICS_UNIT_KEYS.map(k=>`<button type="button" onclick="${handler}(${JSON.stringify(k).replace(/"/g,'&quot;')})">${esc(k)}</button>`).join('')}</div></div>`;
}

function physicsInsertUnit(text){
 physicsInsertAtInput(document.getElementById('physicsUnitEntry'),text);
}

function physicsNameSetHTML(q,i){
 const values=physicsNamesForQuestion(q);
 if(!physicsRequiresName(q))return '';
 return `<div class="physics-names-block">
   <label>Nome da grandeza / elemento <span class="small">— basta uma designação correta</span></label>
   <div class="multi-train-slot physics-name-set" data-physics-name-set data-used="">
     <div class="multi-train-head"><span class="multi-train-counter" data-physics-name-counter>0/1</span></div>
     <div class="multi-train-row"><input class="physics-name-input" data-physics-name-input autocomplete="off" placeholder="Escreva um nome"><button type="button" class="secondary" data-physics-name-submit onclick="physicsSubmitName(${i})">OK</button></div>
     <div class="multi-train-accepted" data-physics-name-accepted></div>
   </div>
 </div>`;
}

function physicsRevealMissingNames(q){
 const slot=document.querySelector('[data-physics-name-set]');if(!slot||slot.dataset.missingRevealed==='1')return;
 const values=physicsNamesForQuestion(q);
 const host=slot.querySelector('[data-physics-name-accepted]');
 // As alternativas não são respostas em falta quando uma já foi acertada.
 if(!physicsNamesComplete(q)){
   values.forEach(value=>{const chip=document.createElement('span');chip.className='multi-train-chip multi-train-missing';chip.textContent=value;host?.appendChild(chip);});
 }
 slot.dataset.missingRevealed='1';
 const input=slot.querySelector('[data-physics-name-input]'),btn=slot.querySelector('[data-physics-name-submit]');if(input)input.disabled=true;if(btn)btn.disabled=true;
}

function physicsNamesComplete(q){
 if(!physicsRequiresName(q))return true;
 const values=physicsNamesForQuestion(q);if(!values.length)return false;
 const slot=document.querySelector('[data-physics-name-set]');
 const used=(slot?.dataset.used||'').split(',').filter(Boolean).map(Number);
 return used.some(idx=>Number.isInteger(idx)&&idx>=0&&idx<values.length);
}

function physicsSubmitName(i){
 const q=questions[i],card=document.getElementById('phq'+i),slot=card?.querySelector('[data-physics-name-set]'),input=slot?.querySelector('[data-physics-name-input]');
 if(!q||!card||!slot||!input||input.disabled||card.dataset.done==='1')return;
 const value=input.value.trim();if(!value)return;
 const values=physicsNamesForQuestion(q),used=(slot.dataset.used||'').split(',').filter(Boolean).map(Number);
 const duplicate=values.findIndex((v,idx)=>used.includes(idx)&&normAnswer(v)===normAnswer(value));
 if(duplicate>=0){input.value='';input.placeholder='Nome já indicado';return;}
 const matched=values.findIndex((v,idx)=>!used.includes(idx)&&normAnswer(v)===normAnswer(value));
 if(matched<0){input.classList.add('multi-train-wrong');physicsFailFormulaQuestion(i);return;}
 used.push(matched);slot.dataset.used=used.join(',');
 const host=slot.querySelector('[data-physics-name-accepted]');if(host){const chip=document.createElement('span');chip.className='multi-train-chip';chip.textContent=values[matched];host.appendChild(chip);}
 const counter=slot.querySelector('[data-physics-name-counter]');if(counter)counter.textContent='1/1';
 input.value='';
 input.placeholder='Designação correta';
 input.disabled=true;slot.querySelector('[data-physics-name-submit]')?.setAttribute('disabled','disabled');
}

function physicsFailFormulaQuestion(i){
 const q=questions[i],card=document.getElementById('phq'+i),state=currentPhysicsFormulaState;if(!q||!card||!state||card.dataset.done==='1')return;
 state.reveal=true;physicsRenderCurrentFormula();
 physicsRevealMissingNames(q);
 const unitInput=document.getElementById('physicsUnitEntry'),unitAnswers=physicsUnitAnswers(q);
 if(unitInput){unitInput.value=unitAnswers[0]||'';unitInput.classList.add('fill-result-wrong');unitInput.disabled=true;}
 document.getElementById('physicsFormulaEntry')?.setAttribute('disabled','disabled');
 card.querySelectorAll('[data-physics-name-input],[data-physics-name-submit]').forEach(el=>el.disabled=true);
 card.classList.add('physics-formula-wrong');
 lockFillQuestion(card);
 if(registerPhysicsAttempt(i,false))physicsFeedback(i,false,q.explicacao);
}

function renderPhysicsEditorNames(){
 const host=document.getElementById('physicsEditorNamesList');if(!host)return;
 host.innerHTML=physicsEditorNames.length?physicsEditorNames.map((name,idx)=>`<span class="physics-editor-name-chip"><span>${esc(name)}</span><button type="button" onclick="physicsEditorRemoveName(${idx})">×</button></span>`).join(''):'<span class="small">Ainda não adicionou nenhum nome.</span>';
 const count=document.getElementById('physicsEditorNamesCount');if(count)count.textContent=String(physicsEditorNames.length);
}

function physicsEditorAddName(){
 const input=document.getElementById('physicsEditorNameInput');if(!input)return;const value=input.value.trim();if(!value)return;
 if(!physicsEditorNames.some(x=>normAnswer(x)===normAnswer(value)))physicsEditorNames.push(value);
 input.value='';renderPhysicsEditorNames();input.focus();
}
function physicsEditorRemoveName(idx){physicsEditorNames.splice(idx,1);renderPhysicsEditorNames();}
function physicsEditorSetNames(values){physicsEditorNames=Array.isArray(values)?[...values]:[];renderPhysicsEditorNames();}
function physicsEditorRememberUnitTarget(id){if(id==='physicsUnit'||id==='physicsUnitAlternatives')physicsEditorUnitTargetId=id;}
function physicsEditorInsertUnit(text){
 const input=document.getElementById(physicsEditorUnitTargetId)||document.getElementById('physicsUnit');physicsInsertAtInput(input,text);
}

function physicsFormulaQuestionHTML(q,i){
 currentPhysicsFormulaState=physicsNewFormulaState(q);
 return `
   <div class="physics-symbols-title"><strong>Símbolos disponíveis</strong><span class="small">Clique num símbolo para o colocar no espaço ativo.</span></div>
   ${physicsSymbolPaletteHTML(q)}
   <div id="physicsFormulaDisplay" class="physics-formula-display"></div>
   ${physicsFormulaBlankButtonsHTML(currentPhysicsFormulaState)}
   ${physicsNameSetHTML(q,i)}
   <div class="physics-formula-entry-row">
     <div><label>Escrever no espaço ativo</label><input id="physicsFormulaEntry" autocomplete="off" oninput="physicsFormulaEntryChanged(this.value)" placeholder="Símbolo, número ou valor">${physicsValuePaletteHTML()}</div>
     ${physicsRequiresUnit(q)?`<div><label>Unidade SI</label><input id="physicsUnitEntry" autocomplete="off" placeholder="Escreva a unidade SI">${physicsUnitPaletteHTML('game')}</div>`:''}
   </div>
   <div class="actions"><button class="primary" onclick="physicsCheckFormulaQuestion(${i})">Corrigir resposta</button><button type="button" class="secondary" onclick="physicsCheckFormulaQuestion(${i},true)">Não quero responder</button><button class="secondary" onclick="physicsClearActiveBlank()">Limpar espaço ativo</button><span class="small" data-answer-completion-message role="status" aria-live="polite"></span></div>`;
}

function physicsClearActiveBlank(){
 const state=currentPhysicsFormulaState;if(!state||state.reveal)return;
 state.values[state.active]='';const input=document.getElementById('physicsFormulaEntry');if(input){input.value='';input.focus();}physicsRenderCurrentFormula();
}

function physicsCheckFormulaQuestion(i,skip=false){
 const q=questions[i],card=document.getElementById('phq'+i),state=currentPhysicsFormulaState;if(!q||!card||!state||card.dataset.done==='1')return;
 const unitInput=document.getElementById('physicsUnitEntry');
 const unitValue=unitInput?.value?.trim()||'';
 const unitAnswers=physicsUnitAnswers(q);
 if(skip){answerCompletionMessage(card,'');physicsFailFormulaQuestion(i);return;}
 const nameEntry=card.querySelector('[data-physics-name-input]');
 const missingFormula=state.markers.some((m,idx)=>!String(state.values[idx]??'').trim());
 const missingName=physicsRequiresName(q)&&!physicsNamesComplete(q)&&!nameEntry?.value?.trim();
 const missingUnit=physicsRequiresUnit(q)&&!unitValue;
 if(missingFormula||missingName||missingUnit){
   const missing=[];
   if(missingFormula)missing.push('os espaços da fórmula');
   if(missingName)missing.push('a designação');
   if(missingUnit)missing.push('a unidade SI');
   answerCompletionMessage(card,'Preencha '+missing.join(', ')+' antes de corrigir a resposta.');
   return;
 }
 answerCompletionMessage(card,'');
 const formulaOK=state.markers.every((m,idx)=>state.values[idx] && physicsFormulaAnswerMatches(state.values[idx],m.answers));
 const unitOK=!physicsRequiresUnit(q)||(!!unitValue&&unitAnswers.some(a=>physicsUnitNorm(a)===physicsUnitNorm(unitValue)));
 const nameField=card.querySelector('[data-physics-name-input]');
 if(!physicsNamesComplete(q)&&nameField&&!nameField.disabled&&nameField.value.trim()){
   physicsSubmitName(i);
   if(card.dataset.done==='1')return;
 }
 const namesOK=physicsNamesComplete(q);
 const ok=formulaOK&&unitOK&&namesOK;
 if(ok){
   card.classList.add('physics-formula-correct');
   if(unitInput){unitInput.classList.add('fill-result-correct');unitInput.disabled=true;}
   const nameInput=card.querySelector('[data-physics-name-input]'),nameBtn=card.querySelector('[data-physics-name-submit]');if(nameInput)nameInput.disabled=true;if(nameBtn)nameBtn.disabled=true;
   state.reveal=true;physicsRenderCurrentFormula();
   document.getElementById('physicsFormulaEntry')?.setAttribute('disabled','disabled');
   lockFillQuestion(card);
   if(registerPhysicsAttempt(i,true))physicsFeedback(i,true,q.explicacao);
   return;
 }
 physicsFailFormulaQuestion(i);
}

function togglePhysicsEditor(){
 syncQuestionCategorySuggestions();
 syncPhysicsEditorChapter();
 const isPhysics=document.getElementById('questionArea')?.value==='fisica';
 const isFill=document.getElementById('type')?.value==='fill';
 document.getElementById('physicsFormulaEditorBlock')?.classList.toggle('hidden',!(isPhysics&&isFill));
 const help=document.getElementById('fillEditorHelp');
 if(help&&isPhysics&&isFill)help.innerHTML='O texto abaixo é opcional e serve como título/explicação da pergunta. A resposta principal é criada no bloco <strong>Fórmula visual de Física</strong>.';
 if(isPhysics&&isFill){physicsSyncEditorRequirements();updatePhysicsFormulaEditorPreview();}
 else{if(physicsLiveModel?.edit)physicsLiveCloseBlock(physicsLiveModel,false);if(document.getElementById('physicsLiveWorkspace')?.classList.contains('physics-live-expanded'))togglePhysicsLiveExpanded(false);}
}

function renderPhysicsEditorSymbolPalette(){
 const host=document.getElementById('physicsEditorSymbolPalette');if(!host)return;
 host.innerHTML=PHYSICS_SYMBOLS.map(symbol=>`<button type="button" class="physics-symbol-key" data-physics-editor-symbol="${esc(symbol)}">${esc(symbol)}</button>`).join('');
 host.querySelectorAll('[data-physics-editor-symbol]').forEach(btn=>{
   btn.addEventListener('click',()=>physicsEditorInsert(physicsSymbolToTex(btn.dataset.physicsEditorSymbol||'')));
 });
}

function physicsEditorInsert(text){
 const el=document.getElementById('physicsFormulaLatex');if(!el)return;
 if(el.readOnly)return;physicsHistoryPrepare();
 const a=el.selectionStart??el.value.length,b=el.selectionEnd??a;
 el.value=el.value.slice(0,a)+text+el.value.slice(b);
 const pos=a+text.length;el.focus();el.setSelectionRange(pos,pos);updatePhysicsFormulaEditorPreview();
}

function physicsEditorWrapBold(heavy=false){
 const el=document.getElementById('physicsFormulaLatex');if(!el)return;
 if(el.readOnly)return;physicsHistoryPrepare();
 const a=el.selectionStart??el.value.length,b=el.selectionEnd??a;
 const selected=el.value.slice(a,b)||'texto';
 // Wrap each non-empty line separately, so normal line breaks still work.
 const mark=heavy?'****':'**';
 const wrapped=selected.split('\n').map(line=>line.trim()?`${mark}${line}${mark}`:line).join('\n');
 el.setRangeText(wrapped,a,b,'end');el.focus();
 if(!el.value.slice(a,a+wrapped.length).includes('\n'))el.setSelectionRange(a+mark.length,a+wrapped.length-mark.length);
 updatePhysicsFormulaEditorPreview();
}

// Convert only the selected horizontal whitespace into LaTeX non-breaking spaces.
function physicsEditorConvertSpacesToTilde(){
 const el=document.getElementById('physicsFormulaLatex');if(!el||el.disabled||el.readOnly)return;
 const a=el.selectionStart??0,b=el.selectionEnd??a,direction=el.selectionDirection||'none';
 const selected=el.value.slice(a,b),converted=selected.replace(/[ \t\u00a0]/g,'~');
 el.focus({preventScroll:true});
 el.setSelectionRange(a,b,direction);
 if(a===b||selected===converted)return;
 physicsHistoryPrepare();el.setRangeText(converted,a,b,'select');
 el.setSelectionRange(a,a+converted.length,direction);
 updatePhysicsFormulaEditorPreview();
}

function physicsEditorWrapBlank(){
 const el=document.getElementById('physicsFormulaLatex');if(!el)return;
 if(el.readOnly)return;physicsHistoryPrepare();
 const a=el.selectionStart??0,b=el.selectionEnd??a,selected=el.value.slice(a,b);
 const wrapped=`[[${selected}]]`;
 el.value=el.value.slice(0,a)+wrapped+el.value.slice(b);
 el.focus();el.setSelectionRange(a+2,a+2+selected.length);updatePhysicsFormulaEditorPreview();
}

// Editor only: preview the solution using the same renderer as the game.
function togglePhysicsEditorPreviewAnswers(){
 const button=document.getElementById('physicsPreviewAnswersToggle');if(!button)return;
 button.setAttribute('aria-pressed',String(button.getAttribute('aria-pressed')!=='true'));
 updatePhysicsFormulaEditorPreview(true);
}
function togglePhysicsLiveExpanded(force,previewOnly=false){
 const workspace=document.getElementById('physicsLiveWorkspace'),button=document.getElementById('physicsLiveExpand');
 if(!workspace||!button)return;
 const expanded=typeof force==='boolean'?force:!workspace.classList.contains('physics-live-expanded');
 const only=expanded&&previewOnly;
 workspace.classList.toggle('physics-live-expanded',expanded);
 workspace.classList.toggle('physics-live-preview-only',only);
 document.body.classList.toggle('physics-live-lock',expanded);
 button.setAttribute('aria-pressed',String(expanded&&!only));
 button.textContent=expanded&&!only?'⛶ Sair da vista ampliada':'⛶ Ampliar editor';
 const preview=document.getElementById('physicsPreviewExpand');
 if(preview){preview.setAttribute('aria-pressed',String(only));preview.textContent=only?'↙ Voltar à edição lado a lado':'⛶ Ecrã inteiro';}
 requestAnimationFrame(()=>physicsLiveScheduleWork());
}
function togglePhysicsPreviewExpanded(){
 const only=document.getElementById('physicsLiveWorkspace')?.classList.contains('physics-live-preview-only');
 togglePhysicsLiveExpanded(!only,!only);
}
function physicsLiveFollowEnabled(){
 return !!document.getElementById('physicsLiveFollow')?.checked&&!document.getElementById('physicsLiveWorkspace')?.classList.contains('physics-live-preview-only');
}
// Each block owns a stable DOM node and an exact range in the canonical textarea.
// Only blocks near the viewport are typeset. Edits preserve other rendered nodes.
let physicsLiveModel=null;
function physicsLiveGetModel(){
 const source=document.getElementById('physicsFormulaLatex'),host=document.getElementById('physicsFormulaEditorPreview');
 if(!source||!host)return null;
 if(physicsLiveModel?.host===host)return physicsLiveModel;
 const m={source,host,rows:[],near:new Set(),sourceValue:null,reveal:false,timer:0,frame:0,busy:false,refresh:false,edit:null,follow:false,observer:null,followFrame:0,sourceScrollFrame:0};
 if('IntersectionObserver' in window)m.observer=new IntersectionObserver(entries=>{
   for(const entry of entries){const row=entry.target._physicsRow;if(!row||!entry.target.isConnected)continue;
     if(entry.isIntersecting)m.near.add(row);else m.near.delete(row);
   }
   physicsLiveScheduleWork();
 },{root:host,rootMargin:'350px 0px',threshold:0});
 host.classList.add('physics-mixed-display');physicsLiveModel=m;return m;
}
function physicsLiveEstimate(raw){
 if(!raw.trim())return 8;
 if(raw.trim()==='---')return 37;
 if(/^\s*\{\{img:/.test(raw))return 230;
 if(/\\begin\{(?:array|tabular|aligned|matrix|cases)/.test(raw))return Math.min(1200,64+(raw.match(/\\\\/g)||[]).length*34);
 if(/\\(?:frac|boxed|sqrt|vec|sum|int)\b|[=^_]/.test(raw))return 64;
 return Math.max(26,Math.min(600,26*Math.ceil(raw.length/65)));
}
function physicsLiveMakeRow(m,block){
 const el=document.createElement('div'),content=document.createElement('div'),button=document.createElement('button');
 el.className='physics-live-row';content.className='physics-live-row-content';
 button.type='button';button.className='physics-live-edit-block';button.textContent='✎';button.title='Editar este bloco';button.setAttribute('aria-label','Editar este bloco de LaTeX');
 el.append(content,button);
 const row={...block,el,content,button,remove:null,rendered:false,renderedRaw:null,renderedReveal:null};
 el._physicsRow=row;physicsLiveSetEstimate(row);return row;
}
function physicsLiveSetEstimate(row){
 row.content.style.minHeight=physicsLiveEstimate(row.raw)+'px';row.el.classList.add('physics-live-awaiting');
}
function physicsLiveDispose(m,row){
 m.observer?.unobserve(row.el);m.near.delete(row);
 if(row.rendered&&window.MathJax?.typesetClear)try{window.MathJax.typesetClear([row.content]);}catch{}
 row.el.remove();
}
function physicsLiveDirty(m,row){return !row.rendered||row.renderedRaw!==row.raw||(row.raw.includes('[[')&&row.renderedReveal!==m.reveal);}
function physicsLiveCloseBlock(m,refresh=true){
 if(!m?.edit)return;
 const {row,box}=m.edit;row.el.classList.remove('physics-live-row-editing');box.remove();m.edit=null;m.forceBlocks=true;
 if(refresh)updatePhysicsFormulaEditorPreview(true);
}
function physicsLiveOpenBlock(m,row){
 if(physicsLatexImageBusy)return;
 if(!m||m.source.value!==m.sourceValue){updatePhysicsFormulaEditorPreview(true);return;}
 if(m.edit?.row===row){m.edit.input.focus({preventScroll:true});return;}
 if(m.edit){physicsLiveCloseBlock(m,false);if(m.busy){m.refresh=true;return;}physicsLiveReconcile(m);if(!row.el.isConnected)return;}
 const box=document.createElement('div'),input=document.createElement('textarea'),controls=document.createElement('div'),label=document.createElement('label'),done=document.createElement('button');
 box.className='physics-live-inline-editor';controls.className='physics-live-inline-controls';label.textContent='Editar este bloco';
 input.className='physics-live-inline-input';input.setAttribute('aria-label','Editar o bloco selecionado');input.spellcheck=false;input.value=row.raw;input.rows=Math.min(12,Math.max(3,row.raw.split('\n').length+1));
 done.type='button';done.className='secondary';done.textContent='Concluir edição';controls.append(label,done);box.append(controls,input);row.el.appendChild(box);row.el.classList.add('physics-live-row-editing');
 const edit={row,box,input,start:row.start,end:row.end,fullSource:m.source.value};m.edit=edit;
 function selection(){if(m.edit!==edit)return;m.source.setSelectionRange(edit.start+input.selectionStart,edit.start+input.selectionEnd);}
 input.addEventListener('beforeinput',event=>physicsHistoryBeforeInput(m,event));
 input.addEventListener('input',event=>{
   if(m.edit!==edit||m.source.value!==edit.fullSource){physicsLiveCloseBlock(m);return;}
   // Synchronize immediately: the normal save and draft logic reads this field.
   m.source.setRangeText(input.value,edit.start,edit.end,'preserve');edit.end=edit.start+input.value.length;edit.fullSource=m.source.value;selection();
   updatePhysicsFormulaEditorPreview(false,event);
 });
 input.addEventListener('select',selection);input.addEventListener('keyup',selection);input.addEventListener('click',selection);
 done.addEventListener('click',()=>{physicsLiveCloseBlock(m);row.button.focus({preventScroll:true});});
 selection();input.focus({preventScroll:true});
 // Keep the live result above its editor visible, without scrolling the whole page.
 const h=m.host.getBoundingClientRect(),r=box.getBoundingClientRect();if(r.bottom>h.bottom-8)m.host.scrollTop+=Math.min(r.bottom-h.bottom+8,Math.max(0,r.top-h.top-12));
 physicsLiveScheduleWork();
}
function physicsLiveBlocks(m,src){
 if(!m.edit)return physicsDisplayBlocks(src);
 // While typing, keep that editing area stable even if Enter adds new blocks.
 // The normal splitter is restored immediately when this inline editor closes.
 const e=m.edit,b=physicsDisplayBlocks(src.slice(e.end));
 // The selected block may temporarily have unbalanced braces. Retain the
 // surrounding source using the previously known boundary, not the broken TeX.
 const oldBefore=m.rows.filter(r=>r!==e.row&&r.end<e.start).map(r=>({raw:src.slice(r.start,r.end),start:r.start,end:r.end}));
 const tailStart=e.end;
 // A valid source boundary immediately follows the selected block (if present).
 // Parsing from the end of the edited block, rather than its contents, keeps the tail independent.
 const suffix=b.filter((x,i)=>i!==0||x.raw!=='').map(x=>({raw:x.raw,start:x.start+tailStart,end:x.end+tailStart}));
 return [...oldBefore,{raw:src.slice(e.start,e.end),start:e.start,end:e.end},...suffix];
}
function physicsLiveReconcile(m){
 if(m.busy){m.refresh=true;return;}
 m.refresh=false;
 const src=m.source.value,reveal=document.getElementById('physicsPreviewAnswersToggle')?.getAttribute('aria-pressed')==='true';
 if(m.edit&&m.edit.fullSource!==src)physicsLiveCloseBlock(m,false);
 if(src===m.sourceValue&&reveal===m.reveal&&!m.forceBlocks){if(m.historyScroll){m.source.scrollTop=m.historyScroll.source;m.host.scrollTop=m.historyScroll.preview;m.historyScroll=null;m.follow=false;}physicsLiveScheduleWork();return;}
 m.forceBlocks=false;
 const button=document.getElementById('physicsPreviewAnswersToggle');if(button){button.textContent=reveal?'Ocultar respostas':'Mostrar respostas';button.disabled=!/\[\[[\s\S]*?\]\]/.test(src);}
 const note=document.getElementById('physicsPreviewAnswersNote');if(note)note.textContent=(reveal?'Respostas visíveis (primeira alternativa).':'Modo de jogo — respostas ocultas.')+' Clique num bloco para o editar.';
 const next=src.trim()||m.edit?physicsLiveBlocks(m,src):[],old=m.rows;
 let prefix=0,suffix=0;while(prefix<old.length&&prefix<next.length&&old[prefix].raw===next[prefix].raw)prefix++;
 while(suffix<old.length-prefix&&suffix<next.length-prefix&&old[old.length-1-suffix].raw===next[next.length-1-suffix].raw)suffix++;
 const rows=[],used=new Set();
 for(let i=0;i<next.length;i++){
   let row=i<prefix?old[i]:i>=next.length-suffix?old[old.length-(next.length-i)]:null;
   if(m.edit&&next[i].start===m.edit.start&&next[i].end===m.edit.end)row=m.edit.row;
   if(row&&used.has(row))row=null;
   if(!row&&i>=prefix&&i<old.length-suffix&&old[i]!==m.edit?.row&&!used.has(old[i]))row=old[i];
   if(row){if(!row.rendered&&row.raw!==next[i].raw){Object.assign(row,next[i]);physicsLiveSetEstimate(row);}else Object.assign(row,next[i]);}
   else row=physicsLiveMakeRow(m,next[i]);
   physicsLiveSyncBlockRemove(m,row);
   rows.push(row);used.add(row);
 }
 for(const row of old)if(!used.has(row))physicsLiveDispose(m,row);
 m.host.querySelector('.physics-live-empty')?.remove();
 // Move only nodes that changed position; do not rebuild the DOM or lose scroll.
 let cursor=m.host.firstChild;
 for(const row of rows){if(row.el===cursor)cursor=cursor.nextSibling;else m.host.insertBefore(row.el,cursor);if(!row.observed){row.observed=true;m.observer?.observe(row.el);if(!m.observer)m.near.add(row);}}
 m.rows=rows;m.sourceValue=src;m.reveal=reveal;physicsBlocksPaint(m);
 if(!rows.length){const empty=document.createElement('span');empty.className='small physics-live-empty';empty.textContent='A fórmula aparecerá aqui.';m.host.appendChild(empty);}
 if(m.historyScroll){const scroll=m.historyScroll;m.historyScroll=null;m.source.scrollTop=scroll.source;m.host.scrollTop=scroll.preview;m.follow=false;}
 else if(m.imageJump!=null){const row=rows.find(r=>r.start===m.imageJump);m.imageJump=null;m.follow=false;if(row&&m.host.clientHeight){const hostRect=m.host.getBoundingClientRect(),r=row.el.getBoundingClientRect();if(r.top<hostRect.top||r.bottom>hostRect.bottom)m.host.scrollTop+=r.top-hostRect.top-12;}}
 else if(m.follow){m.follow=false;physicsLiveFollowCaret();}
 physicsLiveScheduleWork();
}
function physicsLiveScheduleWork(){
 const m=physicsLiveModel;if(!m||m.frame||m.busy||!m.host.clientHeight)return;
 m.frame=requestAnimationFrame(()=>{m.frame=0;physicsLiveWork(m);});
}
async function physicsLiveWork(m){
 if(m.busy||!m.host.clientHeight)return;
 const selected=m.edit?.row;const candidates=[...m.near].filter(row=>row.el.isConnected&&physicsLiveDirty(m,row));
 if(selected&&physicsLiveDirty(m,selected)&&!candidates.includes(selected))candidates.unshift(selected);
 // Render visible/near blocks in small batches, yielding to typing and scrolling.
 const viewport=m.host.getBoundingClientRect();const priority=row=>{if(row===selected)return -1;const rect=row.el.getBoundingClientRect();return Math.max(0,viewport.top-rect.bottom,rect.top-viewport.bottom);};
 const batch=candidates.map(row=>({row,distance:priority(row)})).sort((a,b)=>a.distance-b.distance).slice(0,6).map(item=>item.row);if(!batch.length)return;
 m.busy=true;
 try{
   const mj=window.MathJax;await Promise.resolve(mj?.startup?.promise);
   if(m.refresh)return;
   const hosts=[];for(const row of batch){
     if(!row.el.isConnected)continue;
     if(row.rendered&&mj?.typesetClear)try{mj.typesetClear([row.content]);}catch{}
     row.content.replaceChildren();row.content.style.minHeight='';
     appendPhysicsRenderedLines(row.content,physicsTemplateToTex(row.raw,null,m.reveal));
     row.el.classList.remove('physics-live-awaiting');row.rendered=true;row.renderedRaw=row.raw;row.renderedReveal=m.reveal;
     if(row.content.querySelector('.physics-math-line,.physics-inline-math'))hosts.push(row.content);
   }
   if(hosts.length&&mj?.typesetPromise)await physicsTypesetSerial(hosts);
 }catch(error){console.warn('Pré-visualização LaTeX:',error);}
 finally{m.busy=false;if(m.refresh)physicsLiveReconcile(m);else physicsLiveScheduleWork();}
}
function physicsLiveFollowCaret(){
 const m=physicsLiveModel;if(!m||m.edit||!physicsLiveFollowEnabled()||!m.host.clientHeight||m.source.value!==m.sourceValue)return;
 const pos=m.source.selectionEnd??m.source.value.length;let lo=0,hi=m.rows.length-1;
 while(lo<hi){const mid=(lo+hi+1)>>1;if(m.rows[mid].start<=pos)lo=mid;else hi=mid-1;}
 const row=m.rows[lo];if(!row)return;const box=m.host.getBoundingClientRect(),r=row.el.getBoundingClientRect(),pad=12;
 if(r.top<box.top+pad)m.host.scrollTop+=r.top-box.top-pad;
 else if(r.bottom>box.bottom-pad)m.host.scrollTop+=r.height>m.host.clientHeight-pad*2?r.top-box.top-pad:r.bottom-box.bottom+pad;
}
function installPhysicsLiveEditor(){
 const m=physicsLiveGetModel();if(!m||m.source.dataset.liveInstalled)return;m.source.dataset.liveInstalled='1';
 m.source.addEventListener('focus',()=>{if(m.edit)physicsLiveCloseBlock(m);if(m.blockMode)physicsBlocksSetMode(m,false);});
 m.source.addEventListener('scroll',()=>{
   if(m.edit||!physicsLiveFollowEnabled()||document.activeElement!==m.source)return;
   cancelAnimationFrame(m.sourceScrollFrame);m.sourceScrollFrame=requestAnimationFrame(()=>{
     if(m.source.value!==m.sourceValue)return;
     const max=m.source.scrollHeight-m.source.clientHeight;if(max>0)m.host.scrollTop=m.source.scrollTop/max*Math.max(0,m.host.scrollHeight-m.host.clientHeight);
   });
 },{passive:true});
 for(const evt of ['click','keyup'])m.source.addEventListener(evt,()=>{cancelAnimationFrame(m.followFrame);m.followFrame=requestAnimationFrame(physicsLiveFollowCaret);});
 m.host.addEventListener('click',event=>{
   if(event.target.closest('.physics-live-inline-editor'))return;
   const row=event.target.closest('.physics-live-row')?._physicsRow;if(!row)return;
   if(m.blockMode){event.preventDefault();physicsBlocksSelect(m,row);return;}
   if(event.target.closest('img')||window.getSelection()?.toString())return;
   physicsLiveOpenBlock(m,row);
 });
 m.host.addEventListener('scroll',()=>{if(!m.observer)physicsLiveScheduleWork();},{passive:true});
 document.getElementById('physicsLiveFollow')?.addEventListener('change',physicsLiveFollowCaret);
 document.addEventListener('keydown',e=>{
   if(e.key!=='Escape'||document.getElementById('questionImageViewer')?.open)return;
   if(m.edit){e.preventDefault();physicsLiveCloseBlock(m);return;}
   if(m.blockMode){e.preventDefault();physicsBlocksSetMode(m,false);return;}
   if(document.getElementById('physicsLiveWorkspace')?.classList.contains('physics-live-expanded')){e.preventDefault();togglePhysicsLiveExpanded(false);}
 });
 if('ResizeObserver' in window)new ResizeObserver(()=>physicsLiveScheduleWork()).observe(m.host);
}
function updatePhysicsFormulaEditorPreview(immediate=false,event=null){
 const m=physicsLiveGetModel();if(!m)return;
 physicsHistoryRecord(m,event);
 if(m.blockSelection&&m.source.value!==m.sourceValue)physicsBlocksClear(m,false);
 if(m.edit&&m.edit.fullSource!==m.source.value)physicsLiveCloseBlock(m,false);
 if(!m.edit&&document.activeElement===m.source)m.follow=true;
 clearTimeout(m.timer);
 if(immediate===true){physicsLiveReconcile(m);return;}
 // Typing updates the real source immediately, but the expensive view waits
 // until a short pause. Repeated keystrokes never queue whole-document renders.
 m.timer=setTimeout(()=>physicsLiveReconcile(m),180);
}

// LaTeX illustrations share the same durable image upload endpoint as the
// multimedia statement. The formula stores only a reference, never base64.
let physicsLatexImageBusy=false,physicsLatexImagePickerContext=null;
function physicsLatexImageToken(path){
 if(typeof path!=='string'||!/^imagens\/[A-Za-z0-9._/-]+$/.test(path)||path.split('/').some(part=>part==='..'||part==='.'||!part))throw new Error('O servidor devolveu uma referência de imagem inválida.');
 return '{{img:'+path+'}}';
}
function physicsLatexImageInsertion(src,caret,path){
 const token=physicsLatexImageToken(path),blocks=physicsDisplayBlocks(src),pos=Math.max(0,Math.min(src.length,Number(caret)||0));
 let block=blocks[0];for(const candidate of blocks){if(candidate.start>pos)break;block=candidate;}
 // Do not cut a fraction, answer marker, table or formatted text in two.
 // Images occupy their own rendering block; an empty line is an exact placement.
 const desired=pos===block.start||!block.raw.trim()?block.start:block.end;
 function build(at){
   const prefix=at>0&&!/[\r\n]/.test(src[at-1])?'\n':'';
   const suffix=at<src.length&&/[\r\n]/.test(src[at])?'':'\n';
   const inserted=prefix+token+suffix,markerStart=at+prefix.length;
   const result=src.slice(0,at)+inserted+src.slice(at);
   if(!physicsDisplayBlocks(result).some(b=>b.start===markerStart&&b.raw.trim()===token))return null;
   let next=markerStart+token.length;if(result[next]==='\r')next++;if(result[next]==='\n')next++;
   return {at,inserted,result,markerStart,next,beforeIncomplete:at!==desired};
 }
 // An unfinished LaTeX environment would swallow an image inserted after it.
 const plan=build(desired)||(desired!==block.start?build(block.start):null);
 if(!plan)throw new Error('Não é possível inserir a imagem nesta posição. Termine a fórmula ou coloque o cursor numa linha livre.');
 return plan;
}
function physicsLatexImageStatus(message,error=false){
 const status=document.getElementById('physicsLatexImageStatus');if(status){status.textContent=message;status.classList.toggle('physics-image-error',error);}
}
function physicsLatexImageContext(){
 const m=physicsLiveGetModel();if(!m)return null;
 const caret=m.edit?m.edit.start+m.edit.input.selectionEnd:m.source.selectionEnd??m.source.value.length;
 return {m,caret,sourceValue:m.source.value,id:document.getElementById('editId')?.value||'',newId:newQuestionId};
}
function physicsLatexImageContextValid(context){
 return context&&context.m.source.value===context.sourceValue&&context.id===(document.getElementById('editId')?.value||'')&&context.newId===newQuestionId&&document.getElementById('questionArea')?.value==='fisica'&&document.getElementById('type')?.value==='fill';
}
async function physicsLatexVerifyImage(path){
 // Verify that the uploaded reference actually resolves and decodes in the browser.
 // This catches missing files/unsupported formats before saving the question.
 const img=new Image();
 await new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>{img.onload=img.onerror=null;reject(new Error('Não foi possível confirmar a imagem a tempo.'));},15000);
   img.onload=()=>{clearTimeout(timer);resolve();};
   img.onerror=()=>{clearTimeout(timer);reject(new Error('A imagem guardada não abre no navegador. Utilize PNG, JPEG ou WebP.'));};
   img.src=path;
 });
}
async function insertPhysicsLatexImageFiles(files,context=physicsLatexImageContext()){
 const list=[...(files||[])];if(!list.length||physicsLatexImageBusy||inlineImageUploads||generalImageReads||questionSaveInFlight)return;
 if(!IS_ADMIN){physicsLatexImageStatus('As imagens só podem ser inseridas no modo administrador local.',true);return;}
 if(!physicsLatexImageContextValid(context)){physicsLatexImageStatus('A pergunta mudou. Selecione novamente a posição e a imagem.',true);return;}
 const {m}=context,source=m.source,button=document.getElementById('physicsInsertImageBtn');
 const toolbar=document.getElementById('physicsFormulaToolbar'),palette=document.getElementById('physicsEditorSymbolPalette');
 const previous={readOnly:source.readOnly,toolbar:toolbar?.inert,palette:palette?.inert};
 physicsLatexImageBusy=true;inlineImageUploads++;physicsHistoryButtons(m);physicsBlocksButtons(m);
 if(m.edit)physicsLiveCloseBlock(m,false);
 source.readOnly=true;if(toolbar)toolbar.inert=true;if(palette)palette.inert=true;if(button)button.disabled=true;
 let count=0,attempt=0,moved=false,problem=[];
 try{
   // Validate placement before uploading, including incomplete LaTeX.
   physicsLatexImageInsertion(context.sourceValue,context.caret,'imagens/verificacao.png');
   for(const file of list){
     let path='';
     try{
       if(!physicsLatexImageContextValid(context))throw new Error('A pergunta mudou durante o carregamento.');
       physicsLatexImageStatus('A carregar imagem '+(++attempt)+' de '+list.length+'…');
       path=await uploadInlineImageFile(file);physicsLatexImageToken(path);await physicsLatexVerifyImage(path);
       if(!physicsLatexImageContextValid(context))throw new Error('A pergunta mudou durante o carregamento.');
       const plan=physicsLatexImageInsertion(context.sourceValue,context.caret,path);
       physicsHistoryPrepare(m);source.setRangeText(plan.inserted,plan.at,plan.at,'end');
       context.sourceValue=source.value;context.caret=plan.next;source.setSelectionRange(plan.next,plan.next);
       m.imageJump=plan.markerStart;moved=moved||plan.beforeIncomplete;count++;
       updatePhysicsFormulaEditorPreview(true);
       // Immediate durable draft checkpoint after every successfully inserted image.
       try{await saveQuestionEditorDraft('rascunho',true);}catch(e){problem.push('Cópia local do rascunho não confirmada; guarde a pergunta.');}
     }catch(e){problem.push((file?.name||'Imagem')+': '+e.message+(path?' ('+path+')':''));}
   }
 }catch(e){problem.push(e.message);}
 finally{
   physicsLatexImageBusy=false;inlineImageUploads--;source.readOnly=previous.readOnly;if(toolbar)toolbar.inert=previous.toolbar;if(palette)palette.inert=previous.palette;if(button)button.disabled=false;physicsHistoryButtons(m);physicsBlocksButtons(m);
   const summary=count?`${count} imagem(ns) inserida(s). Guarde a pergunta para concluir.`:'Nenhuma imagem inserida.';
   physicsLatexImageStatus(summary+(moved?' Uma imagem foi colocada antes de uma expressão incompleta.':'')+(problem.length?' '+problem.join(' '):''),!!problem.length);
   if(count&&physicsLatexImageContextValid(context)&&!document.getElementById('physicsLiveWorkspace')?.classList.contains('physics-live-preview-only')){source.focus({preventScroll:true});source.setSelectionRange(context.caret,context.caret);}
 }
}
function physicsLatexPasteImages(event){
 const data=event.clipboardData,files=[...(data?.files||[])].filter(file=>String(file.type||'').startsWith('image/'));
 if(!files.length)for(const item of data?.items||[]){if(item.kind==='file'&&String(item.type||'').startsWith('image/')){const file=item.getAsFile();if(file)files.push(file);}}
 if(!files.length)return;
 event.preventDefault();insertPhysicsLatexImageFiles(files);
}
// Every logical block can be deleted without editing its LaTeX by hand.
// A single click uses the same range calculation as cut, including the
// adjacent delimiter, so neighboring formulas never get joined together.
function physicsLiveSyncBlockRemove(m,row){
 if(!row.remove){
   const remove=document.createElement('button');remove.type='button';remove.className='physics-live-remove-block';remove.textContent='×';
   remove.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();removePhysicsLatexBlock(m,row);});row.el.appendChild(remove);row.remove=remove;
 }
 const isImage=/^\s*\{\{img:[^}\r\n]+\}\}\s*$/.test(row.raw);
 const title=isImage?'Eliminar imagem do LaTeX':'Eliminar este bloco (Ctrl+Z para desfazer)';
 if(row.remove.title!==title){row.remove.title=title;row.remove.setAttribute('aria-label',title);}
}
function physicsDeleteBlockRange(m,first,last){
 if(!m||physicsLatexImageBusy||questionSaveInFlight||inlineImageUploads||m.source.value!==m.sourceValue||m.forceBlocks||first<0||last<first||last>=m.rows.length)return false;
 const count=last-first+1,containsImage=m.rows.slice(first,last+1).some(row=>/\{\{img:[^}\r\n]+\}\}/.test(row.raw));
 if(count>1||containsImage){
   const message=count>1?'Eliminar '+count+' blocos selecionados?':'Eliminar esta imagem do LaTeX?';
   if(!confirm(message+(containsImage?' Os ficheiros das imagens permanecem na pasta de imagens.':'')+' Pode desfazer com Ctrl+Z.'))return false;
 }
 const range=physicsBlocksCutRange(m.rows,first,last);
 if(range.start===range.end)return false;
 physicsHistoryPrepare(m);
 if(m.edit)physicsLiveCloseBlock(m,false);
 physicsBlocksClear(m,false);
 // Do not write to the clipboard: delete is distinct from cut.
 m.source.setRangeText('',range.start,range.end,'end');updatePhysicsFormulaEditorPreview(true);
 const message=(count===1?'Bloco eliminado.':count+' blocos eliminados.')+' Ctrl + Z para desfazer.';
 if(m.blockMode)physicsBlocksStatus(message);else physicsLatexImageStatus(message);
 if(containsImage&&IS_ADMIN)saveQuestionEditorDraft('rascunho',true).catch(e=>physicsLatexImageStatus(e.message,true));
 m.host.focus({preventScroll:true});
 return true;
}
function removePhysicsLatexBlock(m,row){
 if(!m)return;
 if(m.source.value!==m.sourceValue||m.forceBlocks){updatePhysicsFormulaEditorPreview(true);physicsLatexImageStatus('A atualizar os blocos. Tente novamente.');return;}
 const index=m.rows.indexOf(row);if(index>=0)physicsDeleteBlockRange(m,index,index);
}
function physicsBlocksDeleteSelected(m){
 const range=physicsBlocksRange(m);if(range)physicsDeleteBlockRange(m,range.first,range.last);
}
function installPhysicsLatexImages(){
 const m=physicsLiveGetModel(),button=document.getElementById('physicsInsertImageBtn'),picker=document.getElementById('physicsLatexImageFile');if(!m||!button||!picker)return;
 button.addEventListener('pointerdown',()=>{physicsLatexImagePickerContext=physicsLatexImageContext();});
 button.addEventListener('click',()=>{
   if(physicsLatexImageBusy||questionSaveInFlight)return;
   physicsLatexImagePickerContext=physicsLatexImageContext();picker.value='';picker.click();
 });
 picker.addEventListener('change',()=>{const files=[...picker.files],context=physicsLatexImagePickerContext||physicsLatexImageContext();picker.value='';physicsLatexImagePickerContext=null;insertPhysicsLatexImageFiles(files,context);});
 document.getElementById('physicsLiveWorkspace')?.addEventListener('paste',event=>{
   if(event.target===m.source||event.target.matches?.('.physics-live-inline-input'))physicsLatexPasteImages(event);
 });
}

// A single history for the canonical LaTeX source and its contextual editor.
// Keep a bounded memory budget; do not retain copies of another question.
function physicsHistorySnapshot(m){
 const active=m.edit?.input,source=m.source;
 const start=active?m.edit.start+active.selectionStart:source.selectionStart??0;
 const end=active?m.edit.start+active.selectionEnd:source.selectionEnd??start;
 return {value:source.value,start,end,direction:active?.selectionDirection||source.selectionDirection||'none',sourceScroll:source.scrollTop,previewScroll:m.host.scrollTop};
}
function physicsHistoryGet(m){
 if(!m.history)m.history={undo:[],redo:[],current:physicsHistorySnapshot(m),before:null,group:null,replaying:false};
 return m.history;
}
function physicsHistoryButtons(m){
 const h=physicsHistoryGet(m),undo=document.getElementById('physicsUndoBtn'),redo=document.getElementById('physicsRedoBtn');
 if(undo)undo.disabled=!h.undo.length||physicsLatexImageBusy;
 if(redo)redo.disabled=!h.redo.length||physicsLatexImageBusy;
}
function physicsHistoryReset(m=physicsLiveGetModel()){
 if(!m)return;
 m.history={undo:[],redo:[],current:physicsHistorySnapshot(m),before:null,group:null,replaying:false};
 m.clipboardRequest=(m.clipboardRequest||0)+1;m.historyScroll=null;
 physicsBlocksSetMode(m,false);physicsHistoryButtons(m);
}
function physicsHistoryPrepare(m=physicsLiveGetModel()){
 if(!m)return;const h=physicsHistoryGet(m);if(!h.replaying)h.before=physicsHistorySnapshot(m);
}
function physicsHistoryTrim(stack){
 // A question can be very long. Cap the stack at 100 snapshots / ~20 MB
 // of UTF-16 text, while keeping at least one previous version.
 let chars=0,keep=0;for(let i=stack.length-1;i>=0;i--){chars+=stack[i].value.length;keep++;if(keep>=100||chars>10000000)break;}
 if(keep<stack.length)stack.splice(0,stack.length-keep);
}
function physicsHistoryRecord(m,event){
 const h=physicsHistoryGet(m);if(h.replaying)return;
 const now=physicsHistorySnapshot(m);
 if(now.value===h.current.value){h.current=now;if(event)h.before=null;return;}
 const previous=h.before?.value===h.current.value?h.before:h.current;
 h.before=null;
 const inputType=event?.inputType||'',time=Date.now();
 const typing=['insertText','deleteContentBackward','deleteContentForward'].includes(inputType)&&previous.start===previous.end;
 const group=typing&&h.group?.type===inputType&&time-h.group.time<750&&previous.start===h.group.end;
 if(!group){h.undo.push(previous);physicsHistoryTrim(h.undo);}
 h.group=typing?{type:inputType,time,end:now.end}:null;
 h.redo=[];h.current=now;physicsHistoryButtons(m);
}
function physicsHistoryStep(redo=false,m=physicsLiveGetModel()){
 if(!m||physicsLatexImageBusy||questionSaveInFlight)return;
 const h=physicsHistoryGet(m);physicsHistoryRecord(m);
 const from=redo?h.redo:h.undo,to=redo?h.undo:h.redo;if(!from.length)return;
 const target=from.pop(),current=physicsHistorySnapshot(m);to.push(current);physicsHistoryTrim(to);
 h.group=null;h.before=null;h.replaying=true;
 const active=document.activeElement,edit=m.edit;
 // Continue editing the same contextual block whenever the restored change
 // only affects that range. Otherwise close it and restore the whole source.
 const prefix=edit?current.value.slice(0,edit.start):'',suffix=edit?current.value.slice(edit.end):'';
 const keep=!!edit&&target.value.length>=prefix.length+suffix.length&&target.value.startsWith(prefix)&&target.value.endsWith(suffix);
 if(edit&&!keep)physicsLiveCloseBlock(m,false);
 physicsBlocksClear(m,false);
 m.source.value=target.value;
 m.source.setSelectionRange(target.start,target.end,target.direction);
 if(keep){const end=target.value.length-suffix.length;edit.input.value=target.value.slice(edit.start,end);edit.end=end;edit.fullSource=target.value;edit.input.setSelectionRange(Math.max(0,Math.min(edit.input.value.length,target.start-edit.start)),Math.max(0,Math.min(edit.input.value.length,target.end-edit.start)),target.direction);}
 h.current=physicsHistorySnapshot(m);h.replaying=false;
 m.historyScroll={source:target.sourceScroll,preview:target.previewScroll};m.follow=false;
 updatePhysicsFormulaEditorPreview(true);
 if(!keep&&active?.classList?.contains('physics-live-inline-input'))m.host.focus({preventScroll:true});
 physicsHistoryButtons(m);physicsBlocksStatus(redo?'Alteração refeita.':'Alteração desfeita.');
}
function physicsHistoryBeforeInput(m,event){
 if(event.inputType==='historyUndo'||event.inputType==='historyRedo'){
   if(event.cancelable){event.preventDefault();physicsHistoryStep(event.inputType==='historyRedo',m);}return;
 }
 physicsHistoryPrepare(m);
}

// Consecutive block selection uses the original source offsets (never HTML or
// MathJax's rendered SVG), preserving exact formulas, fields and image paths.
let physicsBlockClipboard=null;
function physicsBlocksStatus(message){const el=document.getElementById('physicsBlockStatus');if(el)el.textContent=message;}
function physicsBlocksRange(m){
 const sel=m.blockSelection;
 if(!sel||m.source.value!==m.sourceValue||m.edit||m.forceBlocks)return null;
 const first=Math.min(sel.anchor,sel.focus),last=Math.max(sel.anchor,sel.focus);
 if(first<0||last>=m.rows.length)return null;
 return {first,last,start:m.rows[first].start,end:m.rows[last].end,count:last-first+1};
}
function physicsBlocksButtons(m){
 const mode=!!m.blockMode,range=physicsBlocksRange(m),busy=physicsLatexImageBusy||questionSaveInFlight;
 const toggle=document.getElementById('physicsSelectBlocksBtn'),actions=document.getElementById('physicsBlockActions');
 if(toggle){toggle.setAttribute('aria-pressed',String(mode));toggle.textContent=mode?'✓ Selecionar blocos':'Selecionar blocos';}
 if(actions)actions.hidden=!mode;
 for(const id of ['physicsCopyBlocksBtn','physicsCutBlocksBtn','physicsDeleteBlocksBtn','physicsClearBlocksBtn']){const el=document.getElementById(id);if(el)el.disabled=!range||busy;}
 for(const id of ['physicsPasteBeforeBtn','physicsPasteAfterBtn']){const el=document.getElementById(id);if(el)el.disabled=busy||(!range&&!!m.source.value.trim());}
}
function physicsBlocksPaint(m){
 const range=physicsBlocksRange(m),previous=m.selectedBlockRows||new Set(),next=new Set();
 if(range)for(let i=range.first;i<=range.last;i++)next.add(m.rows[i]);
 for(const row of previous)if(!next.has(row))row.el.classList.remove('physics-live-row-selected');
 for(const row of next)if(!previous.has(row))row.el.classList.add('physics-live-row-selected');
 m.selectedBlockRows=next;physicsBlocksButtons(m);
}
function physicsBlocksClear(m,message=true){
 m.blockSelection=null;physicsBlocksPaint(m);
 if(message)physicsBlocksStatus(m.blockMode?'Clique no primeiro bloco e depois no último.':'');
}
function physicsBlocksSetMode(m,enabled){
 if(!m)return;
 if(enabled&&physicsLatexImageBusy)return;
 if(enabled&&m.edit){physicsLiveCloseBlock(m,false);updatePhysicsFormulaEditorPreview(true);}
 m.blockMode=!!enabled;m.host.classList.toggle('physics-live-selecting',m.blockMode);
 physicsBlocksClear(m);if(enabled)m.host.focus({preventScroll:true});
}
function physicsBlocksToggle(){const m=physicsLiveGetModel();if(m)physicsBlocksSetMode(m,!m.blockMode);}
function physicsBlocksSelect(m,row){
 if(!m.blockMode||physicsLatexImageBusy||questionSaveInFlight)return;
 if(m.source.value!==m.sourceValue||m.forceBlocks){updatePhysicsFormulaEditorPreview(true);physicsBlocksStatus('A atualizar os blocos. Tente novamente.');return;}
 const i=m.rows.indexOf(row);if(i<0)return;
 if(!m.blockSelection)m.blockSelection={anchor:i,focus:i};else m.blockSelection.focus=i;
 const range=physicsBlocksRange(m);if(!range)return;
 m.source.setSelectionRange(range.start,range.end);physicsBlocksPaint(m);
 m.host.focus({preventScroll:true});physicsBlocksStatus(range.count===1?'1 bloco selecionado. Clique no último para alargar a seleção.':range.count+' blocos selecionados.');
}
function physicsBlocksSelectAll(m){
 if(!m.rows.length||m.source.value!==m.sourceValue)return;
 m.blockSelection={anchor:0,focus:m.rows.length-1};const range=physicsBlocksRange(m);
 if(range)m.source.setSelectionRange(range.start,range.end);physicsBlocksPaint(m);physicsBlocksStatus(m.rows.length+' blocos selecionados.');
}
function physicsBlocksCutRange(rows,first,last){
 const a=rows[first],b=rows[last];
 return {start:last+1<rows.length?a.start:first>0?rows[first-1].end:a.start,end:last+1<rows.length?rows[last+1].start:b.end};
}
function physicsBlocksCopy(m,cut=false,clipboardData=null){
 const range=physicsBlocksRange(m);if(!range||physicsLatexImageBusy||questionSaveInFlight)return;
 const text=m.source.value.slice(range.start,range.end);
 // The internal clipboard is set synchronously BEFORE removing any content.
 // It also works when the browser denies access to its system clipboard.
 const clip={text,count:range.count,system:false};physicsBlockClipboard=clip;
 try{if(clipboardData){clipboardData.setData('text/plain',text);clip.system=true;}else if(navigator.clipboard?.writeText){navigator.clipboard.writeText(text).then(()=>{clip.system=true;},()=>{});}}catch{}
 if(cut){
   const remove=physicsBlocksCutRange(m.rows,range.first,range.last);
   physicsHistoryPrepare(m);physicsBlocksClear(m,false);
   m.source.setRangeText('',remove.start,remove.end,'end');updatePhysicsFormulaEditorPreview(true);
 }else physicsBlocksClear(m,false);
 physicsBlocksStatus(range.count+' bloco(s) '+(cut?'cortado(s)':'copiado(s)')+'. Selecione o destino e escolha Colar antes ou Colar depois.');
 m.host.focus({preventScroll:true});
}
function physicsBlocksPastePlan(source,range,text,after=true){
 if(!range)return source.trim()?null:{at:source.length,inserted:(source.length?'\n':'')+text};
 // The block boundary is explicit, rather than inserting into the next
 // equation or splitting an image token. Internal delimiters are untouched.
 return after?{at:range.end,inserted:'\n'+text}:{at:range.start,inserted:text+'\n'};
}
function physicsBlocksPaste(m,text,after=true){
 if(typeof text!=='string'||physicsLatexImageBusy||questionSaveInFlight||!m.blockMode)return;
 const range=physicsBlocksRange(m);
 if(m.source.value!==m.sourceValue||m.forceBlocks){updatePhysicsFormulaEditorPreview(true);physicsBlocksStatus('A atualizar os blocos. Tente novamente.');return;}
 const plan=physicsBlocksPastePlan(m.source.value,range,text.replace(/\r\n?/g,'\n'),after);
 if(!plan){physicsBlocksStatus('Selecione o bloco de destino.');return;}
 physicsHistoryPrepare(m);physicsBlocksClear(m,false);
 m.source.setRangeText(plan.inserted,plan.at,plan.at,'end');
 updatePhysicsFormulaEditorPreview(true);physicsBlocksStatus('Blocos colados. Ctrl + Z para desfazer.');m.host.focus({preventScroll:true});
}
async function physicsBlocksPasteClipboard(m,after=true,preferSystem=false){
 if(!m?.blockMode||physicsLatexImageBusy||questionSaveInFlight)return;
 if(!physicsBlocksRange(m)&&m.source.value.trim()){physicsBlocksStatus('Selecione o bloco de destino.');return;}
 const original=m.source.value,selection=m.blockSelection?{...m.blockSelection}:null,token=(m.clipboardRequest||0)+1;m.clipboardRequest=token;
 let text=physicsBlockClipboard?.text;
 if((preferSystem&&physicsBlockClipboard?.system)||text===undefined){try{if(navigator.clipboard?.readText){const system=await navigator.clipboard.readText();if(system!=='')text=system;}}catch{}}
 if(token!==m.clipboardRequest||m.source.value!==original||JSON.stringify(m.blockSelection)!==JSON.stringify(selection)||!m.blockMode)return;
 if(text===undefined){physicsBlocksStatus('Nenhum bloco copiado. Copie os blocos primeiro.');return;}
 physicsBlocksPaste(m,text,after);
}
function installPhysicsBlockEditing(){
 const m=physicsLiveGetModel(),workspace=document.getElementById('physicsLiveWorkspace');if(!m||!workspace||m.blockEditingInstalled)return;
 m.blockEditingInstalled=true;physicsHistoryReset(m);
 m.source.addEventListener('beforeinput',e=>physicsHistoryBeforeInput(m,e));
 // The native source and inline textareas keep their usual selection and
 // clipboard behavior; only undo/redo are shared with the preview.
 workspace.addEventListener('keydown',e=>{
   const raw=e.target===m.source||e.target.matches?.('.physics-live-inline-input');
   if(e.key==='Delete'&&!raw&&m.blockMode&&!document.getElementById('questionImageViewer')?.open){e.preventDefault();e.stopPropagation();physicsBlocksDeleteSelected(m);return;}
   if(!(e.ctrlKey||e.metaKey)||e.altKey||document.getElementById('questionImageViewer')?.open)return;
   const key=e.key.toLowerCase();
   if(key==='z'||key==='y'){e.preventDefault();e.stopPropagation();physicsHistoryStep(key==='y'||e.shiftKey,m);return;}
   if(raw||!m.blockMode)return;
   if(key==='a'){e.preventDefault();physicsBlocksSelectAll(m);}
   else if(key==='c'||key==='x'){e.preventDefault();physicsBlocksCopy(m,key==='x');}
   else if(key==='v'){e.preventDefault();physicsBlocksPasteClipboard(m,true,true);}
 },true);
 workspace.addEventListener('copy',e=>{if(m.blockMode&&e.target!==m.source&&!e.target.matches?.('.physics-live-inline-input')&&physicsBlocksRange(m)){e.preventDefault();physicsBlocksCopy(m,false,e.clipboardData);}});
 workspace.addEventListener('cut',e=>{if(m.blockMode&&e.target!==m.source&&!e.target.matches?.('.physics-live-inline-input')&&physicsBlocksRange(m)){e.preventDefault();physicsBlocksCopy(m,true,e.clipboardData);}});
 workspace.addEventListener('paste',e=>{if(m.blockMode&&e.target!==m.source&&!e.target.matches?.('.physics-live-inline-input')){const text=e.clipboardData?.getData('text/plain');if(text||physicsBlockClipboard){e.preventDefault();physicsBlocksPaste(m,text||physicsBlockClipboard.text,true);}}});
 const on=(id,fn)=>document.getElementById(id)?.addEventListener('click',fn);
 on('physicsUndoBtn',()=>physicsHistoryStep(false,m));on('physicsRedoBtn',()=>physicsHistoryStep(true,m));
 on('physicsSelectBlocksBtn',physicsBlocksToggle);on('physicsClearBlocksBtn',()=>{physicsBlocksClear(m);m.host.focus({preventScroll:true});});
 on('physicsCopyBlocksBtn',()=>physicsBlocksCopy(m,false));on('physicsCutBlocksBtn',()=>physicsBlocksCopy(m,true));on('physicsDeleteBlocksBtn',()=>physicsBlocksDeleteSelected(m));
 on('physicsPasteBeforeBtn',()=>physicsBlocksPasteClipboard(m,false));on('physicsPasteAfterBtn',()=>physicsBlocksPasteClipboard(m,true));
}

function physicsUnitEditorValues(){
 const main=document.getElementById('physicsUnit')?.value?.trim()||'';
 const alts=(document.getElementById('physicsUnitAlternatives')?.value||'').split('|').map(x=>x.trim()).filter(Boolean);
 return [...new Set([main,...alts].filter(Boolean))];
}


function physicsQuestions(){
 return questions.filter(q=>(q.grupo||'')==='fisica');
}

// Chapter catalogue: an explicitly reserved metadata record in the existing
// JSON array. It is never included in the live question bank or training.
const PHYSICS_CHAPTER_META_ID='__physics_chapters_catalogue_v1__';
const PHYSICS_DEFAULT_CHAPTER='Folha 5- Transferência de calor';
let physicsChapterCatalogue=[PHYSICS_DEFAULT_CHAPTER];
let physicsChapterSelection=new Set();
let physicsChapterSaving=false;
let physicsVisibleChapterIds=[];
function physicsChapterOf(q){return String(q?.capitulo||'').trim();}
function physicsChapterNames(bank=questions,catalogue=physicsChapterCatalogue){
 const names=new Set(catalogue.map(x=>String(x).trim()).filter(Boolean));
 bank.filter(q=>q.grupo==='fisica').forEach(q=>{const name=physicsChapterOf(q);if(name)names.add(name);});
 return [...names].sort((a,b)=>a.localeCompare(b,'pt',{numeric:true,sensitivity:'base'}));
}
function unpackPhysicsChapterCatalogue(raw){
 const meta=raw.filter(q=>q?.id===PHYSICS_CHAPTER_META_ID&&q.grupo==='__metadata__');
 const bank=raw.filter(q=>!(q?.id===PHYSICS_CHAPTER_META_ID&&q.grupo==='__metadata__'));
 physicsChapterCatalogue=physicsChapterNames(bank,[PHYSICS_DEFAULT_CHAPTER,...meta.flatMap(m=>Array.isArray(m.capitulos)?m.capitulos.filter(c=>typeof c==='string'):[])]);
 return bank;
}
function packPhysicsChapterCatalogue(bank,catalogue){
 return [...bank,{id:PHYSICS_CHAPTER_META_ID,grupo:'__metadata__',tipo:'metadata',capitulos:physicsChapterNames(bank,catalogue)}];
}
function physicsChapterFilterValue(q){return physicsChapterOf(q)?'chapter:'+physicsChapterOf(q):'none';}
function physicsMatchesChapter(q,value){return !value||physicsChapterFilterValue(q)===value;}
function syncPhysicsChapterSelect(id,first,filter=false){
 const el=document.getElementById(id);if(!el)return;
 const old=el.value;
 const html=`<option value="">${esc(first)}</option>`+(filter?'<option value="none">Sem capítulo</option>':'')+physicsChapterNames().map(c=>`<option value="${esc(filter?'chapter:'+c:c)}">${esc(c)}</option>`).join('');
 if(el._chapterOptions!==html){el.innerHTML=html;el._chapterOptions=html;el.value=old;}
}
function syncPhysicsChapterControls(){
 syncPhysicsChapterSelect('physicsChapterFilter','Todos os capítulos',true);
 syncPhysicsChapterSelect('physicsBulkChapter','Escolher capítulo');
 syncPhysicsChapterSelect('physicsEditorChapter','Selecionar capítulo');
}
function syncPhysicsEditorChapter(){
 const el=document.getElementById('physicsEditorChapter');if(!el)return;
 const isPhysics=document.getElementById('questionArea')?.value==='fisica';
 document.getElementById('physicsEditorChapterBlock')?.classList.toggle('hidden',!isPhysics);
 syncPhysicsChapterControls();
 const previous=questions.find(q=>String(q.id)===document.getElementById('editId')?.value);
 const required=isPhysics&&(!previous||previous.grupo!=='fisica'||!!physicsChapterOf(previous));
 el.required=required;
 const label=document.getElementById('physicsEditorChapterLabel');if(label)label.textContent=required?'Capítulo (obrigatório)':'Capítulo';
 const note=document.getElementById('physicsEditorChapterNote');if(note)note.textContent=required?'Escolha um capítulo antes de guardar.':'Pergunta antiga sem capítulo: pode guardá-la assim ou classificá-la agora.';
}
function physicsChapterStatus(message,error=false){
 const el=document.getElementById('physicsChapterStatus');if(el){el.textContent=message;el.style.color=error?'#b91c1c':'';}
}
function physicsChapterBusy(){return questionWriteBusy()||!!document.querySelector('[data-category-saving="1"]');}
async function createPhysicsChapter(fromEditor=false){
 if(!IS_ADMIN||physicsChapterBusy())return;
 const input=document.getElementById('physicsNewChapter');
 const name=String(fromEditor?(prompt('Nome do novo capítulo:')||''):(input?.value||'')).trim().replace(/\s+/g,' ');
 if(!name)return;
 if(name.length>150){const msg='O nome do capítulo não pode exceder 150 caracteres.';if(fromEditor)saveMsg(msg,false);else physicsChapterStatus(msg,true);return;}
 const existing=physicsChapterNames().find(c=>norm(c)===norm(name));
 if(existing){syncPhysicsChapterControls();document.getElementById(fromEditor?'physicsEditorChapter':'physicsBulkChapter').value=existing;if(!fromEditor){input.value='';physicsChapterStatus('Capítulo já existente; selecionado.');}return;}
 physicsChapterSaving=true;syncPhysicsChapterSelectionUI();
 try{
   const next=[...physicsChapterCatalogue,name];
   await persistQuestions(questions,next);
   physicsChapterCatalogue=next;syncPhysicsChapterControls();
   document.getElementById(fromEditor?'physicsEditorChapter':'physicsBulkChapter').value=name;
   if(!fromEditor){input.value='';physicsChapterStatus('Capítulo criado: '+name);}
   else saveMsg('Capítulo criado: '+name,true);
 }catch(e){if(fromEditor)saveMsg(e.message,false);else physicsChapterStatus(e.message,true);}
 finally{physicsChapterSaving=false;syncPhysicsChapterSelectionUI();}
}
function physicsChapterCardHTML(q){
 return `<div class="physics-chapter-card-row">${IS_ADMIN?`<label class="physics-chapter-check"><input type="checkbox" data-physics-chapter-check onchange="togglePhysicsChapterQuestion(this)" aria-label="Selecionar pergunta para associação a capítulo"> Selecionar</label>`:''}<span class="tag physics-chapter-tag" data-physics-chapter-tag>${esc(physicsChapterOf(q)||'Sem capítulo')}</span></div>`;
}
function syncPhysicsChapterSelectionUI(){
 const valid=new Set(physicsQuestions().map(q=>String(q.id)));
 for(const id of physicsChapterSelection)if(!valid.has(id))physicsChapterSelection.delete(id);
 const visible=new Set(physicsVisibleChapterIds);
 const selected=physicsChapterSelection.size;
 const visibleSelected=[...physicsChapterSelection].filter(id=>visible.has(id)).length;
 const count=document.getElementById('physicsChapterSelectedCount');if(count)count.textContent=`${selected} selecionada${selected===1?'':'s'}${selected>visibleSelected?` (${selected-visibleSelected} fora do filtro)`:''}`;
 document.querySelectorAll('#physicsBankList [data-physics-chapter-check]').forEach(el=>{el.checked=physicsChapterSelection.has(el.closest('[data-question-id]').dataset.questionId);el.disabled=physicsChapterSaving;});
 const all=document.getElementById('physicsSelectAllChapters');if(all){all.textContent=`Selecionar todas (${valid.size})`;all.disabled=physicsChapterSaving||!valid.size;}
 const results=document.getElementById('physicsSelectVisibleChapters');if(results){results.textContent=`Selecionar resultados (${visible.size})`;results.disabled=physicsChapterSaving||!visible.size;}
 const clear=document.getElementById('physicsClearChapterSelection');if(clear)clear.disabled=physicsChapterSaving||!selected;
 const apply=document.getElementById('physicsApplyChapter');if(apply)apply.disabled=physicsChapterSaving||!selected||!document.getElementById('physicsBulkChapter')?.value;
 ['physicsCreateChapter','physicsNewChapter','physicsBulkChapter','physicsEditorCreateChapter'].forEach(id=>{const el=document.getElementById(id);if(el)el.disabled=physicsChapterSaving;});
}
function togglePhysicsChapterQuestion(el){
 if(!IS_ADMIN||physicsChapterSaving)return;
 const id=el.closest('[data-question-id]')?.dataset.questionId;if(!id)return;
 if(el.checked)physicsChapterSelection.add(id);else physicsChapterSelection.delete(id);
 syncPhysicsChapterSelectionUI();
}
function selectPhysicsChapterQuestions(mode){
 if(!IS_ADMIN||physicsChapterSaving)return;
 if(mode==='clear')physicsChapterSelection.clear();
 else (mode==='all'?physicsQuestions().map(q=>String(q.id)):physicsVisibleChapterIds).forEach(id=>physicsChapterSelection.add(id));
 syncPhysicsChapterSelectionUI();
}
async function applyPhysicsChapterSelection(){
 if(!IS_ADMIN||physicsChapterBusy())return;
 const chapter=document.getElementById('physicsBulkChapter')?.value||'';
 if(!physicsChapterNames().includes(chapter))return;
 const selected=physicsQuestions().filter(q=>physicsChapterSelection.has(String(q.id)));
 if(!selected.length)return;
 const changed=selected.filter(q=>physicsChapterOf(q)!==chapter);
 if(!changed.length){physicsChapterStatus('As perguntas selecionadas já pertencem a este capítulo.');return;}
 if(changed.length>1&&!confirm(`Associar ${changed.length} perguntas ao capítulo «${chapter}»? As associações anteriores dessas perguntas serão substituídas.`))return;
 physicsChapterSaving=true;syncPhysicsChapterSelectionUI();
 const ids=new Set(changed.map(q=>String(q.id)));
 const next=questions.map(q=>q.grupo==='fisica'&&ids.has(String(q.id))?{...q,capitulo:chapter}:q);
 try{
   await persistQuestions(next);
   // Only the chapter changed. Retain the already rendered cards and MathJax nodes.
   const oldById=new Map(changed.map(q=>[String(q.id),q]));
   const newById=new Map(next.filter(q=>ids.has(String(q.id))).map(q=>[String(q.id),q]));
   document.querySelectorAll('#physicsBankList [data-question-id]').forEach(card=>{
     const id=card.dataset.questionId,old=oldById.get(id),updated=newById.get(id);
     if(old&&updated&&card._bankSignature===JSON.stringify(old)){
       const badge=card.querySelector('[data-physics-chapter-tag]');
       if(badge){badge.textContent=chapter;card._bankSignature=JSON.stringify(updated);}
     }
   });
   questions=next;physicsChapterSelection.clear();renderPhysicsBank();
   physicsChapterStatus(`${changed.length} pergunta${changed.length===1?' associada':'s associadas'} a «${chapter}».`);
 }catch(e){physicsChapterStatus(e.message||'Não foi possível guardar a associação.',true);}
 finally{physicsChapterSaving=false;syncPhysicsChapterSelectionUI();}
}

function physicsCategoryOf(q){return String(q.categoria||'').trim()||'Sem categoria';}
function physicsTrainingPool(categories=physicsSelectedCategories){
 const chosen=new Set(categories);
 return physicsQuestions().filter(q=>!chosen.size||chosen.has(physicsCategoryOf(q)));
}
function physicsTrainingProgressKey(){
 return physicsSelectedCategories.length?PHYSICS_CATEGORY_PROGRESS_PREFIX+JSON.stringify([...physicsSelectedCategories].sort()):PHYSICS_PROGRESS_KEY;
}
function loadPhysicsCategorySelection(){
 if(!physicsCategorySelectionLoaded){
   try{const data=JSON.parse(localStorage.getItem(PHYSICS_CATEGORY_SELECTION_KEY)||'[]');physicsSelectedCategories=Array.isArray(data)?data.filter(c=>typeof c==='string'):[];}catch{physicsSelectedCategories=[];}
   physicsCategorySelectionLoaded=true;
 }
 const available=new Set(physicsCategoryNames());
 physicsSelectedCategories=[...new Set(physicsSelectedCategories)].filter(c=>available.has(c)).sort();
}
function savePhysicsCategorySelection(){try{localStorage.setItem(PHYSICS_CATEGORY_SELECTION_KEY,JSON.stringify(physicsSelectedCategories));}catch{}}
function loadPhysicsProgress(){
 loadPhysicsCategorySelection();
 const pool=physicsTrainingPool();
 try{
   const data=JSON.parse(localStorage.getItem(physicsTrainingProgressKey())||'{}')||{};
   const valid=new Set(pool.map(q=>String(q.id)));
   physicsMasteredIds=new Set((Array.isArray(data.masteredIds)?data.masteredIds:[]).map(String).filter(id=>valid.has(id)));
   physicsAnswered=Number(data.answered)||0;
 }catch{physicsMasteredIds=new Set();physicsAnswered=0;}
 physicsCorrect=physicsMasteredIds.size;
 physicsPendingIds=pool.filter(q=>!physicsMasteredIds.has(String(q.id))).map(q=>q.id);
 currentPhysicsId=null;previousPhysicsId=null;currentPhysicsChoiceOrder=[];currentPhysicsFormulaState=null;
 const host=document.getElementById('physicsQuiz');if(host)host.innerHTML='';
}
function savePhysicsProgress(){
 try{localStorage.setItem(physicsTrainingProgressKey(),JSON.stringify({masteredIds:[...physicsMasteredIds],answered:physicsAnswered}));}catch{}
}
function physicsCategoryDraft(){return [...document.querySelectorAll('#physicsTrainingCategories input:checked')].map(el=>el.value);}
function updatePhysicsCategoryDraft(){
 const draft=physicsCategoryDraft();const status=document.getElementById('physicsCategoryDraftCount');
 if(status)status.textContent=draft.length?`${physicsTrainingPool(draft).length} perguntas selecionadas`:'Selecione uma ou várias categorias.';
 const apply=document.getElementById('physicsApplyCategories');if(apply)apply.disabled=!draft.length;
}
function renderPhysicsTrainingCategories(){
 const host=document.getElementById('physicsTrainingCategories');if(!host)return;
 const names=physicsCategoryNames(),counts=new Map();for(const q of physicsQuestions()){const c=physicsCategoryOf(q);counts.set(c,(counts.get(c)||0)+1);}
 host.innerHTML=names.map(c=>`<label class="physics-category-option"><input type="checkbox" value="${esc(c)}" ${physicsSelectedCategories.includes(c)?'checked':''} onchange="updatePhysicsCategoryDraft()"><span>${esc(c)}</span><span class="small">${counts.get(c)}</span></label>`).join('')||'<span class="small">Ainda não existem categorias.</span>';
 updatePhysicsCategoryDraft();
 const label=document.getElementById('physicsActiveCategories');if(label)label.textContent=physicsSelectedCategories.length?'Treino por categorias: '+physicsSelectedCategories.join(' • '):'Treino geral — todas as categorias';
}
function applyPhysicsTrainingCategories(all=false){
 const next=(all?[]:physicsCategoryDraft()).sort();if(!all&&!next.length)return;
 if(JSON.stringify(next)===JSON.stringify(physicsSelectedCategories)){renderPhysicsTrainingCategories();ensurePhysicsTraining();return;}
 savePhysicsProgress();physicsSelectedCategories=next;savePhysicsCategorySelection();
 loadPhysicsProgress();renderPhysicsTrainingCategories();updatePhysicsStats();nextPhysicsQuestion(true);
}
function restartPhysicsTraining(){
 if(!confirm(physicsSelectedCategories.length?'Recomeçar apenas este treino por categorias? O progresso geral será mantido.':'Recomeçar o treino geral de Física? Os treinos por categorias serão mantidos.'))return;
 physicsMasteredIds=new Set();physicsAnswered=0;physicsCorrect=0;currentPhysicsId=null;previousPhysicsId=null;currentPhysicsChoiceOrder=[];currentPhysicsFormulaState=null;
 physicsPendingIds=physicsTrainingPool().map(q=>q.id);savePhysicsProgress();updatePhysicsStats();nextPhysicsQuestion(true);
}
function updatePhysicsStats(){
 const t=document.getElementById('physicsTotal'),c=document.getElementById('physicsCorrect'),a=document.getElementById('physicsAnswered');
 if(t)t.textContent=physicsTrainingPool().length;if(c)c.textContent=physicsCorrect;if(a)a.textContent=physicsAnswered;
}
function ensurePhysicsTraining(){renderPhysicsTrainingCategories();updatePhysicsStats();if(document.getElementById('physicsQuiz')?.children.length)return;nextPhysicsQuestion(true);}
function currentPhysicsQuestion(){return physicsQuestions().find(q=>String(q.id)===String(currentPhysicsId))||null;}
function randomPhysicsPendingId(){
 if(!physicsPendingIds.length)return null;let candidates=physicsPendingIds;
 if(candidates.length>1&&previousPhysicsId){const f=candidates.filter(id=>id!==previousPhysicsId);if(f.length)candidates=f;}
 const chosen=candidates[Math.floor(Math.random()*candidates.length)],idx=physicsPendingIds.indexOf(chosen);if(idx>=0)physicsPendingIds.splice(idx,1);return chosen;
}
function nextPhysicsQuestion(initial=false){
 const pool=physicsTrainingPool(),host=document.getElementById('physicsQuiz');updatePhysicsStats();if(!host)return;
 if(!pool.length){host.innerHTML='<div class="card small">Ainda não existem perguntas de Física.</div>';return;}
 if(!physicsPendingIds.length){host.innerHTML=`<div class="card"><span class="tag">Treino concluído</span><div class="q" style="margin-top:12px"><strong>🎉 Dominou todas as ${pool.length} perguntas ${physicsSelectedCategories.length?'deste conjunto de categorias':'de Física'}.</strong></div><div class="small" style="margin-top:8px">Foram necessárias ${physicsAnswered} tentativas.</div><div class="actions" style="margin-top:12px"><button class="primary" onclick="restartPhysicsTraining()">Repetir treino</button><button class="secondary" onclick="applyPhysicsTrainingCategories(true)">Treino geral</button></div></div>`;return;}
 currentPhysicsId=randomPhysicsPendingId();renderPhysicsQuiz();
}
function registerPhysicsAttempt(i,ok){
 const card=document.getElementById('phq'+i);if(!card||card.dataset.done==='1')return false;card.dataset.done='1';physicsAnswered++;const id=String(currentPhysicsId);
 if(ok){if(!physicsMasteredIds.has(id)){physicsMasteredIds.add(id);physicsCorrect++;}}else{physicsMasteredIds.delete(id);if(currentPhysicsId&&!physicsPendingIds.includes(currentPhysicsId))physicsPendingIds.push(currentPhysicsId);}
 previousPhysicsId=currentPhysicsId;savePhysicsProgress();updatePhysicsStats();const next=document.getElementById('phnext'+i);if(next){next.classList.remove('hidden');const b=next.querySelector('button');if(b)b.disabled=false;}return true;
}


const CROATIAN_SUGGESTIONS_KEY='codigoEstrada.croatianSuggestionsEnabled.v1';
let croatianSuggestionsEnabled=true;
let croatianActiveAnswerInput=null;

function loadCroatianSuggestionsPreference(){
 try{
   const saved=localStorage.getItem(CROATIAN_SUGGESTIONS_KEY);
   croatianSuggestionsEnabled=saved===null ? true : saved==='true';
 }catch{
   croatianSuggestionsEnabled=true;
 }
 updateCroatianSuggestionsButton();
}

function saveCroatianSuggestionsPreference(){
 try{
   localStorage.setItem(CROATIAN_SUGGESTIONS_KEY,String(croatianSuggestionsEnabled));
 }catch{}
}

function updateCroatianSuggestionsButton(){
 const btn=document.getElementById('croatianSuggestionsToggle');
 if(!btn)return;
 btn.textContent=`Sugestões: ${croatianSuggestionsEnabled?'ON':'OFF'}`;
 btn.classList.toggle('is-off',!croatianSuggestionsEnabled);
 btn.setAttribute('aria-pressed',croatianSuggestionsEnabled?'true':'false');
}

function toggleCroatianSuggestions(){
 croatianSuggestionsEnabled=!croatianSuggestionsEnabled;
 saveCroatianSuggestionsPreference();
 updateCroatianSuggestionsButton();

 if(!croatianSuggestionsEnabled){
   closeAnswerAutocomplete?.();
 }
}

function isCroatianAnswerInput(el){
 if(!el || el.disabled || el.readOnly)return false;
 if(!el.closest?.('#croatianQuiz'))return false;

 return el.matches?.(
   '.train-fill-input,'+
   '.multi-train-input,'+
   '[data-set-input],'+
   '[data-multi-input],'+
   '[id^="hrfixInput"]'
 );
}

function rememberCroatianAnswerInput(el){
 if(isCroatianAnswerInput(el)){
   croatianActiveAnswerInput=el;
 }
}

function currentCroatianAnswerInput(){
 if(isCroatianAnswerInput(document.activeElement)){
   return document.activeElement;
 }

 if(isCroatianAnswerInput(croatianActiveAnswerInput)){
   return croatianActiveAnswerInput;
 }

 return document.querySelector(
   '#croatianQuiz .train-fill-input:not([disabled]),'+
   '#croatianQuiz .multi-train-input:not([disabled]),'+
   '#croatianQuiz [data-set-input]:not([disabled]),'+
   '#croatianQuiz [data-multi-input]:not([disabled]),'+
   '#croatianQuiz [id^="hrfixInput"]:not([disabled])'
 );
}

function insertCroatianCharacter(char){
 const input=currentCroatianAnswerInput();
 if(!input)return;

 const value=String(input.value||'');
 const start=typeof input.selectionStart==='number' ? input.selectionStart : value.length;
 const end=typeof input.selectionEnd==='number' ? input.selectionEnd : start;

 input.value=value.slice(0,start)+char+value.slice(end);

 const caret=start+char.length;
 try{
   input.focus();
   input.setSelectionRange(caret,caret);
 }catch{}

 croatianActiveAnswerInput=input;
 input.dispatchEvent(new Event('input',{bubbles:true}));
}

function installCroatianKeyboardTracking(){
 if(document.documentElement.dataset.croatianKeyboardTracking==='1')return;
 document.documentElement.dataset.croatianKeyboardTracking='1';

 document.addEventListener('focusin',e=>{
   rememberCroatianAnswerInput(e.target);
 });

 document.addEventListener('click',e=>{
   const input=e.target.closest?.(
     '#croatianQuiz .train-fill-input,'+
     '#croatianQuiz .multi-train-input,'+
     '#croatianQuiz [data-set-input],'+
     '#croatianQuiz [data-multi-input],'+
     '#croatianQuiz [id^="hrfixInput"]'
   );
   if(input)rememberCroatianAnswerInput(input);
 });
}


function loadCroatianProgress(){
 try{
   const raw=localStorage.getItem(CROATIAN_PROGRESS_KEY);
   const data=raw?JSON.parse(raw):{};
   const valid=new Set(croatianQuestions().map(q=>String(q.id)));
   croatianMasteredIds=new Set((Array.isArray(data.masteredIds)?data.masteredIds:[]).map(String).filter(id=>valid.has(id)));
   croatianAnswered=Number(data.answered)||0;
 }catch{
   croatianMasteredIds=new Set();
   croatianAnswered=0;
 }
 croatianCorrect=croatianMasteredIds.size;
 croatianPendingIds=croatianQuestions().filter(q=>!croatianMasteredIds.has(String(q.id))).map(q=>q.id);
}

function saveCroatianProgress(){
 try{
   localStorage.setItem(CROATIAN_PROGRESS_KEY,JSON.stringify({
     masteredIds:[...croatianMasteredIds],
     answered:croatianAnswered
   }));
 }catch{}
}

function restartCroatianTraining(){
 croatianMasteredIds=new Set();
 croatianAnswered=0;
 croatianCorrect=0;
 currentCroatianId=null;
 previousCroatianId=null;
 currentCroatianChoiceOrder=[];
 croatianPendingIds=croatianQuestions().map(q=>q.id);
 saveCroatianProgress();
 updateCroatianStats();
 nextCroatianQuestion(true);
}

function updateCroatianStats(){
 const total=document.getElementById('croatianTotal');
 const c=document.getElementById('croatianCorrect');
 const a=document.getElementById('croatianAnswered');
 if(total)total.textContent=croatianQuestions().length;
 if(c)c.textContent=croatianCorrect;
 if(a)a.textContent=croatianAnswered;
}

function ensureCroatianTraining(){
 updateCroatianStats();
 if(document.getElementById('croatianQuiz')?.children.length)return;
 nextCroatianQuestion(true);
}

function currentCroatianQuestion(){
 return croatianQuestions().find(q=>String(q.id)===String(currentCroatianId))||null;
}

function randomCroatianPendingId(){
 if(!croatianPendingIds.length)return null;
 let candidates=croatianPendingIds;
 if(candidates.length>1&&previousCroatianId){
   const filtered=candidates.filter(id=>id!==previousCroatianId);
   if(filtered.length)candidates=filtered;
 }
 const chosen=candidates[Math.floor(Math.random()*candidates.length)];
 const idx=croatianPendingIds.indexOf(chosen);
 if(idx>=0)croatianPendingIds.splice(idx,1);
 return chosen;
}

function nextCroatianQuestion(initial=false){
 const pool=croatianQuestions();
 const host=document.getElementById('croatianQuiz');
 updateCroatianStats();
 if(!host)return;
 if(!pool.length){host.innerHTML='<div class="card small">Ainda não existem perguntas de croata.</div>';return;}
 if(!croatianPendingIds.length){
   host.innerHTML=`<div class="card"><span class="tag">Treino concluído</span><div class="q" style="margin-top:12px"><strong>🎉 Dominou todas as ${pool.length} perguntas de croata.</strong></div><div class="actions" style="margin-top:12px"><button class="primary" onclick="restartCroatianTraining()">Repetir treino</button></div></div>`;
   return;
 }
 currentCroatianId=randomCroatianPendingId();
 renderCroatianQuiz();
}

function registerCroatianAttempt(i,ok){
 const card=document.getElementById('hrq'+i);
 if(!card||card.dataset.done==='1')return false;
 card.dataset.done='1';
 croatianAnswered++;
 const id=String(currentCroatianId);
 if(ok){
   if(!croatianMasteredIds.has(id)){croatianMasteredIds.add(id);croatianCorrect++;}
 }else{
   croatianMasteredIds.delete(id);
   if(currentCroatianId&&!croatianPendingIds.includes(currentCroatianId))croatianPendingIds.push(currentCroatianId);
 }
 previousCroatianId=currentCroatianId;
 saveCroatianProgress();
 updateCroatianStats();
 const next=document.getElementById('hrnext'+i);
 if(next){next.classList.remove('hidden');const b=next.querySelector('button');if(b)b.disabled=false;}
 return true;
}


let masteredQuestionIds = new Set();
let persistedTrainingStats = {
  theoryAnswered: 0,
  practiceAnswered: 0
};

const TRAINING_PROGRESS_KEY = 'codigoEstrada.trainingProgress.v2';

const CATEGORY_GAME_PROGRESS_KEY = 'codigoEstrada.categoryGameProgress.v1';
const CATEGORY_GAME_SELECTION_KEY = 'codigoEstrada.categoryGameSelection.v1';

let categoryGameSelections = {
  theory: [],
  practice: []
};

let categoryGame = {
  active: false,
  mode: 'theory',
  selected: [],
  sessionKey: '',
  pendingIds: [],
  masteredIds: new Set(),
  answered: 0,
  correct: 0,
  currentId: null,
  previousId: null,
  choiceOrder: []
};

function loadCategoryGameSelections(){
  try{
    const raw=localStorage.getItem(CATEGORY_GAME_SELECTION_KEY);
    if(!raw)return;
    const data=JSON.parse(raw);
    categoryGameSelections.theory=Array.isArray(data.theory)?data.theory.filter(Boolean):[];
    categoryGameSelections.practice=Array.isArray(data.practice)?data.practice.filter(Boolean):[];
  }catch{}
}

function saveCategoryGameSelections(){
  try{
    localStorage.setItem(CATEGORY_GAME_SELECTION_KEY,JSON.stringify(categoryGameSelections));
  }catch{}
}

function loadAllCategoryGameSessions(){
  try{
    return JSON.parse(localStorage.getItem(CATEGORY_GAME_PROGRESS_KEY)||'{}')||{};
  }catch{
    return {};
  }
}

function saveAllCategoryGameSessions(data){
  try{
    localStorage.setItem(CATEGORY_GAME_PROGRESS_KEY,JSON.stringify(data||{}));
  }catch{}
}

function categoryGameSessionKey(mode,categories){
  const keys=(categories||[]).map(categoryKey).sort();
  return `${mode}::${keys.join('||')}`;
}

function categoryGameBasePool(mode=categoryGame.mode,selected=categoryGame.selected){
  const source=mode==='practice'?practiceQuestions():theoryQuestions();
  const wanted=new Set((selected||[]).map(categoryKey));
  if(!wanted.size)return [];
  return source.filter(q=>wanted.has(categoryKey(q.categoria||'Sem categoria')));
}

function loadCategoryGameSession(mode,selected){
  const key=categoryGameSessionKey(mode,selected);
  const sessions=loadAllCategoryGameSessions();
  const saved=sessions[key]||{};

  const pool=categoryGameBasePool(mode,selected);
  const validIds=new Set(pool.map(q=>String(q.id)));
  const mastered=new Set(
    (Array.isArray(saved.masteredIds)?saved.masteredIds:[])
      .map(String)
      .filter(id=>validIds.has(id))
  );

  categoryGame={
    active:true,
    mode,
    selected:[...selected],
    sessionKey:key,
    pendingIds:pool.filter(q=>!mastered.has(String(q.id))).map(q=>q.id),
    masteredIds:mastered,
    answered:Number(saved.answered)||0,
    correct:mastered.size,
    currentId:null,
    previousId:null,
    choiceOrder:[]
  };

  saveCategoryGameSession();
}

function saveCategoryGameSession(){
  if(!categoryGame.sessionKey)return;
  const sessions=loadAllCategoryGameSessions();
  sessions[categoryGame.sessionKey]={
    mode:categoryGame.mode,
    categories:[...categoryGame.selected],
    masteredIds:[...categoryGame.masteredIds],
    answered:categoryGame.answered,
    updatedAt:Date.now()
  };
  saveAllCategoryGameSessions(sessions);
}

function resetCurrentCategoryGameSession(){
  if(!categoryGame.sessionKey)return;
  const sessions=loadAllCategoryGameSessions();
  sessions[categoryGame.sessionKey]={
    mode:categoryGame.mode,
    categories:[...categoryGame.selected],
    masteredIds:[],
    answered:0,
    updatedAt:Date.now()
  };
  saveAllCategoryGameSessions(sessions);

  const pool=categoryGameBasePool();
  categoryGame.pendingIds=pool.map(q=>q.id);
  categoryGame.masteredIds=new Set();
  categoryGame.answered=0;
  categoryGame.correct=0;
  categoryGame.currentId=null;
  categoryGame.previousId=null;
  categoryGame.choiceOrder=[];
}

function categoryGameCategories(mode){
  return uniqueCategoriesForMode(mode);
}

function currentCategoryGameSelection(){
  const mode=document.getElementById('categoryGameMode')?.value||'theory';
  return categoryGameSelections[mode]||[];
}

function syncCategoryGameSuggestions(){
  const mode=document.getElementById('categoryGameMode')?.value||'theory';
  const list=document.getElementById('categoryGameSuggestions');
  if(!list)return;
  const selectedKeys=new Set(currentCategoryGameSelection().map(categoryKey));
  list.innerHTML=categoryGameCategories(mode)
    .filter(c=>!selectedKeys.has(categoryKey(c)))
    .map(c=>`<option value="${esc(c)}"></option>`)
    .join('');
}

function renderCategoryGameSelection(){
  const mode=document.getElementById('categoryGameMode')?.value||'theory';
  const host=document.getElementById('categoryGameChips');
  if(!host)return;

  const selected=categoryGameSelections[mode]||[];
  host.innerHTML=selected.length
    ? selected.map(c=>`
        <span class="category-filter-chip">
          <span>${esc(c)}</span>
          <button type="button" onclick="removeCategoryGameSelection(decodeURIComponent('${encodeURIComponent(c)}'))">×</button>
        </span>`).join('')
    : '<span class="small category-filter-all">Escolha pelo menos uma categoria.</span>';

  syncCategoryGameSuggestions();
}

function categoryGameModeChanged(){
  const input=document.getElementById('categoryGameInput');
  if(input)input.value='';
  renderCategoryGameSelection();
}

function addCategoryGameSelection(){
  const mode=document.getElementById('categoryGameMode')?.value||'theory';
  const input=document.getElementById('categoryGameInput');
  if(!input)return;

  const wanted=categoryKey(input.value);
  const categories=categoryGameCategories(mode);
  const exact=categories.find(c=>categoryKey(c)===wanted);
  const matches=categories.filter(c=>categoryKey(c).includes(wanted));
  const category=exact||(matches.length===1?matches[0]:null);

  if(!category){
    const msg=document.getElementById('categoryGameSetupMessage');
    if(msg){
      msg.className='feedback bad';
      msg.textContent='Escolha uma categoria existente.';
    }
    return;
  }

  const target=categoryGameSelections[mode];
  if(!target.some(c=>categoryKey(c)===categoryKey(category))){
    target.push(category);
    target.sort((a,b)=>a.localeCompare(b,'pt',{sensitivity:'base'}));
    saveCategoryGameSelections();
  }

  input.value='';
  const msg=document.getElementById('categoryGameSetupMessage');
  if(msg){msg.className='feedback';msg.textContent='';}
  renderCategoryGameSelection();
}

function removeCategoryGameSelection(category){
  const mode=document.getElementById('categoryGameMode')?.value||'theory';
  const key=categoryKey(category);
  categoryGameSelections[mode]=(categoryGameSelections[mode]||[]).filter(c=>categoryKey(c)!==key);
  saveCategoryGameSelections();
  renderCategoryGameSelection();
}

function clearCategoryGameSelection(){
  const mode=document.getElementById('categoryGameMode')?.value||'theory';
  categoryGameSelections[mode]=[];
  saveCategoryGameSelections();
  const input=document.getElementById('categoryGameInput');
  if(input)input.value='';
  renderCategoryGameSelection();
}

function installCategoryGameInputUX(){
  const input=document.getElementById('categoryGameInput');
  if(!input||input.dataset.bound==='1')return;
  input.dataset.bound='1';

  input.addEventListener('keydown',e=>{
    if(e.key==='Enter'){
      e.preventDefault();
      addCategoryGameSelection();
    }
  });

  input.addEventListener('change',()=>{
    const mode=document.getElementById('categoryGameMode')?.value||'theory';
    const exact=categoryGameCategories(mode).some(c=>categoryKey(c)===categoryKey(input.value));
    if(exact)addCategoryGameSelection();
  });
}

function showCategoryTrainingSelection(){
  document.getElementById('categoryTrainingSetup')?.classList.remove('hidden');
  document.getElementById('categoryGameStats')?.classList.add('hidden');
  const quiz=document.getElementById('categoryGameQuiz');
  if(quiz)quiz.innerHTML='';
  categoryGame.active=false;
  renderCategoryGameSelection();
}

function startCategoryTraining(){
  const mode=document.getElementById('categoryGameMode')?.value||'theory';
  const selected=[...(categoryGameSelections[mode]||[])];
  const msg=document.getElementById('categoryGameSetupMessage');

  if(!selected.length){
    if(msg){
      msg.className='feedback bad';
      msg.textContent='Escolha pelo menos uma categoria.';
    }
    return;
  }

  const pool=categoryGameBasePool(mode,selected);
  if(!pool.length){
    if(msg){
      msg.className='feedback bad';
      msg.textContent='Não existem perguntas nessas categorias.';
    }
    return;
  }

  if(msg){msg.className='feedback';msg.textContent='';}
  loadCategoryGameSession(mode,selected);

  document.getElementById('categoryTrainingSetup')?.classList.add('hidden');
  document.getElementById('categoryGameStats')?.classList.remove('hidden');
  updateCategoryGameStats();
  nextCategoryGameQuestion(true);
}

function updateCategoryGameStats(){
  const pool=categoryGameBasePool();
  const total=document.getElementById('categoryGameTotal');
  const correctEl=document.getElementById('categoryGameCorrect');
  const answeredEl=document.getElementById('categoryGameAnswered');
  const modeLabel=document.getElementById('categoryGameModeLabel');

  if(total)total.textContent=pool.length;
  if(correctEl)correctEl.textContent=categoryGame.correct;
  if(answeredEl)answeredEl.textContent=categoryGame.answered;
  if(modeLabel)modeLabel.textContent=categoryGame.mode==='practice'?'🚗 Prática':'📘 Teoria';
}

function categoryRandomPendingId(){
  if(!categoryGame.pendingIds.length)return null;
  let candidates=categoryGame.pendingIds;

  if(categoryGame.pendingIds.length>1&&categoryGame.previousId){
    const filtered=categoryGame.pendingIds.filter(id=>id!==categoryGame.previousId);
    if(filtered.length)candidates=filtered;
  }

  const chosen=candidates[Math.floor(Math.random()*candidates.length)];
  const pos=categoryGame.pendingIds.indexOf(chosen);
  if(pos>=0)categoryGame.pendingIds.splice(pos,1);
  return chosen;
}

function currentCategoryGameQuestion(){
  return categoryGameBasePool().find(q=>String(q.id)===String(categoryGame.currentId))||null;
}

function nextCategoryGameQuestion(initial=false){
  const pool=categoryGameBasePool();

  if(!pool.length){
    document.getElementById('categoryGameQuiz').innerHTML=
      '<div class="card small">Não existem perguntas para esta seleção.</div>';
    return;
  }

  if(!categoryGame.pendingIds.length){
    categoryGame.currentId=null;
    saveCategoryGameSession();
    renderCategoryGameCompleted();
    return;
  }

  categoryGame.currentId=categoryRandomPendingId();
  renderCategoryGameQuiz();
}

function renderCategoryGameCompleted(){
  const pool=categoryGameBasePool();
  document.getElementById('categoryGameQuiz').innerHTML=`
    <div class="card">
      <span class="tag">Treino por categorias concluído</span>
      <div class="q" style="margin-top:12px"><strong>🎉 Acertou todas as ${pool.length} perguntas deste conjunto.</strong></div>
      <div class="small" style="margin-top:8px">Foram necessárias ${categoryGame.answered} tentativa${categoryGame.answered===1?'':'s'}.</div>
      <div class="q" style="margin-top:16px"><strong>Quer repetir este mesmo conjunto?</strong></div>
      <div class="actions" style="margin-top:12px">
        <button class="primary" onclick="repeatCategoryTraining()">Sim, repetir</button>
        <button class="secondary" onclick="finishCategoryTraining()">Não, terminar</button>
      </div>
    </div>`;
}

function repeatCategoryTraining(){
  resetCurrentCategoryGameSession();
  updateCategoryGameStats();
  nextCategoryGameQuestion(true);
}

function finishCategoryTraining(){
  showCategoryTrainingSelection();
}

function categoryGameRegisterAttempt(i,ok){
  const card=document.getElementById('cq'+i);
  if(!card||card.dataset.done==='1')return false;

  card.dataset.done='1';
  categoryGame.answered++;

  const id=String(categoryGame.currentId);
  if(ok){
    if(!categoryGame.masteredIds.has(id)){
      categoryGame.masteredIds.add(id);
      categoryGame.correct++;
    }
  }else{
    categoryGame.masteredIds.delete(id);
    if(categoryGame.currentId&&!categoryGame.pendingIds.includes(categoryGame.currentId)){
      categoryGame.pendingIds.push(categoryGame.currentId);
    }
  }

  categoryGame.previousId=categoryGame.currentId;
  saveCategoryGameSession();
  updateCategoryGameStats();

  const next=document.getElementById('cnext'+i);
  if(next){
    next.classList.remove('hidden');
    const btn=next.querySelector('button');
    if(btn)btn.disabled=false;
  }
  return true;
}

function categoryCorrectAnswerHTML(q){
  if(q.tipo==='fill'){
    return correctAnswerHTML(q);
  }

  if(q.tipo==='choice'){
    const idx=Number(q.resposta_correta||0);
    const displayIndex=categoryGame.choiceOrder.indexOf(idx);
    const letter=displayIndex>=0?String.fromCharCode(65+displayIndex):'';
    return `<div>${letter?`<strong>${letter}.</strong> `:''}${esc(q.opcoes?.[idx]||'')}</div>`;
  }

  if(q.tipo==='correct'){
    if(q.frase_correta)return '<div><strong>A frase está correta.</strong></div>';
    return `<div>Substituir <strong>${esc(q.palavra_errada||'')}</strong> por <strong>${esc(q.palavra_correta||'')}</strong>.</div>`;
  }

  return '';
}

function categoryGameFeedback(i,ok,text){
  const f=document.getElementById('cfb'+i);
  const q=questions[i];
  if(!f||!q)return;

  f.className='feedback '+(ok?'ok':'bad');

  if(ok){
    f.innerHTML='✅ Correto. '+esc(text||'');
  }else if(q.tipo==='fill'){
    f.innerHTML=`❌ Incorreto.${text?` ${esc(text)}`:''}
      <div style="margin-top:8px"><strong>Os campos a vermelho mostram a resposta correta ou as respostas em falta.</strong></div>
      <div style="margin-top:8px"><strong>Esta pergunta voltará a aparecer mais tarde neste treino por categorias.</strong></div>`;
  }else{
    f.innerHTML=`❌ Incorreto.${text?` ${esc(text)}`:''}
      <div class="correct-answer-reveal">
        <div class="correct-answer-title">Resposta correta</div>
        <div class="correct-answer-value">${categoryCorrectAnswerHTML(q)}</div>
      </div>
      <div style="margin-top:8px"><strong>Esta pergunta voltará a aparecer mais tarde neste treino por categorias.</strong></div>`;
  }
}


const TRAINING_CATEGORY_FILTER_KEY = 'codigoEstrada.trainingCategories.v1';

let trainingCategoryFilters = {
  theory: [],
  practice: []
};

function normalizeCategoryName(value){
 return String(value??'').trim();
}

function loadTrainingCategoryFilters(){
 try{
   const raw=localStorage.getItem(TRAINING_CATEGORY_FILTER_KEY);
   if(!raw)return;
   const data=JSON.parse(raw);
   trainingCategoryFilters.theory=Array.isArray(data.theory)?data.theory.map(normalizeCategoryName).filter(Boolean):[];
   trainingCategoryFilters.practice=Array.isArray(data.practice)?data.practice.map(normalizeCategoryName).filter(Boolean):[];
 }catch{
   trainingCategoryFilters={theory:[],practice:[]};
 }
}

function saveTrainingCategoryFilters(){
 try{
   localStorage.setItem(TRAINING_CATEGORY_FILTER_KEY,JSON.stringify(trainingCategoryFilters));
 }catch{}
}

function categoryKey(value){
 return norm(value);
}

function uniqueCategoriesForMode(mode){
 const pool=mode==='practice'
   ? questions.filter(q=>(q.grupo||'teoria')==='pratica')
   : questions.filter(q=>(q.grupo||'teoria')!=='pratica');

 const map=new Map();
 pool.forEach(q=>{
   const category=normalizeCategoryName(q.categoria||'Sem categoria')||'Sem categoria';
   const key=categoryKey(category);
   if(!map.has(key))map.set(key,category);
 });

 return [...map.values()].sort((a,b)=>a.localeCompare(b,'pt',{sensitivity:'base'}));
}

function selectedCategoriesForMode(mode){
 return trainingCategoryFilters[mode==='practice'?'practice':'theory']||[];
}

function questionMatchesTrainingCategories(q,mode){
 const selected=selectedCategoriesForMode(mode);
 if(!selected.length)return true;
 const key=categoryKey(q.categoria||'Sem categoria');
 return selected.some(c=>categoryKey(c)===key);
}

function filteredTheoryQuestions(){
 // Mantida apenas por compatibilidade com versões anteriores.
 // O treino geral teórico usa sempre todas as perguntas teóricas.
 return theoryQuestions();
}

function filteredPracticeQuestions(){
 // Mantida apenas por compatibilidade com versões anteriores.
 // O treino geral prático usa sempre todas as perguntas práticas.
 return practiceQuestions();
}

function syncCategorySuggestions(mode){
 const inputId=mode==='practice'?'practiceCategorySuggestions':'theoryCategorySuggestions';
 const list=document.getElementById(inputId);
 if(!list)return;

 const selectedKeys=new Set(selectedCategoriesForMode(mode).map(categoryKey));
 const categories=uniqueCategoriesForMode(mode).filter(c=>!selectedKeys.has(categoryKey(c)));

 list.innerHTML=categories.map(c=>`<option value="${esc(c)}"></option>`).join('');
}

function renderTrainingCategoryFilter(mode){
 const chipHost=document.getElementById(mode==='practice'?'practiceCategoryChips':'theoryCategoryChips');
 if(!chipHost)return;

 const selected=selectedCategoriesForMode(mode);

 chipHost.innerHTML=selected.length
   ? selected.map(c=>`
       <span class="category-filter-chip">
         <span>${esc(c)}</span>
         <button type="button" aria-label="Remover ${esc(c)}" onclick="removeTrainingCategory('${mode}',decodeURIComponent('${encodeURIComponent(c)}'))">×</button>
       </span>`).join('')
   : '<span class="small category-filter-all">Todas as categorias estão incluídas.</span>';

 syncCategorySuggestions(mode);
}

function findExistingCategory(mode,value){
 const wanted=categoryKey(value);
 if(!wanted)return null;
 const categories=uniqueCategoriesForMode(mode);

 // correspondência exata primeiro
 const exact=categories.find(c=>categoryKey(c)===wanted);
 if(exact)return exact;

 // Se escreveu parte do nome e só existir uma correspondência, aceita-a.
 const matches=categories.filter(c=>categoryKey(c).includes(wanted));
 return matches.length===1?matches[0]:null;
}

function addTrainingCategory(mode){
 const input=document.getElementById(mode==='practice'?'practiceCategoryInput':'theoryCategoryInput');
 if(!input)return;

 const category=findExistingCategory(mode,input.value);
 if(!category){
   input.classList.add('category-input-error');
   input.placeholder='Escolha uma categoria existente';
   setTimeout(()=>input.classList.remove('category-input-error'),850);
   return;
 }

 const target=selectedCategoriesForMode(mode);
 if(!target.some(c=>categoryKey(c)===categoryKey(category))){
   target.push(category);
   target.sort((a,b)=>a.localeCompare(b,'pt',{sensitivity:'base'}));
   saveTrainingCategoryFilters();
 }

 input.value='';
 renderTrainingCategoryFilter(mode);
 rebuildTrainingForCategoryFilter(mode);
}

function removeTrainingCategory(mode,category){
 const key=categoryKey(category);
 trainingCategoryFilters[mode]=selectedCategoriesForMode(mode).filter(c=>categoryKey(c)!==key);
 saveTrainingCategoryFilters();
 renderTrainingCategoryFilter(mode);
 rebuildTrainingForCategoryFilter(mode);
}

function clearTrainingCategories(mode){
 trainingCategoryFilters[mode]=[];
 saveTrainingCategoryFilters();

 const input=document.getElementById(mode==='practice'?'practiceCategoryInput':'theoryCategoryInput');
 if(input)input.value='';

 renderTrainingCategoryFilter(mode);
 rebuildTrainingForCategoryFilter(mode);
}

function rebuildTrainingForCategoryFilter(mode){
 if(mode==='practice'){
   const pool=filteredPracticeQuestions();
   practicePendingIds=pool.filter(q=>!isQuestionMastered(q.id)).map(q=>q.id);
   practiceCorrect=pool.filter(q=>isQuestionMastered(q.id)).length;
   currentPracticeId=null;
   previousPracticeId=null;

   document.getElementById('practiceTotal').textContent=pool.length;
   document.getElementById('practiceCorrect').textContent=practiceCorrect;

   if(document.getElementById('practice')?.classList.contains('active')){
     if(pool.length)nextPracticeQuestion(true);
     else renderPracticeIdle();
   }else{
     renderPracticeIdle();
   }
 }else{
   const pool=filteredTheoryQuestions();
   trainingPendingIds=pool.filter(q=>!isQuestionMastered(q.id)).map(q=>q.id);
   correct=pool.filter(q=>isQuestionMastered(q.id)).length;
   currentTrainingId=null;
   previousTrainingId=null;

   document.getElementById('total').textContent=pool.length;
   document.getElementById('correct').textContent=correct;

   nextTrainingQuestion(true);
 }
}

function installCategoryFilterInputUX(){
 [['theory','theoryCategoryInput'],['practice','practiceCategoryInput']].forEach(([mode,id])=>{
   const input=document.getElementById(id);
   if(!input||input.dataset.categoryUxInstalled==='1')return;
   input.dataset.categoryUxInstalled='1';

   input.addEventListener('keydown',e=>{
     if(e.key==='Enter'){
       e.preventDefault();
       addTrainingCategory(mode);
     }
   });

   input.addEventListener('change',()=>{
     if(findExistingCategory(mode,input.value))addTrainingCategory(mode);
   });
 });
}


function loadTrainingProgress(){
  try{
    const raw=localStorage.getItem(TRAINING_PROGRESS_KEY);
    if(!raw){
      masteredQuestionIds=new Set();
      persistedTrainingStats={theoryAnswered:0,practiceAnswered:0};
      return;
    }

    const data=JSON.parse(raw);
    masteredQuestionIds=new Set(
      Array.isArray(data.masteredIds)
        ? data.masteredIds.map(String)
        : []
    );

    persistedTrainingStats={
      theoryAnswered:Number(data.theoryAnswered)||0,
      practiceAnswered:Number(data.practiceAnswered)||0
    };
  }catch{
    masteredQuestionIds=new Set();
    persistedTrainingStats={theoryAnswered:0,practiceAnswered:0};
  }
}

function saveTrainingProgress(){
  try{
    localStorage.setItem(TRAINING_PROGRESS_KEY,JSON.stringify({
      masteredIds:[...masteredQuestionIds],
      theoryAnswered:Number(persistedTrainingStats.theoryAnswered)||0,
      practiceAnswered:Number(persistedTrainingStats.practiceAnswered)||0
    }));
  }catch{}
}

function pruneTrainingProgress(){
  const validIds=new Set(questions.map(q=>String(q.id)));
  masteredQuestionIds=new Set(
    [...masteredQuestionIds].filter(id=>validIds.has(String(id)))
  );
  saveTrainingProgress();
}

function isQuestionMastered(id){
  return masteredQuestionIds.has(String(id));
}

function setQuestionMastered(id,mastered=true){
  const key=String(id);
  if(mastered)masteredQuestionIds.add(key);
  else masteredQuestionIds.delete(key);
  saveTrainingProgress();
}

function resetProgressForQuestionIds(ids){
  const set=new Set((ids||[]).map(String));
  masteredQuestionIds=new Set(
    [...masteredQuestionIds].filter(id=>!set.has(String(id)))
  );
  saveTrainingProgress();
}



function esc(s){return String(s??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]))}
function norm(s){return String(s??'').toLowerCase().trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,' ')}

// Comparação de respostas: ignora maiúsculas/minúsculas, acentos,
// espaços, pontuação e restantes símbolos.
function normAnswer(s){
 return String(s??'')
   .toLowerCase()
   .normalize('NFD')
   .replace(/[\u0300-\u036f]/g,'')
   .replace(/[^a-z0-9]/g,'');
}

let answerWordVocabularyCache = null;
let answerAutocompleteBox = null;
let answerAutocompleteTarget = null;
let answerAutocompleteInlineHost = null;

function invalidateAnswerWordVocabulary(){
 answerWordVocabularyCache=null;
}

function collectCorrectAnswerTexts(){
 const texts=[];

 questions.forEach(q=>{
   if(q.tipo==='fill'){
     (q.respostas||[]).forEach(arr=>{
       (Array.isArray(arr)?arr:[]).forEach(v=>texts.push(String(v||'')));
     });

     (q.campos_resposta||[]).forEach(field=>{
       (Array.isArray(field?.respostas)?field.respostas:[])
         .forEach(v=>texts.push(String(v||'')));
     });

     (q.respostas_multiplas||[]).forEach(arr=>{
       (Array.isArray(arr)?arr:[]).forEach(v=>texts.push(String(v||'')));
     });
   }

   if(q.tipo==='choice'){
     const correct=q.opcoes?.[Number(q.resposta_correta||0)];
     if(correct)texts.push(String(correct));
   }

   if(q.tipo==='correct' && q.palavra_correta){
     texts.push(String(q.palavra_correta));
   }
 });

 return texts;
}

function buildAnswerWordVocabulary(){
 if(answerWordVocabularyCache)return answerWordVocabularyCache;

 const map=new Map();

 collectCorrectAnswerTexts().forEach(text=>{
   const words=String(text)
     .match(/[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu) || [];

   words.forEach(word=>{
     const clean=word.trim();
     const key=normAnswer(clean);
     if(key.length<2)return;
     if(!map.has(key))map.set(key,clean);
   });
 });

 answerWordVocabularyCache=[...map.values()]
   .sort((a,b)=>a.localeCompare(b,'pt',{sensitivity:'base'}));

 return answerWordVocabularyCache;
}

function currentAnswerTokenInfo(input){
 const value=String(input.value||'');
 const caret=typeof input.selectionStart==='number'
   ? input.selectionStart
   : value.length;

 const before=value.slice(0,caret);
 const match=before.match(/([\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]*)?)$/u);

 if(!match){
   return {token:'',start:caret,end:caret};
 }

 return {
   token:match[1],
   start:caret-match[1].length,
   end:caret
 };
}

function isAnswerAutocompleteInput(el){
 if(!el || el.disabled || el.readOnly)return false;

 return el.matches?.(
   '.train-fill-input,'+
   '.multi-train-input,'+
   '[data-set-input],'+
   '[data-multi-input],'+
   '[id^="fixInput"],'+
   '[id^="pfixInput"],'+
   '[id^="cfixInput"]'
 );
}

function ensureAnswerAutocompleteBox(){
 if(answerAutocompleteBox && document.body.contains(answerAutocompleteBox)){
   return answerAutocompleteBox;
 }

 const box=document.createElement('div');
 box.id='answerAutocompleteBox';
 box.className='answer-autocomplete-box hidden';
 box.setAttribute('role','listbox');
 document.body.appendChild(box);

 answerAutocompleteBox=box;
 return box;
}

function closeAnswerAutocomplete(){
 if(answerAutocompleteBox){
   answerAutocompleteBox.classList.add('hidden');
   answerAutocompleteBox.innerHTML='';
 }

 if(answerAutocompleteInlineHost){
   answerAutocompleteInlineHost.remove();
   answerAutocompleteInlineHost=null;
 }

 answerAutocompleteTarget=null;
}

function positionAnswerAutocomplete(input){
 const box=ensureAnswerAutocompleteBox();
 const rect=input.getBoundingClientRect();

 const width=Math.max(170,Math.min(340,rect.width));
 const left=Math.min(
   Math.max(8,rect.left+window.scrollX),
   Math.max(8,window.scrollX+window.innerWidth-width-8)
 );

 box.style.left=`${left}px`;
 box.style.top=`${rect.bottom+window.scrollY+5}px`;
 box.style.width=`${width}px`;
}

function answerWordSuggestionsFor(token){
 const needle=normAnswer(token);
 if(needle.length<2)return [];

 return buildAnswerWordVocabulary()
   .filter(word=>{
     const normalized=normAnswer(word);
     return normalized.includes(needle) && normalized!==needle;
   })
   .sort((a,b)=>{
     const an=normAnswer(a);
     const bn=normAnswer(b);

     const aStarts=an.startsWith(needle)?0:1;
     const bStarts=bn.startsWith(needle)?0:1;
     if(aStarts!==bStarts)return aStarts-bStarts;

     if(a.length!==b.length)return a.length-b.length;
     return a.localeCompare(b,'pt',{sensitivity:'base'});
   })
   .slice(0,8);
}

function insertAnswerSuggestion(input,word){
 if(!input)return;

 const info=currentAnswerTokenInfo(input);
 const value=String(input.value||'');

 const next=value.slice(0,info.start)+word+value.slice(info.end);
 input.value=next;

 const caret=info.start+word.length;
 try{ input.setSelectionRange(caret,caret); }catch{}

 input.dispatchEvent(new Event('input',{bubbles:true}));
 input.focus();
 closeAnswerAutocomplete();
}


function useInlineAnswerSuggestions(){
 return window.matchMedia('(min-width: 900px)').matches;
}

function answerSuggestionAnchor(input){
 return input.closest(
   '.train-fill-slot,'+
   '.multi-train-slot,'+
   '.ans,'+
   '.q'
 ) || input.parentElement;
}

function showInlineAnswerSuggestions(input,suggestions){
 if(answerAutocompleteBox){
   answerAutocompleteBox.classList.add('hidden');
   answerAutocompleteBox.innerHTML='';
 }

 if(answerAutocompleteInlineHost){
   answerAutocompleteInlineHost.remove();
   answerAutocompleteInlineHost=null;
 }

 const anchor=answerSuggestionAnchor(input);
 if(!anchor)return false;

 const tray=document.createElement('div');
 tray.className='answer-autocomplete-inline';
 tray.setAttribute('data-answer-inline-suggestions','1');

 tray.innerHTML=`
   <span class="answer-autocomplete-inline-label">Sugestões:</span>
   <span class="answer-autocomplete-inline-items">
     ${suggestions.slice(0,6).map(word=>`
       <button type="button"
               class="answer-autocomplete-chip"
               data-answer-suggestion="${esc(word)}">${esc(word)}</button>
     `).join('')}
   </span>`;

 // Coloca a faixa a seguir ao bloco do campo.
 anchor.insertAdjacentElement('afterend',tray);
 answerAutocompleteInlineHost=tray;
 answerAutocompleteTarget=input;
 return true;
}

function showAnswerAutocomplete(input){
 if(!isAnswerAutocompleteInput(input)){
   closeAnswerAutocomplete();
   return;
 }

 if(input.closest?.('#croatianQuiz') && !croatianSuggestionsEnabled){
   closeAnswerAutocomplete();
   return;
 }

 const info=currentAnswerTokenInfo(input);
 const suggestions=answerWordSuggestionsFor(info.token);

 if(!suggestions.length){
   closeAnswerAutocomplete();
   return;
 }

 answerAutocompleteTarget=input;

 if(useInlineAnswerSuggestions()){
   showInlineAnswerSuggestions(input,suggestions);
   return;
 }

 const box=ensureAnswerAutocompleteBox();

 box.innerHTML=suggestions.map(word=>`
   <button type="button"
           class="answer-autocomplete-item"
           data-answer-suggestion="${esc(word)}"
           role="option">${esc(word)}</button>
 `).join('');

 positionAnswerAutocomplete(input);
 box.classList.remove('hidden');
}

function installAnswerAutocomplete(){
 if(document.documentElement.dataset.answerAutocompleteInstalled==='1')return;
 document.documentElement.dataset.answerAutocompleteInstalled='1';

 document.addEventListener('input',e=>{
   if(isAnswerAutocompleteInput(e.target)){
     showAnswerAutocomplete(e.target);
   }
 });

 document.addEventListener('focusin',e=>{
   if(isAnswerAutocompleteInput(e.target) && e.target.value){
     showAnswerAutocomplete(e.target);
   }
 });

 document.addEventListener('keydown',e=>{
   if(!isAnswerAutocompleteInput(e.target))return;

   if(e.key==='Escape'){
     closeAnswerAutocomplete();
     return;
   }

   if(e.key==='ArrowDown'){
     const firstFloating=
       answerAutocompleteBox &&
       !answerAutocompleteBox.classList.contains('hidden')
         ? answerAutocompleteBox.querySelector('.answer-autocomplete-item')
         : null;

     const firstInline=answerAutocompleteInlineHost?.querySelector('.answer-autocomplete-chip');

     const target=firstInline||firstFloating;
     if(target){
       e.preventDefault();
       target.focus();
     }
   }
 });

 document.addEventListener('mousedown',e=>{
   const item=e.target.closest?.('[data-answer-suggestion]');
   if(item){
     e.preventDefault();
     const word=item.getAttribute('data-answer-suggestion')||'';
     insertAnswerSuggestion(answerAutocompleteTarget,word);
     return;
   }

   const insideFloating=answerAutocompleteBox?.contains(e.target);
   const insideInline=answerAutocompleteInlineHost?.contains(e.target);

   if(!insideFloating && !insideInline && e.target!==answerAutocompleteTarget){
     closeAnswerAutocomplete();
   }
 });

 document.addEventListener('keydown',e=>{
   const item=e.target.closest?.('[data-answer-suggestion]');
   if(!item)return;

   const container=item.closest('.answer-autocomplete-box,.answer-autocomplete-inline');
   const items=[...(container?.querySelectorAll('[data-answer-suggestion]')||[])];
   const index=items.indexOf(item);

   if(e.key==='ArrowDown'){
     e.preventDefault();
     items[(index+1)%items.length]?.focus();
   }else if(e.key==='ArrowUp'){
     e.preventDefault();
     if(index===0){
       answerAutocompleteTarget?.focus();
     }else{
       items[index-1]?.focus();
     }
   }else if(e.key==='Enter'){
     e.preventDefault();
     insertAnswerSuggestion(
       answerAutocompleteTarget,
       item.getAttribute('data-answer-suggestion')||''
     );
   }else if(e.key==='Escape'){
     e.preventDefault();
     closeAnswerAutocomplete();
     answerAutocompleteTarget?.focus();
   }
 });

 window.addEventListener('scroll',()=>{
   if(answerAutocompleteTarget && answerAutocompleteBox &&
      !answerAutocompleteBox.classList.contains('hidden')){
     positionAnswerAutocomplete(answerAutocompleteTarget);
   }
 },true);

 window.addEventListener('resize',()=>{
   if(answerAutocompleteTarget){
     showAnswerAutocomplete(answerAutocompleteTarget);
   }
 });
}


function initMode(){
 const st=document.getElementById('modeStatus');
 if(IS_ADMIN){
   st.className='status local';
   st.innerHTML='🟢 <strong>Modo administrador local</strong> — criar, editar e apagar grava diretamente no repositório local.';
 }else{
   st.className='status public';
   st.innerHTML='🌐 <strong>Modo público</strong> — a aplicação está a ler as perguntas publicadas no repositório.';
   document.querySelectorAll('.admin-only').forEach(x=>x.classList.add('hidden'));
 }
}
document.querySelectorAll('.tab').forEach(btn=>{
 btn.addEventListener('click',()=>{
   document.querySelectorAll('.tab').forEach(x=>x.classList.remove('active'));
   document.querySelectorAll('.panel').forEach(x=>x.classList.remove('active'));
   btn.classList.add('active');
   document.getElementById(btn.dataset.panel).classList.add('active');
   if(btn.dataset.panel!=='editor'&&document.getElementById('physicsLiveWorkspace')?.classList.contains('physics-live-expanded'))togglePhysicsLiveExpanded(false);
   if(btn.dataset.panel==='bank') renderBank();
   if(btn.dataset.panel==='practice') ensurePracticeTraining();
   if(btn.dataset.panel==='categoryTraining'){
     renderCategoryGameSelection();
     installCategoryGameInputUX();
   }
   if(btn.dataset.panel==='expressions') renderExpressionQuiz();
   if(btn.dataset.panel==='expressionBase') renderExpressionBank();
   if(btn.dataset.panel==='croatianTraining'){
     loadCroatianSuggestionsPreference();
     updateCroatianSuggestionsButton();
     ensureCroatianTraining();
   }
   if(btn.dataset.panel==='croatianBase') renderCroatianBank();
   if(btn.dataset.panel==='physicsTraining') ensurePhysicsTraining();
   if(btn.dataset.panel==='physicsBase') renderPhysicsBank();
 });
});

const PHYSICS_INTERFACES_IMPORT_KEY='codigoEstrada.physicsInterfacesImport.20261126.v1';
const PHYSICS_INTERFACE_QUESTIONS=[{"id":"phy-interface-20261126-01","categoria":"Térmica — Materiais em série e interfaces","tipo":"fill","pergunta":"Interface 1: partindo do lado quente, utilize a diferença de temperatura da primeira camada.\nIndique uma designação aceite e a unidade SI da grandeza do primeiro membro.","grupo":"fisica","fisica_tipo":"regime estacionário","fisica_foco":"T_1","explicacao":"T1 = T0 − ΔT1.","imagem":"imagens/fisica_interfaces_3_materiais.png","respostas":[],"respostas_multiplas":[],"campos_resposta":[],"fisica_formula_latex":"[[T_1|T₁|T1]]=T_0-[[ΔT_1|ΔT₁|Delta T1]]","fisica_unidades":["K","kelvin"],"fisica_nomes":["temperatura da interface 1","temperatura entre os materiais 1 e 2"]},{"id":"phy-interface-20261126-02","categoria":"Térmica — Materiais em série e interfaces","tipo":"fill","pergunta":"Interface 1: partindo do lado quente, utilize o fluxo e a resistência térmica.\nIndique uma designação aceite e a unidade SI da grandeza do primeiro membro.","grupo":"fisica","fisica_tipo":"regime estacionário","fisica_foco":"T_1","explicacao":"T1 = T0 − q_total R1.","imagem":"imagens/fisica_interfaces_3_materiais.png","respostas":[],"respostas_multiplas":[],"campos_resposta":[],"fisica_formula_latex":"[[T_1|T₁|T1]]=T_0-q_{\\mathrm{total}}[[R₁|R_1|R1]]","fisica_unidades":["K","kelvin"],"fisica_nomes":["temperatura da interface 1","temperatura entre os materiais 1 e 2"]},{"id":"phy-interface-20261126-03","categoria":"Térmica — Materiais em série e interfaces","tipo":"fill","pergunta":"Interface 2: partindo da interface anterior, utilize a diferença de temperatura da camada.\nIndique uma designação aceite e a unidade SI da grandeza do primeiro membro.","grupo":"fisica","fisica_tipo":"regime estacionário","fisica_foco":"T_2","explicacao":"T2 = T1 − ΔT2.","imagem":"imagens/fisica_interfaces_3_materiais.png","respostas":[],"respostas_multiplas":[],"campos_resposta":[],"fisica_formula_latex":"[[T_2|T₂|T2]]=T_1-[[ΔT_2|ΔT₂|Delta T2]]","fisica_unidades":["K","kelvin"],"fisica_nomes":["temperatura da interface 2","temperatura entre os materiais 2 e 3"]},{"id":"phy-interface-20261126-04","categoria":"Térmica — Materiais em série e interfaces","tipo":"fill","pergunta":"Interface 2: partindo da interface anterior, utilize o fluxo e a resistência térmica.\nIndique uma designação aceite e a unidade SI da grandeza do primeiro membro.","grupo":"fisica","fisica_tipo":"regime estacionário","fisica_foco":"T_2","explicacao":"T2 = T1 − q_total R2.","imagem":"imagens/fisica_interfaces_3_materiais.png","respostas":[],"respostas_multiplas":[],"campos_resposta":[],"fisica_formula_latex":"[[T_2|T₂|T2]]=T_1-q_{\\mathrm{total}}[[R₂|R_2|R2]]","fisica_unidades":["K","kelvin"],"fisica_nomes":["temperatura da interface 2","temperatura entre os materiais 2 e 3"]},{"id":"phy-interface-20261126-05","categoria":"Térmica — Materiais em série e interfaces","tipo":"fill","pergunta":"Interface 2: partindo diretamente do lado quente.\nIndique uma designação aceite e a unidade SI da grandeza do primeiro membro.","grupo":"fisica","fisica_tipo":"regime estacionário","fisica_foco":"T_2","explicacao":"T2 = T0 − q_total(R1 + R2).","imagem":"imagens/fisica_interfaces_3_materiais.png","respostas":[],"respostas_multiplas":[],"campos_resposta":[],"fisica_formula_latex":"[[T_2|T₂|T2]]=T_0-q_{\\mathrm{total}}([[R₁|R_1|R1]]+[[R₂|R_2|R2]])","fisica_unidades":["K","kelvin"],"fisica_nomes":["temperatura da interface 2","temperatura entre os materiais 2 e 3"]},{"id":"phy-interface-20261126-06","categoria":"Térmica — Materiais em série e interfaces","tipo":"fill","pergunta":"Interface 2: partindo do lado frio.\nIndique uma designação aceite e a unidade SI da grandeza do primeiro membro.","grupo":"fisica","fisica_tipo":"regime estacionário","fisica_foco":"T_2","explicacao":"T2 = T3 + q_total R3.","imagem":"imagens/fisica_interfaces_3_materiais.png","respostas":[],"respostas_multiplas":[],"campos_resposta":[],"fisica_formula_latex":"[[T_2|T₂|T2]]=T_3+q_{\\mathrm{total}}[[R₃|R_3|R3]]","fisica_unidades":["K","kelvin"],"fisica_nomes":["temperatura da interface 2","temperatura entre os materiais 2 e 3"]},{"id":"phy-interface-20261126-07","categoria":"Térmica — Materiais em série e interfaces","tipo":"fill","pergunta":"Interface 1: partindo do lado frio.\nIndique uma designação aceite e a unidade SI da grandeza do primeiro membro.","grupo":"fisica","fisica_tipo":"regime estacionário","fisica_foco":"T_1","explicacao":"T1 = T3 + q_total(R3 + R2).","imagem":"imagens/fisica_interfaces_3_materiais.png","respostas":[],"respostas_multiplas":[],"campos_resposta":[],"fisica_formula_latex":"[[T_1|T₁|T1]]=T_3+q_{\\mathrm{total}}([[R₃|R_3|R3]]+[[R₂|R_2|R2]])","fisica_unidades":["K","kelvin"],"fisica_nomes":["temperatura da interface 1","temperatura entre os materiais 1 e 2"]},{"id":"phy-interface-20261126-08","categoria":"Térmica — Materiais em série e interfaces","tipo":"fill","pergunta":"Três materiais em série: complete a igualdade em regime estacionário, sem perdas laterais.\nIndique uma designação aceite e a unidade SI da grandeza do primeiro membro.","grupo":"fisica","fisica_tipo":"regime estacionário","fisica_foco":"q_total","explicacao":"O fluxo de calor é igual em todas as camadas.","imagem":"imagens/fisica_interfaces_3_materiais.png","respostas":[],"respostas_multiplas":[],"campos_resposta":[],"fisica_formula_latex":"[[q_total|qtotal]]=q_1=q_2=[[q₃|q_3|q3]]","fisica_unidades":["W","watt","watts"],"fisica_nomes":["potência térmica total","fluxo de calor total"]},{"id":"phy-interface-20261126-09","categoria":"Térmica — Materiais em série e interfaces","tipo":"fill","pergunta":"Três materiais em série: complete a relação aditiva entre as três camadas.\nIndique uma designação aceite e a unidade SI da grandeza do primeiro membro.","grupo":"fisica","fisica_tipo":"regime estacionário","fisica_foco":"ΔT_total","explicacao":"A diferença de temperatura total é a soma das diferenças em cada camada.","imagem":"imagens/fisica_interfaces_3_materiais.png","respostas":[],"respostas_multiplas":[],"campos_resposta":[],"fisica_formula_latex":"[[ΔT_total|Delta T_total]]=\\Delta T_1+\\Delta T_2+[[ΔT_3|ΔT₃|Delta T3]]","fisica_unidades":["K","kelvin"],"fisica_nomes":["diferença de temperatura total"]}];
function mergePhysicsInterfaceQuestions(base){
 const ids=new Set(base.map(q=>String(q.id)));
 const added=PHYSICS_INTERFACE_QUESTIONS.filter(q=>!ids.has(q.id));
 base.push(...added.map(q=>JSON.parse(JSON.stringify(q))));
 return added.length;
}
function physicsInterfacesImportDone(){
 try{return localStorage.getItem(PHYSICS_INTERFACES_IMPORT_KEY)==='1';}catch{return false;}
}
function markPhysicsInterfacesImported(){
 try{localStorage.setItem(PHYSICS_INTERFACES_IMPORT_KEY,'1');}catch{}
}

const PHYSICS_ICE_IMPORT_KEY='codigoEstrada.physicsIceImport.20261127.v1';
const PHYSICS_ICE_QUESTIONS=[{"id":"phy-ice-20261127-01","categoria":"Térmica — Conservação de energia e fusão do gelo","tipo":"fill","pergunta":"Caixa isolante com gelo a 0 °C (à pressão atmosférica). Admita que todo o calor que entra é utilizado exclusivamente na fusão do gelo, sem outras trocas ou acumulação de energia.\nComplete a igualdade entre a energia que entra e a energia recebida.\nIndique uma designação aceite e a unidade SI da grandeza do primeiro membro.","grupo":"fisica","fisica_tipo":"derivada","fisica_foco":"ΔQ_caixa","explicacao":"Conservação da energia: o calor que atravessa a caixa é igual ao calor absorvido pelo gelo.","imagem":"imagens/fisica_conservacao_caixa_gelo.png","respostas":[],"respostas_multiplas":[],"campos_resposta":[],"fisica_formula_latex":"[[ΔQ_caixa|Delta Q_caixa]]= [[Q_gelo]]","fisica_unidades":["J","joule","joules"],"fisica_nomes":["quantidade de calor transferida para o interior da caixa","energia térmica recebida pela caixa"]},{"id":"phy-ice-20261127-02","categoria":"Térmica — Conservação de energia e fusão do gelo","tipo":"fill","pergunta":"Caixa isolante com gelo a 0 °C (à pressão atmosférica). Admita que todo o calor que entra é utilizado exclusivamente na fusão do gelo, sem outras trocas ou acumulação de energia.\nConsidere a potência térmica total constante durante o intervalo de tempo.\nIndique uma designação aceite e a unidade SI da grandeza do primeiro membro.","grupo":"fisica","fisica_tipo":"derivada","fisica_foco":"ΔQ_caixa","explicacao":"Multiplique a potência térmica total que atravessa a caixa pelo intervalo de tempo, admitindo potência constante.","imagem":"imagens/fisica_conservacao_caixa_gelo.png","respostas":[],"respostas_multiplas":[],"campos_resposta":[],"fisica_formula_latex":"[[ΔQ_caixa|Delta Q_caixa]]= [[q_caixa]]\\Delta t","fisica_unidades":["J","joule","joules"],"fisica_nomes":["quantidade de calor transferida para o interior da caixa","energia térmica recebida pela caixa"]},{"id":"phy-ice-20261127-03","categoria":"Térmica — Conservação de energia e fusão do gelo","tipo":"fill","pergunta":"Caixa isolante com gelo a 0 °C (à pressão atmosférica). Admita que todo o calor que entra é utilizado exclusivamente na fusão do gelo, sem outras trocas ou acumulação de energia.\nConsidere apenas a energia associada à mudança de estado físico.\nIndique uma designação aceite e a unidade SI da grandeza do primeiro membro.","grupo":"fisica","fisica_tipo":"derivada","fisica_foco":"Q_gelo","explicacao":"Durante a fusão, o calor absorvido é o produto da massa fundida pelo calor latente específico de fusão.","imagem":"imagens/fisica_conservacao_caixa_gelo.png","respostas":[],"respostas_multiplas":[],"campos_resposta":[],"fisica_formula_latex":"[[Q_gelo]]= [[m_gelo]]\\lambda_{\\mathrm{gelo}}","fisica_unidades":["J","joule","joules"],"fisica_nomes":["quantidade de calor absorvida pelo gelo","energia térmica absorvida pelo gelo"]},{"id":"phy-ice-20261127-04","categoria":"Térmica — Conservação de energia e fusão do gelo","tipo":"fill","pergunta":"Caixa isolante com gelo a 0 °C (à pressão atmosférica). Admita que todo o calor que entra é utilizado exclusivamente na fusão do gelo, sem outras trocas ou acumulação de energia.\nConsidere a potência térmica total constante durante a fusão.\nIndique uma designação aceite e a unidade SI da grandeza do primeiro membro.","grupo":"fisica","fisica_tipo":"derivada","fisica_foco":"m_gelo","explicacao":"Igualando a energia que entra na caixa à energia necessária à fusão: q_caixa Δt = m_gelo λ_gelo. Isole a massa.","imagem":"imagens/fisica_conservacao_caixa_gelo.png","respostas":[],"respostas_multiplas":[],"campos_resposta":[],"fisica_formula_latex":"[[m_gelo]]=\\frac{[[q_caixa]]\\Delta t}{[[λ_gelo|lambda gelo|lambda_gelo]]}","fisica_unidades":["kg","quilograma","quilogramas"],"fisica_nomes":["massa de gelo fundido","massa de gelo que derrete"]},{"id":"phy-ice-20261127-05","categoria":"Térmica — Conservação de energia e fusão do gelo","tipo":"fill","pergunta":"Caixa isolante com gelo a 0 °C (à pressão atmosférica). Admita que todo o calor que entra é utilizado exclusivamente na fusão do gelo, sem outras trocas ou acumulação de energia.\nConsidere a potência térmica total constante durante a fusão.\nIndique uma designação aceite e a unidade SI da grandeza do primeiro membro.","grupo":"fisica","fisica_tipo":"derivada","fisica_foco":"Δt","explicacao":"Para fundir a massa indicada, divida a energia de fusão pela potência térmica total constante.","imagem":"imagens/fisica_conservacao_caixa_gelo.png","respostas":[],"respostas_multiplas":[],"campos_resposta":[],"fisica_formula_latex":"[[Δt|Delta t]]=\\frac{[[m_gelo]]\\lambda_{\\mathrm{gelo}}}{[[q_caixa]]}","fisica_unidades":["s","segundo","segundos"],"fisica_nomes":["intervalo de tempo","tempo de fusão"]},{"id":"phy-ice-20261127-06","categoria":"Térmica — Conservação de energia e fusão do gelo","tipo":"fill","pergunta":"Caixa isolante com gelo a 0 °C (à pressão atmosférica). Admita que todo o calor que entra é utilizado exclusivamente na fusão do gelo, sem outras trocas ou acumulação de energia.\nConsidere a potência térmica total média durante o processo de fusão.\nIndique uma designação aceite e a unidade SI da grandeza do primeiro membro.","grupo":"fisica","fisica_tipo":"derivada","fisica_foco":"q_caixa","explicacao":"A potência térmica média que entra na caixa corresponde à energia de fusão dividida pelo intervalo de tempo.","imagem":"imagens/fisica_conservacao_caixa_gelo.png","respostas":[],"respostas_multiplas":[],"campos_resposta":[],"fisica_formula_latex":"[[q_caixa]]=\\frac{[[m_gelo]]\\lambda_{\\mathrm{gelo}}}{[[Δt|Delta t]]}","fisica_unidades":["W","watt","watts"],"fisica_nomes":["potência térmica total que entra na caixa","fluxo de calor total para o interior da caixa"]}];
function mergePhysicsIceQuestions(base){
 const ids=new Set(base.map(q=>String(q.id)));
 const added=PHYSICS_ICE_QUESTIONS.filter(q=>!ids.has(q.id));
 base.push(...added.map(q=>JSON.parse(JSON.stringify(q))));
 return added.length;
}
function physicsIceImportDone(){try{return localStorage.getItem(PHYSICS_ICE_IMPORT_KEY)==='1';}catch{return false;}}
function markPhysicsIceImported(){try{localStorage.setItem(PHYSICS_ICE_IMPORT_KEY,'1');}catch{}}


const PHYSICS_AREA_NORMALIZATION_IMPORT_KEY='codigoEstrada.physicsAreaNormalizationImport.20261127.v1';
const PHYSICS_AREA_NORMALIZATION_QUESTIONS=[{"id":"phy-area-norm-20261127-01","categoria":"Térmica — Área desconhecida e grandezas normalizadas","tipo":"fill","pergunta":"Quando o enunciado não fornece a área da parede, trabalhe com a resistência térmica normalizada pela área (área de referência de 1 m²).\nComplete a relação entre a resistência normalizada, a resistência térmica e a área.\nIndique uma designação aceite e a unidade SI da grandeza do primeiro membro.","grupo":"fisica","fisica_tipo":"derivada","fisica_foco":"R''","explicacao":"A resistência térmica normalizada pela área obtém-se por R'' = R A. Se a área não é conhecida, esta formulação evita a necessidade de A.","respostas":[],"respostas_multiplas":[],"campos_resposta":[],"fisica_formula_latex":"[[R''|Rpp|R areica|R por unidade de area]]=R A","fisica_unidades":["m²·K/W","m² K/W","m2K/W","metro quadrado kelvin por watt"],"fisica_nomes":["resistência térmica normalizada pela área","resistência térmica por unidade de área","resistência térmica areica"]},{"id":"phy-area-norm-20261127-02","categoria":"Térmica — Área desconhecida e grandezas normalizadas","tipo":"fill","pergunta":"Quando a área é desconhecida, a resistência térmica normalizada pela área de cada material pode ser calculada diretamente.\nIndique uma designação aceite e a unidade SI da grandeza do primeiro membro.","grupo":"fisica","fisica_tipo":"derivada","fisica_foco":"R''","explicacao":"Como R = Δx/(kA), ao multiplicar por A obtém-se R'' = Δx/k.","respostas":[],"respostas_multiplas":[],"campos_resposta":[],"fisica_formula_latex":"[[R''|Rpp|R areica|R por unidade de area]]=\\frac{[[Δx|Delta x]]}{[[k]]}","fisica_unidades":["m²·K/W","m² K/W","m2K/W","metro quadrado kelvin por watt"],"fisica_nomes":["resistência térmica normalizada pela área","resistência térmica por unidade de área","resistência térmica areica"]},{"id":"phy-area-norm-20261127-03","categoria":"Térmica — Área desconhecida e grandezas normalizadas","tipo":"fill","pergunta":"Para vários materiais em série e com a mesma área transversal, a resistência térmica equivalente normalizada pela área é a soma das resistências normalizadas de cada camada.\nIndique uma designação aceite e a unidade SI da grandeza do primeiro membro.","grupo":"fisica","fisica_tipo":"regime estacionário","fisica_foco":"R''_eq","explicacao":"Em série, as resistências normalizadas pela área somam-se diretamente.","respostas":[],"respostas_multiplas":[],"campos_resposta":[],"fisica_formula_latex":"[[R''_eq|Rpp_eq|R areica equivalente]]=R^{\\prime\\prime}_{1}+R^{\\prime\\prime}_{2}+\\cdots+R^{\\prime\\prime}_{n}","fisica_unidades":["m²·K/W","m² K/W","m2K/W","metro quadrado kelvin por watt"],"fisica_nomes":["resistência térmica equivalente normalizada pela área","resistência térmica equivalente por unidade de área"]},{"id":"phy-area-norm-20261127-04","categoria":"Térmica — Área desconhecida e grandezas normalizadas","tipo":"fill","pergunta":"Quando a área é desconhecida, também é útil trabalhar com a potência térmica por unidade de área.\nComplete a expressão da potência térmica areica em função da diferença de temperatura total e da resistência equivalente normalizada pela área.\nIndique uma designação aceite e a unidade SI da grandeza do primeiro membro.","grupo":"fisica","fisica_tipo":"regime estacionário","fisica_foco":"q''","explicacao":"A potência térmica por unidade de área é dada por q'' = ΔT_total / R''_eq.","respostas":[],"respostas_multiplas":[],"campos_resposta":[],"fisica_formula_latex":"[[q''|qpp|q areica]]=\\frac{[[ΔT_total|Delta T_total]]}{[[R''_eq|Rpp_eq]]}","fisica_unidades":["W/m²","W/m2","watt por metro quadrado"],"fisica_nomes":["potência térmica por unidade de área","fluxo de calor por unidade de área","potência térmica areica"]},{"id":"phy-area-norm-20261127-05","categoria":"Térmica — Área desconhecida e grandezas normalizadas","tipo":"fill","pergunta":"Se mais tarde conhecer a área, pode recuperar a resistência térmica comum a partir da resistência normalizada.\nIndique uma designação aceite e a unidade SI da grandeza do primeiro membro.","grupo":"fisica","fisica_tipo":"derivada","fisica_foco":"R","explicacao":"Da relação R'' = R A resulta R = R''/A.","respostas":[],"respostas_multiplas":[],"campos_resposta":[],"fisica_formula_latex":"[[R]]=\\frac{[[R''|Rpp]]}{[[A]]}","fisica_unidades":["K/W","K por W","kelvin por watt"],"fisica_nomes":["resistência térmica","resistência térmica total"]}];
function mergePhysicsAreaNormalizationQuestions(base){
 const ids=new Set(base.map(q=>String(q.id)));
 const added=PHYSICS_AREA_NORMALIZATION_QUESTIONS.filter(q=>!ids.has(q.id));
 base.push(...added.map(q=>JSON.parse(JSON.stringify(q))));
 return added.length;
}
function physicsAreaNormalizationImportDone(){try{return localStorage.getItem(PHYSICS_AREA_NORMALIZATION_IMPORT_KEY)==='1';}catch{return false;}}
function markPhysicsAreaNormalizationImported(){try{localStorage.setItem(PHYSICS_AREA_NORMALIZATION_IMPORT_KEY,'1');}catch{}}


// Reexecutar uma vez a importação após a correção de novembro de 2026.
// Os IDs das perguntas não mudam: preservar edições e progresso.
const PHYSICS_GRADIENT_IMPORT_KEY='codigoEstrada.physicsGradientImport.20261127.v3';
const PHYSICS_GRADIENT_QUESTIONS=[{"id":"phy-gradient-20261127-01","categoria":"Térmica — Condução térmica","tipo":"fill","pergunta":"Considere uma camada plana de material homogéneo, em regime estacionário unidimensional, com condutividade constante e sem geração interna de calor. Complete a expressão e indique uma designação aceite e a unidade SI da grandeza do primeiro membro.","grupo":"fisica","fisica_tipo":"derivada","fisica_foco":"g","explicacao":"O gradiente de temperatura indica a variação da temperatura por unidade de distância. Nesta expressão, g é o módulo do gradiente médio: g = |ΔT|/Δx, com Δx > 0. Para um perfil linear coincide com o módulo do gradiente local. A unidade SI é K/m.","imagem":"","respostas":[],"respostas_multiplas":[],"campos_resposta":[],"fisica_formula_latex":"[[g]]=\\frac{\\left|\\Delta T\\right|}{[[Δx|Delta x|\\Delta x]]}","fisica_unidades":["K/m","K·m⁻¹","K m^-1","K/m^1","kelvin por metro","kelvins por metro"],"fisica_nomes":["gradiente de temperatura","gradiente térmico","módulo do gradiente de temperatura","módulo do gradiente térmico","magnitude do gradiente de temperatura","módulo do gradiente médio de temperatura"]},{"id":"phy-gradient-20261127-02","categoria":"Térmica — Condução térmica","tipo":"fill","pergunta":"Considere uma camada plana de material homogéneo, em regime estacionário unidimensional, com condutividade constante e sem geração interna de calor. Complete a expressão e indique uma designação aceite e a unidade SI da grandeza do primeiro membro.","grupo":"fisica","fisica_tipo":"derivada","fisica_foco":"g","explicacao":"O módulo do quociente ΔT/Δx é igual a |ΔT|/Δx quando Δx > 0. Numa camada homogénea com perfil linear, coincide com o módulo do gradiente local. A unidade SI é K/m.","imagem":"","respostas":[],"respostas_multiplas":[],"campos_resposta":[],"fisica_formula_latex":"[[g]]=\\left|\\frac{[[ΔT|Delta T|\\Delta T]]}{\\Delta x}\\right|","fisica_unidades":["K/m","K·m⁻¹","K m^-1","K/m^1","kelvin por metro","kelvins por metro"],"fisica_nomes":["gradiente de temperatura","gradiente térmico","módulo do gradiente de temperatura","módulo do gradiente térmico","magnitude do gradiente de temperatura","módulo do gradiente médio de temperatura"]},{"id":"phy-gradient-20261127-03","categoria":"Térmica — Condução térmica","tipo":"fill","pergunta":"Considere uma camada plana de material homogéneo, em regime estacionário unidimensional, com condutividade constante e sem geração interna de calor. Complete a expressão e indique uma designação aceite e a unidade SI da grandeza do primeiro membro.","grupo":"fisica","fisica_tipo":"derivada","fisica_foco":"g","explicacao":"Da lei de Fourier para condução unidimensional resulta |q| = k A g. Isolando g, obtém-se g = |q|/(kA), com k > 0 e A > 0. A unidade é W/[(W/(m·K))·m²] = K/m. q é a potência térmica, em W, e não a densidade de fluxo térmico.","imagem":"","respostas":[],"respostas_multiplas":[],"campos_resposta":[],"fisica_formula_latex":"[[g]]=\\frac{\\left|[[q]]\\right|}{[[k]][[A]]}","fisica_unidades":["K/m","K·m⁻¹","K m^-1","K/m^1","kelvin por metro","kelvins por metro"],"fisica_nomes":["gradiente de temperatura","gradiente térmico","módulo do gradiente de temperatura","módulo do gradiente térmico","magnitude do gradiente de temperatura","módulo do gradiente médio de temperatura"]}];
function mergePhysicsGradientQuestions(base){
 const ids=new Set(base.map(q=>String(q.id)));
 const added=PHYSICS_GRADIENT_QUESTIONS.filter(q=>!ids.has(q.id));
 base.push(...added.map(q=>JSON.parse(JSON.stringify(q))));
 return added.length;
}
function physicsGradientImportDone(){try{return localStorage.getItem(PHYSICS_GRADIENT_IMPORT_KEY)==='1';}catch{return false;}}
function markPhysicsGradientImported(){try{localStorage.setItem(PHYSICS_GRADIENT_IMPORT_KEY,'1');}catch{}}


const PHYSICS_EXPONENT_IMPORT_KEY='codigoEstrada.physicsExponentsImport.20261127.v1';
const PHYSICS_EXPONENT_QUESTIONS=[{"id":"phy-exponents-20261127-01","categoria":"Matemática aplicada à Física — Exponenciação e unidades","tipo":"fill","pergunta":"Escreva a unidade que fica no denominador.","grupo":"fisica","fisica_tipo":"matemática","fisica_foco":"","explicacao":"m⁻¹ = 1/m. Um expoente negativo indica o inverso da base.","imagem":"","respostas":[],"respostas_multiplas":[],"campos_resposta":[],"fisica_formula_latex":"\\mathrm{m}^{-1}=\\frac{1}{[[m]]}","fisica_unidades":[],"fisica_nomes":[]},{"id":"phy-exponents-20261127-02","categoria":"Matemática aplicada à Física — Exponenciação e unidades","tipo":"fill","pergunta":"Converta a potência negativa numa fração.","grupo":"fisica","fisica_tipo":"matemática","fisica_foco":"","explicacao":"K⁻¹ = 1/K.","imagem":"","respostas":[],"respostas_multiplas":[],"campos_resposta":[],"fisica_formula_latex":"\\mathrm{K}^{-1}=\\frac{1}{[[K]]}","fisica_unidades":[],"fisica_nomes":[]},{"id":"phy-exponents-20261127-03","categoria":"Matemática aplicada à Física — Exponenciação e unidades","tipo":"fill","pergunta":"Escreva a expressão da esquerda como uma única fração.","grupo":"fisica","fisica_tipo":"matemática","fisica_foco":"","explicacao":"W·m⁻¹·K⁻¹ = W/(m·K), unidade da condutividade térmica.","imagem":"","respostas":[],"respostas_multiplas":[],"campos_resposta":[],"fisica_formula_latex":"\\mathrm{W}\\cdot\\mathrm{m}^{-1}\\cdot\\mathrm{K}^{-1}=\\frac{[[W]]}{[[m]]\\cdot[[K]]}","fisica_unidades":[],"fisica_nomes":[]},{"id":"phy-exponents-20261127-04","categoria":"Matemática aplicada à Física — Exponenciação e unidades","tipo":"fill","pergunta":"Passe os fatores do denominador para o numerador, usando potências.","grupo":"fisica","fisica_tipo":"matemática","fisica_foco":"","explicacao":"Cada fator do denominador passa para o numerador com expoente −1.","imagem":"","respostas":[],"respostas_multiplas":[],"campos_resposta":[],"fisica_formula_latex":"\\frac{\\mathrm{W}}{\\mathrm{m}\\cdot\\mathrm{K}}=\\mathrm{W}\\cdot\\mathrm{m}^{[[-1]]}\\cdot\\mathrm{K}^{[[-1]]}","fisica_unidades":[],"fisica_nomes":[]},{"id":"phy-exponents-20261127-05","categoria":"Matemática aplicada à Física — Exponenciação e unidades","tipo":"fill","pergunta":"Converta a potência negativa numa fração.","grupo":"fisica","fisica_tipo":"matemática","fisica_foco":"","explicacao":"m⁻² = 1/m². O expoente no denominador é positivo.","imagem":"","respostas":[],"respostas_multiplas":[],"campos_resposta":[],"fisica_formula_latex":"\\mathrm{m}^{-2}=\\frac{1}{\\mathrm{m}^{[[2]]}}","fisica_unidades":[],"fisica_nomes":[]},{"id":"phy-exponents-20261127-06","categoria":"Matemática aplicada à Física — Exponenciação e unidades","tipo":"fill","pergunta":"Escreva a fração como uma potência.","grupo":"fisica","fisica_tipo":"matemática","fisica_foco":"","explicacao":"1/K⁴ = K⁻⁴.","imagem":"","respostas":[],"respostas_multiplas":[],"campos_resposta":[],"fisica_formula_latex":"\\frac{1}{\\mathrm{K}^{4}}=\\mathrm{K}^{[[-4]]}","fisica_unidades":[],"fisica_nomes":[]},{"id":"phy-exponents-20261127-07","categoria":"Matemática aplicada à Física — Exponenciação e unidades","tipo":"fill","pergunta":"Escreva como uma única fração.","grupo":"fisica","fisica_tipo":"matemática","fisica_foco":"","explicacao":"J·kg⁻¹·K⁻¹ = J/(kg·K), unidade do calor específico.","imagem":"","respostas":[],"respostas_multiplas":[],"campos_resposta":[],"fisica_formula_latex":"\\mathrm{J}\\cdot\\mathrm{kg}^{-1}\\cdot\\mathrm{K}^{-1}=\\frac{[[J]]}{[[kg]]\\cdot[[K]]}","fisica_unidades":[],"fisica_nomes":[]},{"id":"phy-exponents-20261127-08","categoria":"Matemática aplicada à Física — Exponenciação e unidades","tipo":"fill","pergunta":"Converta os fatores do denominador em potências no numerador.","grupo":"fisica","fisica_tipo":"matemática","fisica_foco":"","explicacao":"W/(m²·K⁴) = W·m⁻²·K⁻⁴, unidade da constante de Stefan-Boltzmann.","imagem":"","respostas":[],"respostas_multiplas":[],"campos_resposta":[],"fisica_formula_latex":"\\frac{\\mathrm{W}}{\\mathrm{m}^{2}\\cdot\\mathrm{K}^{4}}=\\mathrm{W}\\cdot\\mathrm{m}^{[[-2]]}\\cdot\\mathrm{K}^{[[-4]]}","fisica_unidades":[],"fisica_nomes":[]},{"id":"phy-exponents-20261127-09","categoria":"Matemática aplicada à Física — Exponenciação e unidades","tipo":"fill","pergunta":"Escreva a expressão como uma fração.","grupo":"fisica","fisica_tipo":"matemática","fisica_foco":"","explicacao":"m²·K·W⁻¹ = m²·K/W, unidade da resistência térmica normalizada pela área.","imagem":"","respostas":[],"respostas_multiplas":[],"campos_resposta":[],"fisica_formula_latex":"\\mathrm{m}^{2}\\cdot\\mathrm{K}\\cdot\\mathrm{W}^{-1}=\\frac{\\mathrm{m}^{2}\\cdot\\mathrm{K}}{[[W]]}","fisica_unidades":[],"fisica_nomes":[]},{"id":"phy-exponents-20261127-10","categoria":"Matemática aplicada à Física — Exponenciação e unidades","tipo":"fill","pergunta":"Multiplique as potências de igual base.","grupo":"fisica","fisica_tipo":"matemática","fisica_foco":"","explicacao":"Somam-se os expoentes: 3 + 2 = 5.","imagem":"","respostas":[],"respostas_multiplas":[],"campos_resposta":[],"fisica_formula_latex":"x^{3}\\cdot x^{2}=x^{[[5]]}","fisica_unidades":[],"fisica_nomes":[]},{"id":"phy-exponents-20261127-11","categoria":"Matemática aplicada à Física — Exponenciação e unidades","tipo":"fill","pergunta":"Divida as potências de igual base, para x diferente de zero.","grupo":"fisica","fisica_tipo":"matemática","fisica_foco":"","explicacao":"Subtraem-se os expoentes: 2 − 5 = −3.","imagem":"","respostas":[],"respostas_multiplas":[],"campos_resposta":[],"fisica_formula_latex":"\\frac{x^{2}}{x^{5}}=x^{[[-3]]}","fisica_unidades":[],"fisica_nomes":[]},{"id":"phy-exponents-20261127-12","categoria":"Matemática aplicada à Física — Exponenciação e unidades","tipo":"fill","pergunta":"Simplifique a potência de uma potência.","grupo":"fisica","fisica_tipo":"matemática","fisica_foco":"","explicacao":"Multiplicam-se os expoentes: 2 × 3 = 6.","imagem":"","respostas":[],"respostas_multiplas":[],"campos_resposta":[],"fisica_formula_latex":"\\left(x^{2}\\right)^{3}=x^{[[6]]}","fisica_unidades":[],"fisica_nomes":[]},{"id":"phy-exponents-20261127-13","categoria":"Matemática aplicada à Física — Exponenciação e unidades","tipo":"fill","pergunta":"Considere x diferente de zero. Complete a igualdade.","grupo":"fisica","fisica_tipo":"matemática","fisica_foco":"","explicacao":"Uma base não nula elevada a zero é igual a 1.","imagem":"","respostas":[],"respostas_multiplas":[],"campos_resposta":[],"fisica_formula_latex":"x^{0}=[[1]]","fisica_unidades":[],"fisica_nomes":[]},{"id":"phy-exponents-20261127-14","categoria":"Matemática aplicada à Física — Exponenciação e unidades","tipo":"fill","pergunta":"Escreva a fração como uma potência de base dez.","grupo":"fisica","fisica_tipo":"matemática","fisica_foco":"","explicacao":"1/1000 = 10⁻³.","imagem":"","respostas":[],"respostas_multiplas":[],"campos_resposta":[],"fisica_formula_latex":"\\frac{1}{10^{3}}=10^{[[-3]]}","fisica_unidades":[],"fisica_nomes":[]}];
function mergePhysicsExponentQuestions(base){
 const ids=new Set(base.map(q=>String(q.id)));
 const added=PHYSICS_EXPONENT_QUESTIONS.filter(q=>!ids.has(q.id));
 base.push(...added.map(q=>JSON.parse(JSON.stringify(q))));
 return added.length;
}
function physicsExponentImportDone(){try{return localStorage.getItem(PHYSICS_EXPONENT_IMPORT_KEY)==='1';}catch{return false;}}
function markPhysicsExponentImported(){try{localStorage.setItem(PHYSICS_EXPONENT_IMPORT_KEY,'1');}catch{}}

const PHYSICS_SCIENTIFIC_IMPORT_KEY='codigoEstrada.physicsScientificCopperImport.20261127.v1';
const PHYSICS_SCIENTIFIC_QUESTIONS=[{"id":"phy-scientific-copper-20261127-01","categoria":"Matemática aplicada à Física — Exponenciação e unidades","tipo":"fill","grupo":"fisica","fisica_tipo":"matemática","fisica_foco":"","pergunta":"Resistência térmica do cobre — operações com potências de base 10.\nA expressão inicial e os coeficientes decimais são fornecidos. Complete os 10 expoentes e os dois sinais das operações nas etapas seguintes, pela ordem de leitura (de cima para baixo, da esquerda para a direita). Não é necessário indicar a unidade SI.","explicacao":"Na divisão, 0 − (−4) = 4. O quociente 0,03/3609 é aproximadamente 8,312552 × 10⁻⁶. Na multiplicação, −6 + 4 = −2. O resultado é aproximadamente 8,312552 × 10⁻² K/W.","imagem":"","respostas":[],"respostas_multiplas":[],"campos_resposta":[],"fisica_formula_latex":"\\begin{aligned}\nR_{\\mathrm{Cu}}&=\\frac{0{,}03}{3609\\times10^{-4}}\\\\[6pt]\n&=\\frac{0{,}03\\times10^{[[0]]}}{3609\\times10^{[[-4]]}}\\\\[6pt]\n&=\\frac{0{,}03}{3609}\\times10^{[[0]][[-]]([[-4]])}\\\\[6pt]\n&=\\frac{0{,}03}{3609}\\times10^{[[4]]}\\\\[6pt]\n&\\approx 8{,}312552\\times10^{[[-6]]}\\times10^{[[4]]}\\\\[6pt]\n&\\approx 8{,}312552\\times10^{[[-6]][[+]][[4]]}\\\\[6pt]\n&\\approx 8{,}312552\\times10^{[[-2]]}\n\\end{aligned}","fisica_unidades":[],"fisica_nomes":[]}];
function mergePhysicsScientificQuestions(base){
 const ids=new Set(base.map(q=>String(q.id)));
 const added=PHYSICS_SCIENTIFIC_QUESTIONS.filter(q=>!ids.has(q.id));
 base.push(...added.map(q=>JSON.parse(JSON.stringify(q))));
 return added.length;
}
function physicsScientificImportDone(){try{return localStorage.getItem(PHYSICS_SCIENTIFIC_IMPORT_KEY)==='1';}catch{return false;}}
function markPhysicsScientificImported(){try{localStorage.setItem(PHYSICS_SCIENTIFIC_IMPORT_KEY,'1');}catch{}}




const PHYSICS_WALL_DIM_IMPORT_KEY='codigoEstrada.physicsWallDimensionsImport.20261128.v2';
const PHYSICS_WALL_DIM_QUESTIONS=[{"id":"phy-wall-dimensions-20261128-01","categoria":"Térmica — Parede plana: dimensões, área e fluxo","tipo":"fill","grupo":"fisica","fisica_tipo":"geometria","fisica_foco":"","pergunta":"Observe a figura e identifique as quatro grandezas assinaladas. A seta indica o sentido do fluxo de calor.\n\nX1 = [[1]]\nX2 = [[2]]\nX3 = [[3]]\nX4 = [[4]]\n\n**Ordem das dimensões:** largura × altura × espessura.\nIndique a sequência correspondente, utilizando X1, X2, X3 ou X4:\n[[5]] × [[6]] × [[7]]","explicacao":"X1: altura (H); X2: largura (L); X3: espessura total (Δx_total); X4: área frontal de transferência de calor (A = L × H). A seta representa a potência térmica q. Na convenção pedida, largura × altura × espessura = L × H × Δx_total = X2 × X1 × X3.","imagem":"imagens/fisica_parede_plana_x1_x4.png","respostas":[["altura","altura da parede","H"],["largura","largura da parede","L"],["espessura","espessura total","espessura da parede","Δx","Δx_total","Delta x total","Delta x"],["área frontal","área da face frontal","área de transferência","área de transferência de calor","área perpendicular ao fluxo de calor","área","A"],["X2"],["X1"],["X3"]],"respostas_multiplas":[],"campos_resposta":[{"modo":"single","respostas":["altura","altura da parede","H"]},{"modo":"single","respostas":["largura","largura da parede","L"]},{"modo":"single","respostas":["espessura","espessura total","espessura da parede","Δx","Δx_total","Delta x total","Delta x"]},{"modo":"single","respostas":["área frontal","área da face frontal","área de transferência","área de transferência de calor","área perpendicular ao fluxo de calor","área","A"]},{"modo":"single","respostas":["X2"]},{"modo":"single","respostas":["X1"]},{"modo":"single","respostas":["X3"]}],"fisica_exige_nome":false,"fisica_exige_unidade":false}];
function mergePhysicsWallDimQuestions(base){
 let changed=0;
 for(const seed of PHYSICS_WALL_DIM_QUESTIONS){
   const index=base.findIndex(q=>String(q.id)===seed.id);
   if(index<0){base.push(JSON.parse(JSON.stringify(seed)));changed++;continue;}
   const previous=base[index];
   // Atualiza apenas a versão antiga do exercício; mantém o ID e categoria.
   if(previous.imagem==='imagens/fisica_parede_plana_incognitas.png'||/X5\s*=\s*\[\[5\]\]/.test(previous.pergunta||'')){
     base[index]={...previous,...JSON.parse(JSON.stringify(seed)),categoria:previous.categoria||seed.categoria};changed++;
   }
 }
 return changed;
}
function physicsWallDimImportDone(){try{return localStorage.getItem(PHYSICS_WALL_DIM_IMPORT_KEY)==='1';}catch{return false;}}
function markPhysicsWallDimImported(){try{localStorage.setItem(PHYSICS_WALL_DIM_IMPORT_KEY,'1');}catch{}}

const PHYSICS_ADD_SUB_IMPORT_KEY='codigoEstrada.physicsAddSubImport.20261127.v1';
const PHYSICS_ADD_SUB_QUESTIONS=[{"id": "phy-exponents-add-sub-20261127-01", "categoria": "Matemática aplicada à Física — Exponenciação e unidades", "tipo": "fill", "grupo": "fisica", "fisica_tipo": "matemática", "fisica_foco": "", "pergunta": "Adição e subtração de números em notação científica com o mesmo expoente. Complete os seis espaços: os expoentes e o sinal que relaciona os coeficientes em cada operação.", "explicacao": "Quando as potências de 10 têm o mesmo expoente n, somam-se ou subtraem-se os coeficientes e mantém-se 10 elevado a n. Se os expoentes forem diferentes, igualam-se primeiro. Se necessário, normaliza-se o resultado para obter notação científica.", "imagem": "", "respostas": [], "respostas_multiplas": [], "campos_resposta": [], "fisica_formula_latex": "a\\times10^n+b\\times10^{[[n]]}=(a[[+]]b)\\times10^{[[n]]}\n\na\\times10^n-b\\times10^{[[n]]}=(a[[-|−]]b)\\times10^{[[n]]}", "fisica_unidades": [], "fisica_nomes": [], "fisica_exige_nome": false, "fisica_exige_unidade": false}];
function mergePhysicsAddSubQuestions(base){
 const ids=new Set(base.map(q=>String(q.id)));
 const added=PHYSICS_ADD_SUB_QUESTIONS.filter(q=>!ids.has(q.id));
 base.push(...added.map(q=>JSON.parse(JSON.stringify(q))));return added.length;
}
function physicsAddSubImportDone(){try{return localStorage.getItem(PHYSICS_ADD_SUB_IMPORT_KEY)==='1';}catch{return false;}}
function markPhysicsAddSubImported(){try{localStorage.setItem(PHYSICS_ADD_SUB_IMPORT_KEY,'1');}catch{}}

const PHYSICS_METRIC_TABLE_IMPORT_KEY='codigoEstrada.physicsMetricLengthTableImport.20261130.v1';
const PHYSICS_METRIC_TABLE_QUESTION={"id":"phy-metric-length-table-20261130-01","categoria":"Conversões — Múltiplos e submúltiplos do metro","tipo":"fill","grupo":"fisica","fisica_tipo":"conversão","fisica_foco":"","pergunta":"****Múltiplos e submúltiplos do metro****\nComplete a tabela, da maior para a menor unidade de comprimento, tendo apenas o metro como referência. Use potências de base 10 relativas ao metro (por exemplo, 10^0).\n{{tbl64:eyJoZWFkZXJzIjpbIk3Dumx0aXBsbyIsIk5vbWUiLCJTw61tYm9sbyJdLCJyb3dMYWJlbHMiOmZhbHNlLCJyb3dzIjpbeyJuYW1lIjoiIiwiY2VsbHMiOlsiW1sxXV0iLCJbWzJdXSIsIltbM11dIl19LHsibmFtZSI6IiIsImNlbGxzIjpbIltbNF1dIiwiW1s1XV0iLCJbWzZdXSJdfSx7Im5hbWUiOiIiLCJjZWxscyI6WyJbWzddXSIsIltbOF1dIiwiW1s5XV0iXX0seyJuYW1lIjoiIiwiY2VsbHMiOlsiMTDigbAiLCJtZXRybyIsIm0iXX0seyJuYW1lIjoiIiwiY2VsbHMiOlsiW1sxMF1dIiwiW1sxMV1dIiwiW1sxMl1dIl19LHsibmFtZSI6IiIsImNlbGxzIjpbIltbMTNdXSIsIltbMTRdXSIsIltbMTVdXSJdfSx7Im5hbWUiOiIiLCJjZWxscyI6WyJbWzE2XV0iLCJbWzE3XV0iLCJbWzE4XV0iXX0seyJuYW1lIjoiIiwiY2VsbHMiOlsiW1sxOV1dIiwiW1syMF1dIiwiW1syMV1dIl19LHsibmFtZSI6IiIsImNlbGxzIjpbIltbMjJdXSIsIltbMjNdXSIsIltbMjRdXSJdfV19}}","explicacao":"Cada potência indica o fator de conversão para metros. As linhas estão ordenadas por tamanho decrescente. Para os expoentes pode usar a notação 10^n ou os caracteres sobrescritos. µm e μm representam o micrómetro; um é aceite como alternativa de teclado.","imagem":"","respostas":[["10³","10^3"],["quilómetro"],["km"],["10²","10^2"],["hectómetro"],["hm"],["10¹","10^1"],["decâmetro"],["dam"],["10⁻¹","10^-1"],["decímetro"],["dm"],["10⁻²","10^-2"],["centímetro"],["cm"],["10⁻³","10^-3"],["milímetro"],["mm"],["10⁻⁶","10^-6"],["micrómetro"],["µm","μm","um"],["10⁻⁹","10^-9"],["nanómetro"],["nm"]],"respostas_multiplas":[],"campos_resposta":[{"modo":"single","respostas":["10³","10^3"]},{"modo":"single","respostas":["quilómetro"]},{"modo":"single","respostas":["km"]},{"modo":"single","respostas":["10²","10^2"]},{"modo":"single","respostas":["hectómetro"]},{"modo":"single","respostas":["hm"]},{"modo":"single","respostas":["10¹","10^1"]},{"modo":"single","respostas":["decâmetro"]},{"modo":"single","respostas":["dam"]},{"modo":"single","respostas":["10⁻¹","10^-1"]},{"modo":"single","respostas":["decímetro"]},{"modo":"single","respostas":["dm"]},{"modo":"single","respostas":["10⁻²","10^-2"]},{"modo":"single","respostas":["centímetro"]},{"modo":"single","respostas":["cm"]},{"modo":"single","respostas":["10⁻³","10^-3"]},{"modo":"single","respostas":["milímetro"]},{"modo":"single","respostas":["mm"]},{"modo":"single","respostas":["10⁻⁶","10^-6"]},{"modo":"single","respostas":["micrómetro"]},{"modo":"single","respostas":["µm","μm","um"]},{"modo":"single","respostas":["10⁻⁹","10^-9"]},{"modo":"single","respostas":["nanómetro"]},{"modo":"single","respostas":["nm"]}],"fisica_exige_nome":false,"fisica_exige_unidade":false,"fisica_nomes":[],"fisica_unidades":[]};
function mergePhysicsMetricTable(base){
 if(base.some(q=>String(q.id)===PHYSICS_METRIC_TABLE_QUESTION.id))return 0;
 base.push(JSON.parse(JSON.stringify(PHYSICS_METRIC_TABLE_QUESTION)));return 1;
}
function physicsMetricTableImportDone(){try{return localStorage.getItem(PHYSICS_METRIC_TABLE_IMPORT_KEY)==='1';}catch{return false;}}
function markPhysicsMetricTableImported(){try{localStorage.setItem(PHYSICS_METRIC_TABLE_IMPORT_KEY,'1');}catch{}}

async function fetchQuestions(){
 const url = IS_ADMIN ? '/api/questions' : `data/perguntas.json?v=${Date.now()}`;
 const r=await fetch(url,{cache:'no-store'});
 const raw=await readDurableStore('questions',r);
 const base=unpackPhysicsChapterCatalogue(raw);
 // O ficheiro existente é a fonte de verdade. Não reintroduzir perguntas de
 // versões antigas que o utilizador possa ter eliminado ou personalizado.
 if(raw.some(q=>q.id===PHYSICS_CHAPTER_META_ID&&q.grupo==='__metadata__'))return base;
 const existingPhysics=base.some(q=>q.grupo==='fisica');

 // Primeira instalação da área de croata: só importa a lista inicial se
 // ainda não existir nenhuma pergunta com grupo="croata".
 if(!base.some(q=>(q.grupo||'')==='croata')){
   try{
     const seedResponse=await fetch(`data/croata.json?v=${Date.now()}`,{cache:'no-store'});
     if(seedResponse.ok){
       const seed=await seedResponse.json();
       const ids=new Set(base.map(q=>String(q.id)));
       seed.forEach(q=>{if(!ids.has(String(q.id)))base.push(q)});
       if(IS_ADMIN)window.__croatianSeedJustImported=true;
     }
   }catch{}
 }

 // Primeira instalação da área de Física.
 const hadPhysics=existingPhysics;
 if(!hadPhysics){
   try{
     const seedResponse=await fetch(`data/fisica.json?v=${Date.now()}`,{cache:'no-store'});
     if(seedResponse.ok){
       const seed=await seedResponse.json();
       const ids=new Set(base.map(q=>String(q.id)));
       seed.forEach(q=>{if(!ids.has(String(q.id)))base.push(q)});
       if(IS_ADMIN)window.__physicsSeedJustImported=true;
     }
   }catch{}
 }

 // Importação de conteúdo de exemplo apenas numa primeira instalação de Física.
 if(hadPhysics)return base;
 // Atualização incremental para instalações de Física já existentes.
 // No site público, o banco publicado é a fonte de verdade; numa instalação
 // inicial sem perguntas de Física, também disponibilizamos estas perguntas.
 if(IS_ADMIN && !physicsInterfacesImportDone()){
   const added=mergePhysicsInterfaceQuestions(base);
   if(added)window.__physicsInterfacesNeedSave=true;
   else markPhysicsInterfacesImported();
 }else if(!IS_ADMIN && !hadPhysics){
   mergePhysicsInterfaceQuestions(base);
 }
 if(IS_ADMIN && !physicsIceImportDone()){
   if(mergePhysicsIceQuestions(base))window.__physicsIceNeedSave=true;
   else markPhysicsIceImported();
 }else if(!IS_ADMIN && !hadPhysics){
   mergePhysicsIceQuestions(base);
 }
 if(IS_ADMIN && !physicsAreaNormalizationImportDone()){
   if(mergePhysicsAreaNormalizationQuestions(base))window.__physicsAreaNormalizationNeedSave=true;
   else markPhysicsAreaNormalizationImported();
 }else if(!IS_ADMIN && !hadPhysics){
   mergePhysicsAreaNormalizationQuestions(base);
 }
 if(IS_ADMIN && !physicsGradientImportDone()){
   if(mergePhysicsGradientQuestions(base))window.__physicsGradientNeedSave=true;
   else markPhysicsGradientImported();
 }else if(!IS_ADMIN && !hadPhysics){
   mergePhysicsGradientQuestions(base);
 }
 if(IS_ADMIN && !physicsExponentImportDone()){
   if(mergePhysicsExponentQuestions(base))window.__physicsExponentNeedSave=true;
   else markPhysicsExponentImported();
 }else if(!IS_ADMIN && !hadPhysics){
   mergePhysicsExponentQuestions(base);
 }
 if(IS_ADMIN && !physicsScientificImportDone()){
   if(mergePhysicsScientificQuestions(base))window.__physicsScientificNeedSave=true;
   else markPhysicsScientificImported();
 }else if(!IS_ADMIN && !hadPhysics){
   mergePhysicsScientificQuestions(base);
 }
 if(IS_ADMIN && !physicsAddSubImportDone()){
   if(mergePhysicsAddSubQuestions(base))window.__physicsAddSubNeedSave=true;
   else markPhysicsAddSubImported();
 }else if(!IS_ADMIN && !hadPhysics){mergePhysicsAddSubQuestions(base);}
 if(IS_ADMIN && !physicsWallDimImportDone()){
   if(mergePhysicsWallDimQuestions(base))window.__physicsWallDimNeedSave=true;
   else markPhysicsWallDimImported();
 }else if(!IS_ADMIN && !hadPhysics){mergePhysicsWallDimQuestions(base);}
 if(IS_ADMIN && !physicsMetricTableImportDone()){
   if(mergePhysicsMetricTable(base))window.__physicsMetricTableNeedSave=true;
   else markPhysicsMetricTableImported();
 }else if(!IS_ADMIN && !hadPhysics){mergePhysicsMetricTable(base);}
 return base;
}
async function persistQuestions(nextQuestions=questions,chapterCatalogue=physicsChapterCatalogue,explicitDeletes=[]){
 await writeDurableStore('questions',packPhysicsChapterCatalogue(nextQuestions,chapterCatalogue),explicitDeletes);
 invalidateAnswerWordVocabulary();
}
async function loadQuestions(){
 questionsLoading=true;
 if(IS_ADMIN){durableStores.questions.revision=null;durableStores.questions.rows=null;}
 try{
   questions=await fetchQuestions();
   invalidateAnswerWordVocabulary();

   // Compatibilidade: perguntas antigas sem "grupo" são consideradas teóricas.
   let physicsFormulaUpgraded=false;
   questions.forEach(q=>{
     if(!q.grupo) q.grupo='teoria';
     if(ensurePhysicsFormulaMetadata(q))physicsFormulaUpgraded=true;
   });

   if(IS_ADMIN && (window.__croatianSeedJustImported||window.__physicsSeedJustImported||window.__physicsInterfacesNeedSave||window.__physicsIceNeedSave||window.__physicsAreaNormalizationNeedSave||window.__physicsGradientNeedSave||window.__physicsExponentNeedSave||window.__physicsScientificNeedSave||window.__physicsAddSubNeedSave||window.__physicsWallDimNeedSave||window.__physicsMetricTableNeedSave||physicsFormulaUpgraded)){
     await persistQuestions();
     window.__croatianSeedJustImported=false;
     window.__physicsSeedJustImported=false;
     if(window.__physicsInterfacesNeedSave){markPhysicsInterfacesImported();window.__physicsInterfacesNeedSave=false;}
     if(window.__physicsIceNeedSave){markPhysicsIceImported();window.__physicsIceNeedSave=false;}
     if(window.__physicsAreaNormalizationNeedSave){markPhysicsAreaNormalizationImported();window.__physicsAreaNormalizationNeedSave=false;}
     if(window.__physicsGradientNeedSave){markPhysicsGradientImported();window.__physicsGradientNeedSave=false;}
     if(window.__physicsExponentNeedSave){markPhysicsExponentImported();window.__physicsExponentNeedSave=false;}
     if(window.__physicsScientificNeedSave){markPhysicsScientificImported();window.__physicsScientificNeedSave=false;}
     if(window.__physicsAddSubNeedSave){markPhysicsAddSubImported();window.__physicsAddSubNeedSave=false;}
     if(window.__physicsWallDimNeedSave){markPhysicsWallDimImported();window.__physicsWallDimNeedSave=false;}
     if(window.__physicsMetricTableNeedSave){markPhysicsMetricTableImported();window.__physicsMetricTableNeedSave=false;}
   }

   loadTrainingProgress();
   loadCroatianProgress();
   loadPhysicsProgress();
   loadTrainingCategoryFilters();
   loadCategoryGameSelections();
   pruneTrainingProgress();

   const theory=filteredTheoryQuestions();
   const practice=filteredPracticeQuestions();

   // O progresso é reconstruído por ID. Editar texto, resposta, imagem,
   // categoria ou explicação não altera o estado da pergunta.
   trainingPendingIds=theory
     .filter(q=>!isQuestionMastered(q.id))
     .map(q=>q.id);

   correct=theory.filter(q=>isQuestionMastered(q.id)).length;
   answered=persistedTrainingStats.theoryAnswered;

   practicePendingIds=practice
     .filter(q=>!isQuestionMastered(q.id))
     .map(q=>q.id);

   practiceCorrect=practice.filter(q=>isQuestionMastered(q.id)).length;
   practiceAnswered=persistedTrainingStats.practiceAnswered;

   // Se a pergunta que estava no ecrã deixou de existir ou mudou de área,
   // deixa de ser "atual", mas o restante progresso mantém-se.
   if(!theory.some(q=>q.id===currentTrainingId)) currentTrainingId=null;
   if(!practice.some(q=>q.id===currentPracticeId)) currentPracticeId=null;

   document.getElementById('total').textContent=theory.length;
   document.getElementById('correct').textContent=correct;
   document.getElementById('answered').textContent=answered;

   document.getElementById('practiceTotal').textContent=practice.length;
   document.getElementById('practiceCorrect').textContent=practiceCorrect;
   document.getElementById('practiceAnswered').textContent=practiceAnswered;

   renderVisibleQuestionBank();
   updateCroatianStats();
   updatePhysicsStats();
   renderPhysicsTrainingCategories();
   syncQuestionCategorySuggestions();
   if(document.getElementById('physicsTraining')?.classList.contains('active'))ensurePhysicsTraining();
   renderCategoryGameSelection();
   installCategoryGameInputUX();

   // No treino teórico, continua apenas com o que ainda falta dominar.
   if(trainingPendingIds.length){
     nextTrainingQuestion(true);
   }else{
     currentTrainingId=null;
     nextTrainingQuestion(true);
   }

   // A prática não é reiniciada. Ao abrir a aba, retoma só as pendentes.
   renderPracticeIdle();
 }catch(e){
   document.getElementById('quiz').innerHTML=`<div class="card feedback bad" style="display:block">${esc(e.message)}</div>`;
   document.getElementById('practiceQuiz').innerHTML=`<div class="card feedback bad" style="display:block">${esc(e.message)}</div>`;
   const ph=document.getElementById('physicsQuiz');if(ph)ph.innerHTML=`<div class="card feedback bad" style="display:block">${esc(e.message)}</div>`;
   if(IS_ADMIN){durableStores.questions.revision=null;durableStores.questions.rows=null;const status=document.getElementById('modeStatus');if(status)status.textContent=e.message;}
 }finally{questionsLoading=false;updatePendingDraftButton();}
}
function theoryQuestions(){
 return questions.filter(q=>(q.grupo||'teoria')==='teoria');
}
function practiceQuestions(){
 return questions.filter(q=>(q.grupo||'teoria')==='pratica');
}
function croatianQuestions(){
 return questions.filter(q=>(q.grupo||'')==='croata');
}


function encodeTableData(data){
 try{
   return btoa(unescape(encodeURIComponent(JSON.stringify(data))));
 }catch{
   return '';
 }
}

function decodeTableData(encoded){
 try{
   return JSON.parse(decodeURIComponent(escape(atob(encoded))));
 }catch{
   return null;
 }
}

function trainingFieldMarkup(pos,question){
 const field=question?.campos_resposta?.[pos];

 if(field?.modo==='set'){
   const values=field.respostas||[];
   return `<span class="multi-train-slot" data-set-pos="${pos}" data-used="">
     <span class="multi-train-counter" data-set-counter="${pos}">0/${values.length}</span>
     <input class="multi-train-input" data-set-input="${pos}" placeholder="escreva uma resposta">
     <button class="multi-train-submit" data-set-submit="${pos}" type="button">OK</button>
     <span class="multi-train-accepted" data-set-accepted="${pos}"></span>
   </span>`;
 }

 const accepted=(field?.respostas||question?.respostas?.[pos]||[]).map(x=>String(x||''));
 const longest=accepted.reduce((max,v)=>Math.max(max,v.length),0);
 const chars=Math.max(4,Math.min(34,longest||8));

 return `<span class="train-fill-slot">
   <input class="train-fill-input" data-pos="${pos}" placeholder="escreva a resposta" style="--answer-chars:${chars}">
   <button type="button"
           class="secondary train-fill-verify"
           data-verify-pos="${pos}"
           title="Verificar esta resposta"
           style="width:auto;min-width:34px;padding:6px 9px;margin-left:4px;border-radius:8px;">✓</button>
 </span>`;
}

function formatTableCellContent(raw,fillInputs,question){return formatQuestionText(raw,fillInputs,question);}

function renderQuestionTable(data,fillInputs,question){
 if(!data||!Array.isArray(data.headers)||!Array.isArray(data.rows))return '';

 const headers=data.headers||[];
 const rowLabels=!!data.rowLabels;

 const headCells=headers.map(h=>`<th>${esc(h||'')}</th>`).join('');
 const topLeft=rowLabels?'<th class="question-table-rowname"></th>':'';

 const body=data.rows.map(row=>{
   const name=rowLabels?`<th class="question-table-rowname">${esc(row.name||'')}</th>`:'';
   const cells=(row.cells||[]).map(cell=>
     `<td>${formatTableCellContent(cell,fillInputs,question)}</td>`
   ).join('');
   return `<tr>${name}${cells}</tr>`;
 }).join('');

 return `<div class="question-table-scroll">
   <table class="question-table">
     <thead><tr>${topLeft}${headCells}</tr></thead>
     <tbody>${body}</tbody>
   </table>
 </div>`;
}


function clearSelectedEditorTable(){
 if(selectedEditorTable){
   selectedEditorTable.classList.remove('editor-table-selected');
 }
 selectedEditorTable=null;
}

function selectEditorTable(wrap){
 clearSelectedEditorTable();
 if(!wrap)return;
 selectedEditorTable=wrap;
 wrap.classList.add('editor-table-selected');
}

function cloneSelectedEditorTableData(){
 if(!selectedEditorTable)return null;
 const data=collectEditorTableData(selectedEditorTable,function walk(node){
   if(node.nodeType===Node.TEXT_NODE)return node.nodeValue||'';
   if(node.nodeType!==Node.ELEMENT_NODE)return '';
   if(node.matches('.fill-slot,[data-multi-slot]'))return '[[]]';
   if(node.matches('[data-editor-image],img')){const src=node.tagName==='IMG'?node.getAttribute('src'):editorImagePath(node);if(!src)throw new Error('Imagem sem referência.');return `{{img:${src}}}`;}
   if(node.matches('[data-editor-bold]'))return serializeVisualBold(node,walk);
   if(node.matches('[data-editor-separator],hr'))return '\n---\n';
   if(node.tagName==='BR')return '\n';
   return [...node.childNodes].map(walk).join('');
 });
 return JSON.parse(JSON.stringify(data));
}
function copySelectedEditorTableToClipboard(){
 if(!selectedEditorTable)return false;
 copiedEditorTableData=cloneSelectedEditorTableData();
 try{navigator.clipboard?.writeText(`{{tbl64:${encodeTableData(copiedEditorTableData)}}}`);}catch{}
 return true;
}

function pasteCopiedEditorTable(){
 if(!copiedEditorTableData)return false;
 pushFillUndoState?.();
 insertTableAtCaret(JSON.parse(JSON.stringify(copiedEditorTableData)));
 return true;
}

function createEditorTableNode(data={}){
 const headers=Array.isArray(data.headers)&&data.headers.length
   ? data.headers
   : ['Coluna 1','Coluna 2'];

 const rows=Array.isArray(data.rows)&&data.rows.length
   ? data.rows
   : [{name:'',cells:headers.map(()=> '')}];

 const rowLabels=!!data.rowLabels;

 const wrap=document.createElement('div');
 wrap.className='editor-table-wrap';
 wrap.contentEditable='false';
 wrap.setAttribute('data-editor-table','1');

 const controls=document.createElement('div');
 controls.className='editor-table-controls';

 const title=document.createElement('span');
 title.className='editor-table-badge';
 title.textContent='TABELA';

 const remove=document.createElement('button');
 remove.type='button';
 remove.className='editor-table-remove';
 remove.setAttribute('data-remove-editor-table','1');
 remove.title='Remover tabela';
 remove.textContent='×';

 controls.appendChild(title);
 controls.appendChild(remove);

 const scroll=document.createElement('div');
 scroll.className='editor-table-scroll';

 const table=document.createElement('table');
 table.className='editor-question-table';
 table.setAttribute('data-row-labels',rowLabels?'1':'0');

 const thead=document.createElement('thead');
 const hr=document.createElement('tr');

 if(rowLabels){
   const corner=document.createElement('th');
   corner.className='editor-table-corner';
   corner.textContent='';
   hr.appendChild(corner);
 }

 headers.forEach((value,i)=>{
   const th=document.createElement('th');
   const cell=document.createElement('div');
   cell.className='editor-table-cell editor-table-header-cell';
   cell.contentEditable='true';
   cell.setAttribute('data-table-header',String(i));
   cell.textContent=value||`Coluna ${i+1}`;
   th.appendChild(cell);
   hr.appendChild(th);
 });

 thead.appendChild(hr);
 table.appendChild(thead);

 const tbody=document.createElement('tbody');

 rows.forEach((row,rIndex)=>{
   const tr=document.createElement('tr');

   if(rowLabels){
     const th=document.createElement('th');
     const name=document.createElement('div');
     name.className='editor-table-cell editor-table-rowname-cell';
     name.contentEditable='true';
     name.setAttribute('data-table-row-name',String(rIndex));
     name.textContent=row.name||`Linha ${rIndex+1}`;
     th.appendChild(name);
     tr.appendChild(th);
   }

   headers.forEach((_,cIndex)=>{
     const td=document.createElement('td');
     const cell=document.createElement('div');
     cell.className='editor-table-cell editor-table-body-cell';
     cell.contentEditable='true';
     cell.setAttribute('data-table-cell',`${rIndex}:${cIndex}`);

     const raw=row.cells?.[cIndex]||'';
     appendVisualInline(cell,raw,window.__loadingTableAnswers||[]);

     td.appendChild(cell);
     tr.appendChild(td);
   });

   tbody.appendChild(tr);
 });

 table.appendChild(tbody);
 scroll.appendChild(table);

 wrap.appendChild(controls);
 wrap.appendChild(scroll);
 return wrap;
}

function collectEditorTableData(wrap,walkFn){
 const headers=[...wrap.querySelectorAll('[data-table-header]')]
   .map(el=>el.textContent.trim());

 const rowLabels=wrap.querySelector('table')?.getAttribute('data-row-labels')==='1';
 const rows=[];

 wrap.querySelectorAll('tbody tr').forEach((tr,rIndex)=>{
   const rowName=rowLabels
     ? tr.querySelector('[data-table-row-name]')?.textContent.trim()||''
     : '';

   const cells=[...tr.querySelectorAll('[data-table-cell]')].map(cell=>{
     let raw='';
     cell.childNodes.forEach(child=>raw+=walkFn(child));
     return raw.replace(/\n+$/g,'').trim();
   });

   rows.push({name:rowName,cells});
 });

 return {headers,rowLabels,rows};
}

function insertTableAtCaret(data){
 const tableNode=createEditorTableNode(data);
 insertEditorNodeAtCaret(tableNode);
 requestAnimationFrame(()=>{
   tableNode.querySelector('[data-table-header]')?.focus();
 });
}

function formatQuestionText(raw, fillInputs=false, question=null){
 let text=String(raw??'');
 const slots=[];
 const multiSlots=[];
 const images=[];
 const tables=[];

 text=text.replace(/\{\{tbl64:([A-Za-z0-9+/=]+)\}\}/g,(m,encoded)=>{
   const token=`@@INLINE_TABLE_${tables.length}@@`;
   const data=decodeTableData(encoded);
   tables.push(renderQuestionTable(data,fillInputs,question));
   return token;
 });

 // Imagens incorporadas no enunciado.
 text=text.replace(/\[\[\[(\d+)\]\]\]/g,(m,n)=>{
   const pos=Number(n)-1;
   const token=`@@MULTI_SLOT_${multiSlots.length}@@`;
   const values=question?.respostas_multiplas?.[pos]||[];
   const total=values.length;
   multiSlots.push(`<span class="multi-train-slot" data-multi-pos="${pos}">
     <span class="multi-train-counter" data-multi-counter="${pos}">0/${total}</span>
     <input class="multi-train-input" data-multi-input="${pos}" placeholder="escreva uma resposta">
     <button class="multi-train-submit" data-multi-submit="${pos}" type="button">OK</button>
     <span class="multi-train-accepted" data-multi-accepted="${pos}"></span>
   </span>`);
   return token;
 });

 text=text.replace(/\{\{img:([^}]+)\}\}/gi,(m,src)=>{
   const token=`@@INLINE_IMAGE_${images.length}@@`;
   images.push(`<span class="question-inline-image"><img data-image-zoom="1" tabindex="0" role="button" title="Ampliar imagem" aria-label="Ampliar imagem do enunciado" src="${esc(String(src||'').trim())}" alt="Imagem do enunciado"></span>`);
   return token;
 });

 if(fillInputs){
   text=text.replace(/\[\[(\d+)\]\]/g,(m,n)=>{
     const pos=Number(n)-1;
     const token=`@@FILL_SLOT_${slots.length}@@`;
     const field=question?.campos_resposta?.[pos];

     slots.push(trainingFieldMarkup(pos,question));
     return token;
   });
 }else{
   text=text.replace(/\[\[(\d+)\]\]/g,'____');
 }

 if(fillInputs){
   text=text
     .replace(/\s*\n\s*(?=@@FILL_SLOT_\d+@@)/g,' ')
     .replace(/(@@FILL_SLOT_\d+@@)\s*\n\s*/g,'$1 ');
 }

 let h=esc(text);
 h=h.replace(/(?<!\*)\*\*\*\*(?!\*)([^\r\n]+?)(?<!\*)\*\*\*\*(?!\*)|(?<!\*)\*\*(?!\*)([^*\r\n]+?)\*\*(?!\*)/g,(_,heavy,soft)=>`<strong class="question-bold-${heavy!==undefined?'heavy':'soft'}">${heavy??soft}</strong>`);
 h=h.split(/\r?\n/).map(line=>line.trim()==='---'?'<hr class="question-separator">':line).join('<br>');

 slots.forEach((slot,i)=>{h=h.replace(`@@FILL_SLOT_${i}@@`,()=>slot);});
 multiSlots.forEach((slot,i)=>{h=h.replace(`@@MULTI_SLOT_${i}@@`,()=>slot);});
 images.forEach((img,i)=>{h=h.replace(`@@INLINE_IMAGE_${i}@@`,()=>img);});
 tables.forEach((tbl,i)=>{h=h.replace(`@@INLINE_TABLE_${i}@@`,()=>tbl);});
 return h;
}
function promptHTML(q){return formatQuestionText(q.pergunta,q.tipo==='fill',q);}

function randomPendingId(){
 if(!trainingPendingIds.length) return null;
 let candidates=trainingPendingIds;
 if(trainingPendingIds.length>1 && previousTrainingId){
   const filtered=trainingPendingIds.filter(id=>id!==previousTrainingId);
   if(filtered.length) candidates=filtered;
 }
 const chosen=candidates[Math.floor(Math.random()*candidates.length)];
 const pos=trainingPendingIds.indexOf(chosen);
 if(pos>=0) trainingPendingIds.splice(pos,1);
 return chosen;
}

function nextTrainingQuestion(initial=false){
 const pool=filteredTheoryQuestions();
 if(!pool.length){
   const hasFilter=selectedCategoriesForMode('theory').length>0;
   document.getElementById('quiz').innerHTML=hasFilter
     ? '<div class="card small">Não existem perguntas teóricas nas categorias selecionadas. Remova um filtro ou escolha outra categoria.</div>'
     : '<div class="card small">Ainda não existem perguntas na base de dados.</div>';
   return;
 }
 if(!trainingPendingIds.length){
   currentTrainingId=null;
   document.getElementById('quiz').innerHTML=`
     <div class="card">
       <span class="tag">Treino concluído</span>
       <div class="q" style="margin-top:12px"><strong>🎉 Acertou todas as ${pool.length} perguntas.</strong></div>
       <div class="small" style="margin-top:8px">Foram necessárias ${answered} tentativa${answered===1?'':'s'}.</div>
       <div class="actions" style="margin-top:14px"><button class="primary" onclick="restartTraining()">Começar novo treino</button></div>
     </div>`;
   return;
 }
 currentTrainingId=randomPendingId();
 renderQuiz();
}

function restartTraining(){
 const theoryIds=filteredTheoryQuestions().map(q=>q.id);
 resetProgressForQuestionIds(theoryIds);

 persistedTrainingStats.theoryAnswered=0;
 saveTrainingProgress();

 correct=0;
 answered=0;
 trainingPendingIds=[...theoryIds];
 currentTrainingId=null;
 previousTrainingId=null;

 document.getElementById('correct').textContent='0';
 document.getElementById('answered').textContent='0';
 nextTrainingQuestion(true);
}

function currentTrainingQuestion(){
 return filteredTheoryQuestions().find(q=>q.id===currentTrainingId) || null;
}

function shuffledChoiceOrder(q){
 const order=(q.opcoes||[]).map((_,i)=>i);
 for(let i=order.length-1;i>0;i--){
   const j=Math.floor(Math.random()*(i+1));
   [order[i],order[j]]=[order[j],order[i]];
 }
 return order;
}

function renderQuiz(){
 const q=currentTrainingQuestion();
 if(!q){ nextTrainingQuestion(); return; }
 const i=questions.findIndex(x=>x.id===q.id);
 let controls='';
 if(q.tipo==='fill') controls=`<div class="actions"><button class="primary" onclick="checkFill(${i})">Corrigir resposta</button><button type="button" class="secondary" onclick="checkFill(${i},true)">Não quero responder</button><span class="small" data-answer-completion-message role="status" aria-live="polite"></span></div>`;
 if(q.tipo==='choice'){
   currentChoiceOrder=shuffledChoiceOrder(q);
   controls=currentChoiceOrder.map((originalIndex,displayIndex)=>`<button class="choice" data-original-index="${originalIndex}" onclick="checkChoice(${i},${originalIndex},this)">${String.fromCharCode(65+displayIndex)}. ${esc(q.opcoes[originalIndex])}</button>`).join('');
 }else{
   currentChoiceOrder=[];
 }
 if(q.tipo==='correct'){
   controls=`<div id="yn${i}" class="actions"><button class="secondary" onclick="correctStep(${i},true,this)">Sim, está certa</button><button class="secondary" onclick="correctStep(${i},false,this)">Não, está errada</button></div>
   <div id="fix${i}" class="ans hidden">Altere <strong>${esc(q.palavra_errada||'')}</strong> para <input id="fixInput${i}" class="blank" value="${esc(q.palavra_errada||'')}"> <button class="primary" onclick="finishCorrection(${i})">Validar</button></div>`;
 }
 const mastered=correct;
 const remaining=filteredTheoryQuestions().length-mastered;
 document.getElementById('quiz').innerHTML=`
   <div class="card" id="q${i}" data-done="0">
     <div class="toolbar" style="margin-bottom:10px">
       <span class="tag">${esc(q.categoria)}</span>
       <span class="pill">Faltam dominar: ${remaining}</span>
     </div>
     ${q.imagem?`<div class="img"><img data-image-zoom="1" tabindex="0" role="button" title="Ampliar imagem" aria-label="Ampliar imagem do enunciado" src="${esc(q.imagem)}" alt="Imagem da questão"></div>`:''}
     <div class="q">${promptHTML(q)}</div>
     ${controls}
     <div id="fb${i}" class="feedback"></div>
     <div id="next${i}" class="actions hidden" style="margin-top:12px"><button class="primary" onclick="nextTrainingQuestion()">Próxima pergunta →</button></div>
   </div>`;
 setTimeout(()=>{
   const c=document.getElementById('q'+i);
   initMultiRuntime(c);
   bindSetFieldRuntime(c,false);
   bindImmediateFillValidation(c,i,false);
 },0);
}

function registerAttempt(i,ok){
 const c=document.getElementById('q'+i);
 if(!c || c.dataset.done==='1') return false;

 c.dataset.done='1';
 answered++;
 persistedTrainingStats.theoryAnswered=answered;

 if(ok){
   if(!isQuestionMastered(currentTrainingId)){
     setQuestionMastered(currentTrainingId,true);
     correct++;
   }
 }else{
   // Uma pergunta falhada permanece não dominada e volta à fila.
   setQuestionMastered(currentTrainingId,false);
   if(currentTrainingId && !trainingPendingIds.includes(currentTrainingId)){
     trainingPendingIds.push(currentTrainingId);
   }
 }

 saveTrainingProgress();

 previousTrainingId=currentTrainingId;
 document.getElementById('correct').textContent=correct;
 document.getElementById('answered').textContent=answered;

 const next=document.getElementById('next'+i);
 if(next){
   next.classList.remove('hidden');
   const btn=next.querySelector('button');
   if(btn)btn.disabled=false;
 }
 return true;
}

function correctAnswerHTML(q){
 if(q.tipo==='fill'){
   const fields=(q.campos_resposta||[]).length
     ? q.campos_resposta.map((c,i)=>{
         if(c.modo==='set'){
           return `<div style="margin-top:6px"><strong>Campo ${i+1} — conjunto:</strong>${multiSlotCorrectHTML(c.respostas||[])}</div>`;
         }
         return `<div><strong>Campo ${i+1}:</strong> ${esc((c.respostas||[])[0]||'')}</div>`;
       }).join('')
     : (q.respostas||[]).map((a,i)=>`<div><strong>Campo ${i+1}:</strong> ${esc((a||[])[0]||'')}</div>`).join('');
   return fields;
 }
 if(q.tipo==='choice'){
   const idx=Number(q.resposta_correta||0);
   const displayIndex=currentChoiceOrder.indexOf(idx);
   const letter=displayIndex>=0?String.fromCharCode(65+displayIndex):'';
   return `<div>${letter?`<strong>${letter}.</strong> `:''}${esc(q.opcoes?.[idx]||'')}</div>`;
 }
 if(q.tipo==='correct'){
   if(q.frase_correta) return '<div><strong>A frase está correta.</strong></div>';
   return `<div>Substituir <strong>${esc(q.palavra_errada||'')}</strong> por <strong>${esc(q.palavra_correta||'')}</strong>.</div>`;
 }
 return '';
}

function feedback(i,ok,text){
 const f=document.getElementById('fb'+i);
 const q=questions[i];
 f.className='feedback '+(ok?'ok':'bad');
 if(ok){
   f.innerHTML='✅ Correto. '+esc(text||'');
 }else if(q.tipo==='fill'){
   f.innerHTML=`❌ Incorreto.${text?` ${esc(text)}`:''}
     <div style="margin-top:8px"><strong>Os campos a vermelho mostram a resposta correta.</strong></div>
     <div style="margin-top:8px"><strong>Esta pergunta voltará a aparecer mais tarde.</strong></div>`;
 }else{
   f.innerHTML=`❌ Incorreto.${text?` ${esc(text)}`:''}
     <div class="correct-answer-reveal">
       <div class="correct-answer-title">Resposta correta</div>
       <div class="correct-answer-value">${correctAnswerHTML(q)}</div>
     </div>
     <div style="margin-top:8px"><strong>Esta pergunta voltará a aparecer mais tarde.</strong></div>`;
 }
}


function submitUnorderedAnswer(i){
 const q=questions[i];
 const card=document.getElementById('q'+i);
 const box=document.getElementById('unorderedBox'+i);
 const input=document.getElementById('unorderedInput'+i);
 if(!q||!card||!box||!input||card.dataset.done==='1')return;

 const value=input.value.trim();
 if(!value)return;

 const used=(box.dataset.used||'')
   .split(',')
   .filter(Boolean)
   .map(Number);

 // Se a resposta já foi dada antes, não falha nem soma novamente.
 const duplicateIndex=(q.respostas_lista||[]).findIndex((accepted,idx)=>
   used.includes(idx) && (accepted||[]).map(normAnswer).includes(normAnswer(value))
 );
 if(duplicateIndex>=0){
   input.value='';
   input.placeholder='Essa resposta já foi indicada';
   input.classList.add('unordered-duplicate');
   setTimeout(()=>input.classList.remove('unordered-duplicate'),700);
   return;
 }

 const matched=unorderedMatchedIndex(q,value,used);

 // Qualquer resposta incorreta termina imediatamente esta tentativa.
 if(matched<0){
   input.classList.add('unordered-wrong');
   input.disabled=true;
   box.querySelectorAll('button').forEach(b=>b.disabled=true);
   if(registerAttempt(i,false))feedback(i,false,q.explicacao);
   return;
 }

 used.push(matched);
 box.dataset.used=used.join(',');

 const acceptedHost=document.getElementById('unorderedAccepted'+i);
 if(acceptedHost){
   const chip=document.createElement('span');
   chip.className='unordered-accepted-chip';
   chip.textContent=(q.respostas_lista[matched]||[])[0]||value;
   acceptedHost.appendChild(chip);
 }

 const total=(q.respostas_lista||[]).length;
 document.getElementById('unorderedCount'+i).textContent=`${used.length}/${total}`;
 input.value='';
 input.placeholder='Escreva outra resposta';

 if(used.length>=total){
   input.disabled=true;
   box.querySelectorAll('button').forEach(b=>b.disabled=true);
   if(registerAttempt(i,true))feedback(i,true,q.explicacao);
 }
}



function getSetFieldValues(q,pos){
 const field=q.campos_resposta?.[pos];
 if(field?.modo==='set')return field.respostas||[];
 return [];
}


function revealMissingSetAnswers(slot,values,usedIndexes){
 if(!slot)return;

 const used=new Set((usedIndexes||[]).map(Number));
 const host=slot.querySelector('[data-set-accepted]');
 if(!host)return;

 values.forEach((value,idx)=>{
   if(used.has(idx))return;

   const chip=document.createElement('span');
   chip.className='multi-train-chip multi-train-missing';
   chip.textContent=value;
   host.appendChild(chip);
 });
}

function submitSetFieldAnswer(i,pos,isPractice=false){
 const card=document.getElementById((isPractice?'pq':'q')+i);
 const q=questions[i];
 if(!card||!q||card.dataset.done==='1')return;

 const slot=card.querySelector(`[data-set-pos="${pos}"]`);
 const input=slot?.querySelector('[data-set-input]');
 if(!slot||!input||input.disabled)return;

 const value=input.value.trim();
 if(!value)return;

 const values=getSetFieldValues(q,pos);
 const used=(slot.dataset.used||'').split(',').filter(Boolean).map(Number);

 const duplicate=values.findIndex((v,idx)=>used.includes(idx)&&normAnswer(v)===normAnswer(value));
 if(duplicate>=0){
   input.value='';
   input.placeholder='Resposta já indicada';
   return;
 }

 const matched=values.findIndex((v,idx)=>!used.includes(idx)&&normAnswer(v)===normAnswer(value));

 if(matched<0){
   input.classList.add('multi-train-wrong');

   // Revela também todos os restantes campos da pergunta.
   revealAllRemainingFillAnswers(card,q);

   lockFillQuestion(card);

   if(isPractice){
     if(registerPracticeAttempt(i,false))practiceFeedback(i,false,q.explicacao);
   }else{
     if(registerAttempt(i,false))feedback(i,false,q.explicacao);
   }
   return;
 }

 used.push(matched);
 slot.dataset.used=used.join(',');

 const accepted=slot.querySelector('[data-set-accepted]');
 if(accepted){
   const chip=document.createElement('span');
   chip.className='multi-train-chip';
   chip.textContent=values[matched];
   accepted.appendChild(chip);
 }

 const counter=slot.querySelector('[data-set-counter]');
 if(counter)counter.textContent=`${used.length}/${values.length}`;
 input.value='';

 if(used.length===values.length){
   input.disabled=true;
   slot.querySelector('[data-set-submit]')?.setAttribute('disabled','disabled');
 }

 const hasNormal=card.querySelector('[data-pos]');
 const allSets=[...card.querySelectorAll('[data-set-pos]')].every(s=>{
   const p=Number(s.dataset.setPos);
   return (s.dataset.used||'').split(',').filter(Boolean).length===getSetFieldValues(q,p).length;
 });

 if(allSets){
   maybeFinishFillQuestion(i,isPractice);
 }
}

function bindSetFieldRuntime(card,isPractice=false){
 if(!card)return;
 card.querySelectorAll('[data-set-pos]').forEach(slot=>{
   const pos=Number(slot.dataset.setPos);
   const input=slot.querySelector('[data-set-input]');
   const btn=slot.querySelector('[data-set-submit]');

   if(input&&!input.dataset.bound){
     input.dataset.bound='1';
     input.addEventListener('keydown',e=>{
       if(e.key==='Enter'){
         e.preventDefault();
         const qi=Number(card.id.replace(isPractice?/^pq/:/^q/,''));
         submitSetFieldAnswer(qi,pos,isPractice);
       }
     });
   }
   if(btn&&!btn.dataset.bound){
     btn.dataset.bound='1';
     btn.addEventListener('click',()=>{
       const qi=Number(card.id.replace(isPractice?/^pq/:/^q/,''));
       submitSetFieldAnswer(qi,pos,isPractice);
     });
   }
 });
}

function getMultiSlotValues(q,pos){
 return q.respostas_multiplas?.[pos]||[];
}

function initMultiRuntime(card){
 if(!card)return;
 card.querySelectorAll('[data-multi-pos]').forEach(slot=>{
   if(!slot.dataset.used)slot.dataset.used='';
   const input=slot.querySelector('[data-multi-input]');
   const btn=slot.querySelector('[data-multi-submit]');
   const pos=Number(slot.dataset.multiPos);
   if(input&&!input.dataset.bound){
     input.dataset.bound='1';
     input.addEventListener('keydown',e=>{
       if(e.key==='Enter'){
         e.preventDefault();
         const qi=Number(card.id.replace(/^q/,''));
         submitMultiSlotAnswer(qi,pos,false);
       }
     });
   }
   if(btn&&!btn.dataset.bound){
     btn.dataset.bound='1';
     btn.addEventListener('click',()=>{
       const qi=Number(card.id.replace(/^q/,''));
       submitMultiSlotAnswer(qi,pos,false);
     });
   }
 });
}

function allFillAndMultiAnsweredCorrect(card,q){
 const normalInputs=[...card.querySelectorAll('[data-pos]')];
 const normalOk=normalInputs.every(inp=>{
   const pos=Number(inp.dataset.pos);
   const accepted=(q.respostas?.[pos]||[]).map(normAnswer);
   return accepted.includes(normAnswer(inp.value));
 });
 const multiOk=[...card.querySelectorAll('[data-multi-pos]')].every(slot=>{
   const pos=Number(slot.dataset.multiPos);
   const total=getMultiSlotValues(q,pos).length;
   const used=(slot.dataset.used||'').split(',').filter(Boolean).length;
   return used===total;
 });
 return normalOk&&multiOk;
}

// A submissão global verifica primeiro a presença das respostas, sem as avaliar.
function answerCompletionMessage(card,message){
 const host=card?.querySelector('[data-answer-completion-message]');
 if(host)host.textContent=message;
}
function trainingLegacyFieldsComplete(card,q){
 return [...card.querySelectorAll('[data-multi-pos]')].every(slot=>{
   const total=getMultiSlotValues(q,Number(slot.dataset.multiPos)).length;
   const used=new Set((slot.dataset.used||'').split(',').filter(Boolean).map(Number));
   return total>0&&used.size===total;
 });
}
function allTrainingFillEntriesPresent(card,q){
 const missing=[...card.querySelectorAll('input[data-pos]')].filter(input=>input.dataset.validated!=='1'&&!input.value.trim());
 const incompleteSets=!setFieldsComplete(card,q)||!trainingLegacyFieldsComplete(card,q);
 if(missing.length||incompleteSets){
   answerCompletionMessage(card,missing.length?'Preencha todos os espaços antes de corrigir a resposta.':'Complete os conjuntos de respostas (confirme cada elemento com OK) antes de corrigir.');
   return false;
 }
 answerCompletionMessage(card,'');
 return true;
}

function lockFillQuestion(card){
 if(!card)return;
 answerCompletionMessage(card,'');

 // Bloqueia apenas elementos de resposta.
 // O botão "Próxima pergunta" tem de continuar utilizável.
 card.querySelectorAll('input').forEach(el=>{
   el.disabled=true;
 });

 card.querySelectorAll('button').forEach(btn=>{
   const isNavigation=
     btn.closest('[id^="next"]') ||
     btn.closest('[id^="pnext"]') ||
     /próxima pergunta/i.test(btn.textContent||'');

   if(!isNavigation){
     btn.disabled=true;
   }
 });
}

function submitMultiSlotAnswer(i,pos,isPractice=false){
 const prefix=isPractice?'pq':'q';
 const card=document.getElementById(prefix+i);
 const q=questions[i];
 if(!card||!q||card.dataset.done==='1')return;

 const slot=card.querySelector(`[data-multi-pos="${pos}"]`);
 const input=slot?.querySelector('[data-multi-input]');
 if(!slot||!input||input.disabled)return;

 const value=input.value.trim();
 if(!value)return;

 const values=getMultiSlotValues(q,pos);
 const used=(slot.dataset.used||'').split(',').filter(Boolean).map(Number);

 const duplicate=values.findIndex((v,idx)=>used.includes(idx)&&normAnswer(v)===normAnswer(value));
 if(duplicate>=0){
   input.value='';
   input.placeholder='Resposta já indicada';
   return;
 }

 const matched=values.findIndex((v,idx)=>!used.includes(idx)&&normAnswer(v)===normAnswer(value));

 if(matched<0){
   input.classList.add('multi-train-wrong');
   revealAllRemainingFillAnswers(card,q);
   lockFillQuestion(card);
   if(isPractice){
     if(registerPracticeAttempt(i,false))practiceFeedback(i,false,q.explicacao);
   }else{
     if(registerAttempt(i,false))feedback(i,false,q.explicacao);
   }
   return;
 }

 used.push(matched);
 slot.dataset.used=used.join(',');

 const accepted=slot.querySelector('[data-multi-accepted]');
 if(accepted){
   const chip=document.createElement('span');
   chip.className='multi-train-chip';
   chip.textContent=values[matched];
   accepted.appendChild(chip);
 }

 const counter=slot.querySelector('[data-multi-counter]');
 if(counter)counter.textContent=`${used.length}/${values.length}`;
 input.value='';

 if(used.length===values.length){
   input.disabled=true;
   slot.querySelector('[data-multi-submit]')?.setAttribute('disabled','disabled');
 }

 // If this question has only multi fields, completion can be automatic.
 const hasNormal=card.querySelector('[data-pos]');
 if(!hasNormal && allFillAndMultiAnsweredCorrect(card,q) && setFieldsComplete(card,q)){
   lockFillQuestion(card);
   if(isPractice){
     if(registerPracticeAttempt(i,true))practiceFeedback(i,true,q.explicacao);
   }else{
     if(registerAttempt(i,true))feedback(i,true,q.explicacao);
   }
 }
}

function initPracticeMultiRuntime(card){
 if(!card)return;
 card.querySelectorAll('[data-multi-pos]').forEach(slot=>{
   if(!slot.dataset.used)slot.dataset.used='';
   const input=slot.querySelector('[data-multi-input]');
   const btn=slot.querySelector('[data-multi-submit]');
   const pos=Number(slot.dataset.multiPos);
   if(input&&!input.dataset.bound){
     input.dataset.bound='1';
     input.addEventListener('keydown',e=>{
       if(e.key==='Enter'){
         e.preventDefault();
         const qi=Number(card.id.replace(/^pq/,''));
         submitMultiSlotAnswer(qi,pos,true);
       }
     });
   }
   if(btn&&!btn.dataset.bound){
     btn.dataset.bound='1';
     btn.addEventListener('click',()=>{
       const qi=Number(card.id.replace(/^pq/,''));
       submitMultiSlotAnswer(qi,pos,true);
     });
   }
 });
}


function normalFillFieldsComplete(card,q){
 const inputs=[...card.querySelectorAll('[data-pos]')];
 if(!inputs.length)return true;

 return inputs.every(inp=>{
   if(inp.dataset.validated!=='1')return false;
   const pos=Number(inp.dataset.pos);
   const field=q.campos_resposta?.[pos];
   const accepted=(field?.modo==='single' ? field.respostas : q.respostas?.[pos]) || [];
   return accepted.map(normAnswer).includes(normAnswer(inp.dataset.originalValue ?? inp.value));
 });
}

function setFieldsComplete(card,q){
 const slots=[...card.querySelectorAll('[data-set-pos]')];
 if(!slots.length)return true;

 return slots.every(slot=>{
   const pos=Number(slot.dataset.setPos);
   const total=getSetFieldValues(q,pos).length;
   const used=(slot.dataset.used||'').split(',').filter(Boolean).length;
   return total>0 && used===total;
 });
}

function maybeFinishFillQuestion(i,isPractice=false){
 const card=document.getElementById((isPractice?'pq':'q')+i);
 const q=questions[i];
 if(!card||!q||card.dataset.done==='1')return;

 if(normalFillFieldsComplete(card,q) && setFieldsComplete(card,q) && trainingLegacyFieldsComplete(card,q)){
   lockFillQuestion(card);

   if(isPractice){
     if(registerPracticeAttempt(i,true))practiceFeedback(i,true,q.explicacao);
   }else{
     if(registerAttempt(i,true))feedback(i,true,q.explicacao);
   }
 }
}


function revealMissingLegacyMultiAnswers(slot,values,usedIndexes){
 if(!slot || slot.dataset.missingRevealed==='1')return;

 const used=new Set((usedIndexes||[]).map(Number));
 const host=slot.querySelector('[data-multi-accepted]');
 if(!host)return;

 values.forEach((value,idx)=>{
   if(used.has(idx))return;
   const chip=document.createElement('span');
   chip.className='multi-train-chip multi-train-missing';
   chip.textContent=value;
   host.appendChild(chip);
 });

 slot.dataset.missingRevealed='1';
}

function revealAllRemainingFillAnswers(card,q){
 if(!card||!q)return;

 // Campos normais ainda não confirmados: mostram a primeira resposta correta a vermelho.
 card.querySelectorAll('input[data-pos]').forEach(inp=>{
   if(inp.dataset.validated==='1')return;

   const pos=Number(inp.dataset.pos);
   const field=q.campos_resposta?.[pos];
   const accepted=(field?.modo==='single' ? field.respostas : q.respostas?.[pos]) || [];
   const correctValue=accepted[0]||'';

   inp.dataset.revealedAfterFail='1';
   inp.value=correctValue;
   inp.disabled=true;
   inp.classList.remove('fill-result-correct');
   inp.classList.add('fill-result-wrong');
   inp.title=`Resposta correta: ${correctValue}`;

   const verify=card.querySelector(`[data-verify-pos="${pos}"]`);
   if(verify)verify.disabled=true;
 });

 // Conjuntos sem ordem: acrescenta a vermelho todas as respostas ainda em falta.
 card.querySelectorAll('[data-set-pos]').forEach(slot=>{
   const pos=Number(slot.dataset.setPos);
   const values=getSetFieldValues(q,pos);
   const used=(slot.dataset.used||'').split(',').filter(Boolean).map(Number);
   revealMissingSetAnswers(slot,values,used);
 });

 // Compatibilidade com campos múltiplos antigos.
 card.querySelectorAll('[data-multi-pos]').forEach(slot=>{
   const pos=Number(slot.dataset.multiPos);
   const values=getMultiSlotValues(q,pos);
   const used=(slot.dataset.used||'').split(',').filter(Boolean).map(Number);
   revealMissingLegacyMultiAnswers(slot,values,used);
 });
}

function validateSingleFillField(i,input,isPractice=false){
 const card=document.getElementById((isPractice?'pq':'q')+i);
 const q=questions[i];
 if(!card||!q||!input||card.dataset.done==='1'||input.dataset.validated==='1')return;

 const value=input.value.trim();
 if(!value)return;

 const pos=Number(input.dataset.pos);
 const field=q.campos_resposta?.[pos];
 const respostas=
   field?.modo==='single'
     ? (field.respostas||[])
     : (q.respostas?.[pos]||[]);

 const hit=respostas.map(normAnswer).includes(normAnswer(value));

 input.dataset.validated='1';
 input.dataset.originalValue=value;
 input.disabled=true;

 const verifyButton=card.querySelector(`[data-verify-pos="${pos}"]`);
 if(verifyButton)verifyButton.disabled=true;

 input.classList.remove('fill-result-correct','fill-result-wrong');

 if(hit){
   input.classList.add('fill-result-correct');
   input.title='Resposta correta';
   maybeFinishFillQuestion(i,isPractice);

   return;
 }

 const correctValue=respostas[0]||'';
 input.classList.add('fill-result-wrong');
 input.value=correctValue;
 input.title=value
   ? `A sua resposta: ${value} | Correta: ${correctValue}`
   : `Resposta correta: ${correctValue}`;

 revealAllRemainingFillAnswers(card,q);
 lockFillQuestion(card);

 if(isPractice){
   if(registerPracticeAttempt(i,false))practiceFeedback(i,false,q.explicacao);
 }else{
   if(registerAttempt(i,false))feedback(i,false,q.explicacao);
 }
}

function bindImmediateFillValidation(card,i,isPractice=false){
 if(!card)return;

 // A validação dos campos normais é exclusivamente manual.
 // Mudar de campo, clicar fora ou carregar Enter não corrige a resposta.
 card.querySelectorAll('[data-verify-pos]').forEach(button=>{
   if(button.dataset.manualValidationBound==='1')return;
   button.dataset.manualValidationBound='1';

   button.addEventListener('click',()=>{
     const pos=Number(button.dataset.verifyPos);
     const input=card.querySelector(`input[data-pos="${pos}"]`);
     if(!input || input.disabled)return;

     validateSingleFillField(i,input,isPractice);

     if(input.dataset.validated==='1'){
       button.disabled=true;
     }
   });
 });
}
function checkFill(i,skip=false){
 const q=questions[i],card=document.getElementById('q'+i);
 if(!q||!card||card.dataset.done==='1')return;
 if(skip){
   answerCompletionMessage(card,'');
   revealAllRemainingFillAnswers(card,q);
   lockFillQuestion(card);
   if(registerAttempt(i,false))feedback(i,false,q.explicacao);
   return;
 }
 if(!allTrainingFillEntriesPresent(card,q))return;
 for(const input of card.querySelectorAll('input[data-pos]')){
   if(input.dataset.validated==='1')continue;
   validateSingleFillField(i,input,false);
   if(card.dataset.done==='1')return;
 }
 maybeFinishFillQuestion(i,false);
}
function checkChoice(i,originalIndex,btn){
 const q=questions[i],ok=originalIndex===q.resposta_correta;
 if(!registerAttempt(i,ok)) return;
 document.querySelectorAll(`#q${i} .choice`).forEach(b=>{
   b.disabled=true;
   const optionIndex=Number(b.dataset.originalIndex);
   if(optionIndex===q.resposta_correta)b.style.background='#ecfdf3';
   if(optionIndex===originalIndex&&!ok)b.style.background='#fef3f2';
 });
 feedback(i,ok,q.explicacao);
}

function correctStep(i,yes,btn){
 const q=questions[i];
 const card=document.getElementById('q'+i);
 if(!card || card.dataset.done==='1') return;
 if(q.frase_correta){
   if(registerAttempt(i,yes)){
     document.querySelectorAll(`#yn${i} button`).forEach(b=>b.disabled=true);
     feedback(i,yes,q.explicacao);
   }
   return;
 }
 if(yes){
   if(registerAttempt(i,false)){
     document.querySelectorAll(`#yn${i} button`).forEach(b=>b.disabled=true);
     feedback(i,false,q.explicacao);
   }
 }else{
   document.getElementById('fix'+i).classList.remove('hidden');
   document.querySelectorAll(`#yn${i} button`).forEach(b=>b.disabled=true);
   btn.style.background='#ecfdf3';
 }
}

function finishCorrection(i){
 const q=questions[i],inp=document.getElementById('fixInput'+i);
 const card=document.getElementById('q'+i);
 if(!card || card.dataset.done==='1') return;
 const ok=normAnswer(inp.value)===normAnswer(q.palavra_correta);
 inp.style.background=ok?'#ecfdf3':'#fef3f2';
 inp.disabled=true;
 if(registerAttempt(i,ok)) feedback(i,ok,q.explicacao);
}

function answerSummary(q){
 if(q.tipo==='fill'){
   const fields=Array.isArray(q.campos_resposta)?q.campos_resposta:[];

   if(fields.length){
     return fields.map((field,i)=>{
       const values=Array.isArray(field?.respostas)
         ? field.respostas.filter(Boolean)
         : [];

       if(field?.modo==='set'){
         return `Campo ${i+1} — conjunto sem ordem: ${values.join(' • ')}`;
       }

       return `Campo ${i+1} — resposta única: ${values.join(' / ')}`;
     }).filter(Boolean).join('   |   ');
   }

   // Compatibilidade com perguntas antigas.
   return (q.respostas||[])
     .map((a,i)=>`Campo ${i+1} — resposta única: ${Array.isArray(a)?a.filter(Boolean).join(' / '):''}`)
     .filter(x=>!x.endsWith(': '))
     .join('   |   ');
 }

 if(q.tipo==='choice')return q.opcoes?.[q.resposta_correta]||'';

 return q.frase_correta
   ? 'A frase está correta'
   : `Não. Alterar “${q.palavra_errada}” para “${q.palavra_correta}”`;
}

function bankCategorySuggestions(){
 const seen=new Map();
 questions.filter(q=>['teoria','pratica'].includes(q.grupo||'teoria')).forEach(q=>{
   const value=String(q.categoria||'Sem categoria').trim()||'Sem categoria';
   const key=norm(value);
   if(!seen.has(key))seen.set(key,value);
 });
 return [...seen.values()].sort((a,b)=>a.localeCompare(b,'pt',{sensitivity:'base'}));
}

function bankCategoryDatalistHTML(){
 return bankCategorySuggestions()
   .map(c=>`<option value="${esc(c)}"></option>`)
   .join('');
}

function startInlineCategoryEdit(id){
 if(!IS_ADMIN)return;
 const card=document.querySelector(`[data-question-id="${CSS.escape(String(id))}"]`);
 if(!card)return;

 const input=card.querySelector('[data-inline-category-input]');
 const editBtn=card.querySelector('[data-inline-category-edit]');
 const actions=card.querySelector('[data-inline-category-actions]');
 if(!input)return;

 input.dataset.originalValue=input.value;
 input.readOnly=false;
 input.classList.add('is-editing');
 editBtn?.classList.add('hidden');
 actions?.classList.remove('hidden');

 requestAnimationFrame(()=>{
   input.focus();
   input.select();
 });
}

function cancelInlineCategoryEdit(id){
 const card=document.querySelector(`[data-question-id="${CSS.escape(String(id))}"]`);
 if(!card)return;

 const input=card.querySelector('[data-inline-category-input]');
 const editBtn=card.querySelector('[data-inline-category-edit]');
 const actions=card.querySelector('[data-inline-category-actions]');

 if(input){
   input.value=input.dataset.originalValue||input.value;
   input.readOnly=true;
   input.classList.remove('is-editing');
 }
 editBtn?.classList.remove('hidden');
 actions?.classList.add('hidden');
}

async function saveInlineCategoryEdit(id){
 if(!IS_ADMIN||questionWriteBusy())return;

 const card=document.querySelector(`[data-question-id="${CSS.escape(String(id))}"]`);
 const input=card?.querySelector('[data-inline-category-input]');
 if(!input)return;

 const q=questions.find(x=>String(x.id)===String(id));
 if(!q)return;
 if(q.grupo==='fisica')return savePhysicsInlineCategory(q,card,input);

 const newCategory=input.value.trim()||'Sem categoria';
 const oldCategory=q.categoria||'Sem categoria';

 if(newCategory===oldCategory){
   cancelInlineCategoryEdit(id);
   return;
 }

 const viewportOffset=card.getBoundingClientRect().top;
 const next=questions.map(x=>x===q?{...q,categoria:newCategory}:x);
 card.dataset.categorySaving='1';input.disabled=true;
 try{
   await persistQuestions(next);questions=next;
   bankPageTarget.bankList=String(id);renderBank();

   requestAnimationFrame(()=>{
     const updated=document.querySelector(`[data-question-id="${CSS.escape(String(id))}"]`);
     if(updated){
       const newTop=updated.getBoundingClientRect().top;
       window.scrollTo({top:window.scrollY+(newTop-viewportOffset),behavior:'auto'});
       updated.classList.add('question-edit-highlight');
       setTimeout(()=>updated.classList.remove('question-edit-highlight'),1800);
     }
   });
 }catch(e){
   input.value=newCategory;bankWriteError(e);
 }finally{card.dataset.categorySaving='0';input.disabled=false;}
}



function physicsCategoryNames(){
 return [...new Set(physicsQuestions().map(physicsCategoryOf))].sort((a,b)=>a.localeCompare(b,'pt',{sensitivity:'base'}));
}
function syncPhysicsCategoryFilter(){
 const el=document.getElementById('physicsCategoryFilter');if(!el)return;const current=el.value;
 el.innerHTML='<option value="">Todas</option>'+physicsCategoryNames().map(c=>`<option value="${esc(c)}">${esc(c)}</option>`).join('');
 if([...el.options].some(o=>o.value===current))el.value=current;
}
function physicsKindLabel(q){
 const k=q.fisica_tipo||'';const map={'original':'✅ Original','derivada':'🔵 Derivada','referência':'🟠 Referência','conversão':'🔁 Conversão','regime estacionário':'🧱 Regime estacionário','geometria':'📐 Geometria','sinais':'± Sinais','matemática':'Matemática'};return map[k]||'⚛️ Física';
}
function physicsBankSearchText(q){
 return norm([q.categoria,q.capitulo,q.pergunta,answerSummary(q),q.fisica_tipo,q.fisica_formula_latex,q.fisica_foco,...physicsNamesForQuestion(q),...(Array.isArray(q.fisica_unidades)?q.fisica_unidades:[]),q.explicacao].filter(Boolean).join(' '));
}
function syncQuestionCategorySuggestions(){
 const list=document.getElementById('editorCategorySuggestions');if(!list)return;
 const area=document.getElementById('questionArea')?.value||'teoria';
 const names=area==='fisica'?physicsCategoryNames():[...new Set(questions.filter(q=>(q.grupo||'teoria')===area).map(physicsCategoryOf))].sort((a,b)=>a.localeCompare(b,'pt'));
 list.innerHTML=names.map(c=>`<option value="${esc(c)}"></option>`).join('');
}
function physicsInlineCategoryHTML(q){
 if(!IS_ADMIN)return `<span class="tag">⚛️ ${esc(physicsCategoryOf(q))}</span>`;
 return `<div class="physics-inline-category"><input class="bank-category-input" data-inline-category-input readonly list="physicsBankCategorySuggestions" aria-label="Categoria da pergunta" value="${esc(physicsCategoryOf(q))}"><button type="button" class="secondary" data-inline-category-edit onclick="startInlineCategoryEdit(this.closest('[data-question-id]').dataset.questionId)">✎ Editar categoria</button><span class="bank-category-actions hidden" data-inline-category-actions><button type="button" class="primary" onclick="saveInlineCategoryEdit(this.closest('[data-question-id]').dataset.questionId)">Guardar</button><button type="button" class="secondary" onclick="cancelInlineCategoryEdit(this.closest('[data-question-id]').dataset.questionId)">Cancelar</button></span><span data-physics-category-error class="small" role="status"></span></div>`;
}
async function savePhysicsInlineCategory(q,card,input){
 const previous=q.categoria,newCategory=input.value.trim()||'Sem categoria';
 if(newCategory===physicsCategoryOf(q)){cancelInlineCategoryEdit(q.id);return;}
 if(card.dataset.categorySaving==='1')return;
 card.dataset.categorySaving='1';input.disabled=true;const buttons=[...card.querySelectorAll('[data-inline-category-actions] button')];buttons.forEach(b=>b.disabled=true);
 const next=questions.map(x=>x===q?{...q,categoria:newCategory}:x);
 try{
   await persistQuestions(next);questions=next;
   // General progress and each category session remain stored under their own key.
   loadPhysicsProgress();savePhysicsCategorySelection();renderPhysicsTrainingCategories();updatePhysicsStats();syncQuestionCategorySuggestions();
   const filter=document.getElementById('physicsCategoryFilter');if(filter?.value&&filter.value!==newCategory)filter.value='';
   const offset=card.getBoundingClientRect().top;bankPageTarget.physicsBankList=String(q.id);renderPhysicsBank();
   requestAnimationFrame(()=>{const updated=document.querySelector(`#physicsBankList [data-question-id="${CSS.escape(String(q.id))}"]`);if(updated){window.scrollTo({top:window.scrollY+updated.getBoundingClientRect().top-offset,behavior:'auto'});updated.classList.add('question-edit-highlight');setTimeout(()=>updated.classList.remove('question-edit-highlight'),1800);}});
 }catch(e){const status=card.querySelector('[data-physics-category-error]');if(status)status.textContent=e.message||'Não foi possível guardar a categoria.';}
 finally{card.dataset.categorySaving='0';input.disabled=false;buttons.forEach(b=>b.disabled=false);}
}
// Bank cards are retained by ID and content. Changing a single question only
// builds that card again; filters still operate on the complete bank.
const bankPageState=new Map(),bankPageTarget={},bankSearchTimers={};
const bankRenderers={bankList:()=>renderBank(),physicsBankList:()=>renderPhysicsBank(),croatianBankList:()=>renderCroatianBank(),expressionBank:()=>renderExpressionBank()};
function scheduleBankSearch(id){clearTimeout(bankSearchTimers[id]);bankSearchTimers[id]=setTimeout(()=>bankRenderers[id](),180);}
function paginateBank(host,list,filterKey){
 let state=bankPageState.get(host.id);
 if(!state){state={page:0,size:20,key:filterKey};bankPageState.set(host.id,state);}
 if(state.key!==filterKey){state.key=filterKey;state.page=0;}
 const pages=Math.max(1,Math.ceil(list.length/state.size));
 const target=bankPageTarget[host.id];delete bankPageTarget[host.id];
 if(target!==undefined){const i=list.findIndex(q=>String(q.id)===String(target));if(i>=0)state.page=Math.floor(i/state.size);}
 state.page=Math.max(0,Math.min(pages-1,state.page));
 const start=state.page*state.size;
 const label=list.length?`${start+1}–${Math.min(start+state.size,list.length)} de ${list.length} · Página ${state.page+1}/${pages}`:'0 resultados';
 for(const where of ['top','bottom']){
   const id=host.id+'-pagination-'+where;let nav=document.getElementById(id);
   if(!nav){nav=document.createElement('div');nav.id=id;nav.className='bank-pagination';host.insertAdjacentElement(where==='top'?'beforebegin':'afterend',nav);}
   nav.replaceChildren();
   const makeButton=(text,page,disabled)=>{const b=document.createElement('button');b.type='button';b.className='secondary';b.textContent=text;b.disabled=disabled;b.onclick=()=>{state.page=page;bankRenderers[host.id]();document.getElementById(host.id+'-pagination-top')?.scrollIntoView({block:'start',behavior:'instant'});};return b;};
   nav.append(makeButton('«',0,state.page===0),makeButton('Anterior',state.page-1,state.page===0));
   const info=document.createElement('span');info.className='small';info.textContent=label;nav.append(info,makeButton('Seguinte',state.page+1,state.page>=pages-1),makeButton('»',pages-1,state.page>=pages-1));
   const size=document.createElement('select');size.setAttribute('aria-label','Perguntas por página');for(const n of [10,20,50]){const opt=document.createElement('option');opt.value=String(n);opt.textContent=n+' por página';size.append(opt);}size.value=String(state.size);size.onchange=()=>{state.size=Number(size.value);state.page=Math.floor(start/state.size);bankRenderers[host.id]();};nav.append(size);
 }
 return list.slice(start,start+state.size);
}
const bankSearchCache=new WeakMap();
function cachedBankSearch(q,physics=false){let entry=bankSearchCache.get(q);if(!entry){entry=physics?physicsBankSearchText(q):norm((q.categoria||'')+' '+(q.pergunta||'')+' '+answerSummary(q));bankSearchCache.set(q,entry);}return entry;}
// Só materializa fórmulas quando o cartão se aproxima do ecrã.
const bankMathObserver=typeof IntersectionObserver==='function'?new IntersectionObserver(entries=>{
 for(const entry of entries)if(entry.isIntersecting){const el=entry.target;bankMathObserver.unobserve(el);if(el.isConnected&&el._bankMathQuestion){const q=el._bankMathQuestion;delete el._bankMathQuestion;setPhysicsMath(el,physicsTemplateToTex(q.fisica_formula_latex,null,true));}}
},{rootMargin:'500px 0px'}):null;
function initializeBankMath(card,q){if(!q.fisica_formula_latex)return;const el=card.querySelector('[data-physics-formula-id]');if(!el)return;if(bankMathObserver){el._bankMathQuestion=q;el.textContent='A carregar fórmula…';el.style.minHeight='72px';bankMathObserver.observe(el);}else setPhysicsMath(el,physicsTemplateToTex(q.fisica_formula_latex,null,true));}
function disposeQuestionBankCard(card){
 const math=card.querySelector('[data-physics-formula-id]');
 if(math){
   bankMathObserver?.unobserve(math);delete math._bankMathQuestion;
   clearTimeout(math._physicsMathTimer);
   if(window.MathJax?.typesetClear)try{window.MathJax.typesetClear([math]);}catch{}
 }
 card.remove();
}
function reconcileQuestionBank(host,list,build,initialize){
 const existing=new Map([...host.children].filter(el=>el.hasAttribute('data-question-id')).map(el=>[el.dataset.questionId,el]));
 const wanted=new Set(list.map(q=>String(q.id)));
 for(const el of [...host.children])if(!el.hasAttribute('data-question-id')||!wanted.has(el.dataset.questionId))disposeQuestionBankCard(el);
 let cursor=host.firstElementChild;
 for(const q of list){
   const id=String(q.id),signature=JSON.stringify(q);
   let card=existing.get(id);
   const changed=!card||card._bankSignature!==signature;
   if(changed){
     const template=document.createElement('template');template.innerHTML=build(q).trim();
     const fresh=template.content.firstElementChild;
     if(!fresh)continue;
     fresh._bankSignature=signature;
     fresh.querySelectorAll('img').forEach(img=>{img.loading='lazy';img.decoding='async';});
     if(card){if(cursor===card)cursor=card.nextElementSibling;host.insertBefore(fresh,card);disposeQuestionBankCard(card);}
     card=fresh;
   }
   if(card===cursor){cursor=cursor.nextElementSibling;}
   else if(card.parentNode!==host||card.nextElementSibling!==cursor){host.insertBefore(card,cursor);}
   if(changed&&initialize)initialize(card,q);
 }
 if(!list.length){const empty=document.createElement('div');empty.className='card small';empty.textContent='Sem resultados.';host.appendChild(empty);}
}
function renderVisibleQuestionBank(){
 if(document.getElementById('bank')?.classList.contains('active'))renderBank();
 if(document.getElementById('croatianBase')?.classList.contains('active'))renderCroatianBank();
 if(document.getElementById('physicsBase')?.classList.contains('active'))renderPhysicsBank();
}

function renderPhysicsBank(){
 const host=document.getElementById('physicsBankList');if(!host)return;syncPhysicsCategoryFilter();syncPhysicsChapterControls();
 const datalist=document.getElementById('physicsBankCategorySuggestions');if(datalist)datalist.innerHTML=physicsCategoryNames().map(c=>`<option value="${esc(c)}"></option>`).join('');
 const s=norm(document.getElementById('physicsSearch')?.value||''),f=document.getElementById('physicsFilter')?.value||'',cat=document.getElementById('physicsCategoryFilter')?.value||'';
 const chapterFilter=document.getElementById('physicsChapterFilter')?.value||'';
 const list=physicsQuestions().filter(q=>(!f||q.tipo===f)&&(!cat||physicsCategoryOf(q)===cat)&&physicsMatchesChapter(q,chapterFilter)&&(!s||cachedBankSearch(q,true).includes(s)));
 physicsVisibleChapterIds=list.map(q=>String(q.id));
 const count=document.getElementById('physicsBankCount');if(count)count.textContent=list.length===physicsQuestions().length?String(list.length):`${list.length} de ${physicsQuestions().length}`;
 reconcileQuestionBank(host,paginateBank(host,list,JSON.stringify([s,f,cat,chapterFilter])),q=>`<div class="card physics-bank-card" data-question-id="${esc(q.id)}">${physicsChapterCardHTML(q)}<div class="toolbar"><div>${physicsInlineCategoryHTML(q)}<span class="tag physics-kind-tag">${esc(physicsKindLabel(q))}</span></div>${IS_ADMIN?`<div class="actions"><button class="secondary" onclick="editQuestion('${q.id}')">Editar</button><button class="danger" onclick="deleteQuestion('${q.id}')">Apagar</button></div>`:''}</div>${q.imagem?`<div class="img"><img data-image-zoom="1" tabindex="0" role="button" title="Ampliar imagem" aria-label="Ampliar imagem do enunciado" src="${esc(q.imagem)}" alt="Imagem da pergunta"></div>`:''}${q.fisica_formula_latex?`${q.pergunta?`<div class="q physics-prompt">${formatQuestionText(q.pergunta,false)}</div>`:''}<div class="physics-bank-formula" data-physics-formula-id="${esc(q.id)}"></div><div class="small physics-bank-unit"><strong>Nomes:</strong> ${esc(physicsRequiresName(q)?physicsNamesForQuestion(q).join(' · ')||'—':'Não solicitados')}</div><div class="small physics-bank-unit"><strong>Unidade:</strong> ${esc(physicsRequiresUnit(q)?physicsUnitAnswers(q)[0]||'—':'Não solicitada')}</div>`:`<div class="q">${formatQuestionText(q.pergunta,false)}</div><div class="ans"><strong>Resposta:</strong> ${esc(answerSummary(q))}</div>`}${q.explicacao?`<div class="small" style="margin-top:8px"><strong>Nota:</strong> ${esc(q.explicacao)}</div>`:''}</div>`,initializeBankMath);
 syncPhysicsChapterSelectionUI();
}

function createPhysicsQuestion(){
 if(questionSaveInFlight||inlineImageUploads||generalImageReads)return;
 questionEditContext=null;document.querySelector('[data-panel="editor"]')?.click();clearEditor(false);document.getElementById('questionArea').value='fisica';document.getElementById('type').value='fill';document.getElementById('category').value=document.getElementById('physicsCategoryFilter')?.value||'Física — Térmica';document.getElementById('editorTitle').textContent='Criar pergunta de Física';toggleFields();togglePhysicsEditor();const chapter=document.getElementById('physicsChapterFilter')?.value||'';if(chapter.startsWith('chapter:'))document.getElementById('physicsEditorChapter').value=chapter.slice(8);updateEditorSecondaryButton();window.scrollTo({top:0,behavior:'smooth'});
}

function renderCroatianBank(){
 const host=document.getElementById('croatianBankList');
 if(!host)return;
 const s=norm(document.getElementById('croatianSearch')?.value||'');
 const f=document.getElementById('croatianFilter')?.value||'';
 const list=croatianQuestions().filter(q=>(!f||q.tipo===f)&&(!s||cachedBankSearch(q).includes(s)));
 const count=document.getElementById('croatianBankCount');
 if(count)count.textContent=list.length===croatianQuestions().length?String(list.length):`${list.length} de ${croatianQuestions().length}`;
 reconcileQuestionBank(host,paginateBank(host,list,JSON.stringify([s,f])),q=>`<div class="card" data-question-id="${esc(q.id)}">
   <div class="toolbar">
     <div><span class="tag">🇭🇷 ${esc(q.categoria||'Croata')}</span><span class="tag question-area-tag">Croata</span></div>
     ${IS_ADMIN?`<div class="actions"><button class="secondary" onclick="editQuestion('${q.id}')">Editar</button><button class="danger" onclick="deleteQuestion('${q.id}')">Apagar</button></div>`:''}
   </div>
   ${q.imagem?`<div class="img"><img data-image-zoom="1" tabindex="0" role="button" title="Ampliar imagem" aria-label="Ampliar imagem do enunciado" src="${esc(q.imagem)}" alt="Imagem da pergunta"></div>`:''}
   <div class="q">${formatQuestionText(q.pergunta,false)}</div>
   <div class="ans"><strong>Resposta:</strong> ${esc(answerSummary(q))}</div>
   ${q.explicacao?`<div class="small" style="margin-top:8px"><strong>Explicação:</strong> ${esc(q.explicacao)}</div>`:''}
 </div>`);
}

function createCroatianQuestion(){
 if(questionSaveInFlight||inlineImageUploads||generalImageReads)return;
 questionEditContext=null;
 document.querySelector('[data-panel="editor"]')?.click();
 clearEditor(false);
 document.getElementById('questionArea').value='croata';
 document.getElementById('category').value='Vocabulário e expressões';
 document.getElementById('editorTitle').textContent='Criar pergunta de croata';
 updateEditorSecondaryButton();
 window.scrollTo({top:0,behavior:'smooth'});
}

function renderBank(){
 const s=norm(document.getElementById('search')?.value||'');
 const f=document.getElementById('filter')?.value||'';
 const area=document.getElementById('areaFilter')?.value||'';
 const roadQuestions=questions.filter(q=>['teoria','pratica'].includes(q.grupo||'teoria'));
 const A=roadQuestions.filter(q=>{
   const group=q.grupo||'teoria';
   return (!f||q.tipo===f) &&
          (!area||group===area) &&
          (!s||cachedBankSearch(q).includes(s));
 });
 document.getElementById('bankCount').textContent=A.length===roadQuestions.length?String(A.length):`${A.length} de ${roadQuestions.length}`;

 let bankDatalist=document.getElementById('bankCategorySuggestions');
 if(!bankDatalist){
   bankDatalist=document.createElement('datalist');
   bankDatalist.id='bankCategorySuggestions';
   document.body.appendChild(bankDatalist);
 }
 bankDatalist.innerHTML=bankCategoryDatalistHTML();
 const host=document.getElementById('bankList');
 reconcileQuestionBank(host,paginateBank(host,A,JSON.stringify([s,f,area])),q=>`
 <div class="item bank-question-item" id="bank-question-${esc(q.id)}" data-question-id="${esc(q.id)}">
   <div class="head">
     <div class="bank-category-block">
       <div class="bank-category-inline">
         <input
           class="bank-category-input"
           data-inline-category-input
           list="bankCategorySuggestions"
           value="${esc(q.categoria||'Sem categoria')}"
           readonly
           aria-label="Categoria da pergunta">
         ${IS_ADMIN?`
           <button type="button"
                   class="secondary bank-category-edit"
                   data-inline-category-edit
                   onclick="startInlineCategoryEdit('${q.id}')">✎ Editar categoria</button>
           <span class="bank-category-actions hidden" data-inline-category-actions>
             <button type="button"
                     class="primary"
                     onclick="saveInlineCategoryEdit('${q.id}')">Guardar</button>
             <button type="button"
                     class="secondary"
                     onclick="cancelInlineCategoryEdit('${q.id}')">Cancelar</button>
           </span>`:''}
       </div>
       <span class="tag question-area-tag">${(q.grupo||'teoria')==='pratica'?'🚗 Prática':'📘 Teoria'}</span>
     </div>
     ${IS_ADMIN?`<div class="actions">
       <button class="secondary" onclick="moveQuestionArea('${q.id}','${(q.grupo||'teoria')==='pratica'?'teoria':'pratica'}')">${(q.grupo||'teoria')==='pratica'?'Mover para teoria':'Mover para prática'}</button>
       <button class="secondary" onclick="editQuestion('${q.id}')">Editar</button>
       <button class="danger" onclick="deleteQuestion('${q.id}')">Apagar</button>
     </div>`:''}
   </div>
   ${q.imagem?`<div class="img"><img data-image-zoom="1" tabindex="0" role="button" title="Ampliar imagem" aria-label="Ampliar imagem do enunciado" src="${esc(q.imagem)}" alt="Imagem da pergunta"></div>`:''}
   <div class="q">${formatQuestionText(q.pergunta,false)}</div>
   <div class="ans"><strong>Resposta:</strong> ${esc(answerSummary(q))}</div>
   ${q.explicacao?`<div class="small" style="margin-top:8px"><strong>Explicação:</strong> ${esc(q.explicacao)}</div>`:''}
 </div>`);
}



async function moveQuestionArea(id,target){
 if(!IS_ADMIN||questionWriteBusy())return;
 const q=questions.find(x=>x.id===id);if(!q)return;
 const updated={...q,grupo:target==='pratica'?'pratica':'teoria'};
 const next=questions.map(x=>x===q?updated:x);
 try{await persistQuestions(next);questions=next;refreshAfterQuestionSave(q,updated);activateQuestionPanel('bank');document.getElementById('areaFilter').value='';bankPageTarget.bankList=String(id);renderBank();requestAnimationFrame(()=>document.querySelector(`#bankList [data-question-id="${CSS.escape(String(id))}"]`)?.scrollIntoView({block:'center',behavior:'instant'}));}catch(e){bankWriteError(e);}
}
function activateQuestionPanel(panelName){
 const tab=document.querySelector(`[data-panel="${panelName}"]`);
 const panel=document.getElementById(panelName);
 if(!tab||!panel)return;
 document.querySelectorAll('.tab').forEach(x=>x.classList.remove('active'));
 document.querySelectorAll('.panel').forEach(x=>x.classList.remove('active'));
 tab.classList.add('active');
 panel.classList.add('active');
}
function editorSecondaryButton(){
 const editor=document.getElementById('editor');
 if(!editor)return null;
 const buttons=[...editor.querySelectorAll('.actions button')];
 return buttons.find(b=>b.getAttribute('onclick')==='clearEditor()')||buttons.find(b=>/limpar|cancelar/i.test(b.textContent||''));
}
function updateEditorSecondaryButton(){const btn=editorSecondaryButton();if(btn)btn.textContent=questionEditContext?'Cancelar edição':'Limpar';}
function captureQuestionEditContext(questionId){const q=questions.find(x=>String(x.id)===String(questionId));const g=q?.grupo||'teoria';const panel=g==='croata'?'croatianBase':g==='fisica'?'physicsBase':'bank';questionEditContext={id:questionId,panel,search:panel==='croatianBase'?(document.getElementById('croatianSearch')?.value||''):panel==='physicsBase'?(document.getElementById('physicsSearch')?.value||''):(document.getElementById('search')?.value||''),filter:panel==='croatianBase'?(document.getElementById('croatianFilter')?.value||''):panel==='physicsBase'?(document.getElementById('physicsFilter')?.value||''):(document.getElementById('filter')?.value||''),categoryFilter:panel==='physicsBase'?(document.getElementById('physicsCategoryFilter')?.value||''):'',chapterFilter:panel==='physicsBase'?(document.getElementById('physicsChapterFilter')?.value||''):'',areaFilter:panel==='bank'?(document.getElementById('areaFilter')?.value||''):'',scrollY:window.scrollY};updateEditorSecondaryButton();}
function returnToEditedQuestion(questionId,highlight=true){
 const q=questions.find(x=>String(x.id)===String(questionId));
 const ctx=questionEditContext||{id:questionId,panel:'bank'};
 const group=q?.grupo||'teoria';
 const panel=q?(group==='fisica'?'physicsBase':group==='croata'?'croatianBase':'bank'):ctx.panel;
 const samePanel=ctx.panel===panel;
 activateQuestionPanel(panel);
 const ids=panel==='physicsBase'?['physicsSearch','physicsFilter','physicsCategoryFilter','physicsChapterFilter']:panel==='croatianBase'?['croatianSearch','croatianFilter']:['search','filter','areaFilter'];
 const keys=panel==='physicsBase'?['search','filter','categoryFilter','chapterFilter']:panel==='croatianBase'?['search','filter']:['search','filter','areaFilter'];
 if(panel==='physicsBase'){syncPhysicsCategoryFilter();syncPhysicsChapterControls();}
 ids.forEach((id,i)=>{const el=document.getElementById(id);if(el)el.value=samePanel?(ctx[keys[i]]||''):'';});
 // If the edited content no longer matches an old filter, clear only the
 // filters that exclude it, so the user always returns to the saved card.
 if(q){
   const search=document.getElementById(ids[0]);
   const searchText=panel==='physicsBase'?physicsBankSearchText(q):norm((q.categoria||'')+' '+(q.pergunta||'')+' '+answerSummary(q));
   if(search?.value&&!searchText.includes(norm(search.value)))search.value='';
   const type=document.getElementById(ids[1]);if(type?.value&&type.value!==q.tipo)type.value='';
   const extra=ids[2]&&document.getElementById(ids[2]);
   if(extra?.value&&extra.value!==(panel==='physicsBase'?physicsCategoryOf(q):group))extra.value='';
   const chapter=panel==='physicsBase'?document.getElementById('physicsChapterFilter'):null;if(chapter?.value&&!physicsMatchesChapter(q,chapter.value))chapter.value='';
 }
 bankPageTarget[panel==='physicsBase'?'physicsBankList':panel==='croatianBase'?'croatianBankList':'bankList']=String(questionId);
 if(panel==='physicsBase')renderPhysicsBank();else if(panel==='croatianBase')renderCroatianBank();else renderBank();
 requestAnimationFrame(()=>{
   const card=document.getElementById(panel)?.querySelector(`[data-question-id="${CSS.escape(String(questionId))}"]`);
   if(card){card.scrollIntoView({behavior:'instant',block:'center'});if(highlight){card.classList.add('question-edit-highlight');setTimeout(()=>card.classList.remove('question-edit-highlight'),3200);}}
   else if(Number.isFinite(ctx.scrollY))window.scrollTo({top:ctx.scrollY,behavior:'instant'});
 });
 questionEditContext=null;updateEditorSecondaryButton();
}

function toggleFields(){
 setTimeout(installFillEditorDeletionUX,0);
 const t=document.getElementById('type').value,isFill=t==='fill';

 document.getElementById('normalPromptBlock').classList.add('hidden');
 document.getElementById('fillFields').classList.remove('hidden');

 const help=document.getElementById('fillEditorHelp');
 if(help){
   help.innerHTML=isFill
     ? 'Escreva normalmente. <strong>[[]]</strong> cria um campo de resposta. Use <code>**texto**</code> para negrito suave, <code>****texto****</code> para negrito pesado e <strong>---</strong> para uma linha horizontal.'
     : 'Escreva normalmente. Pode misturar texto e imagens livremente. Use <code>**texto**</code> para negrito suave, <code>****texto****</code> para negrito pesado e <strong>---</strong> para uma linha horizontal.';
 }

 document.getElementById('choiceFields').classList.toggle('hidden',t!=='choice');
 document.getElementById('correctFields').classList.toggle('hidden',t!=='correct');
 if(t==='choice')renderChoiceEditor();
 togglePhysicsEditor();
 updatePromptPreview();
}
function choiceLetter(i){return i<26?String.fromCharCode(65+i):String(i+1)}
function renderChoiceEditor(values=null,correctIndex=null){
 const countEl=document.getElementById('choiceCount'),host=document.getElementById('choiceOptions'),correct=document.getElementById('choiceAnswer'); if(!countEl||!host||!correct)return;
 let count=Number(countEl.value||4); if(values&&Array.isArray(values)){count=Math.max(2,Math.min(8,values.length));countEl.value=String(count)}
 const previous=[...host.querySelectorAll('.choice-option-input')].map(x=>x.value),data=values||previous;
 host.innerHTML=Array.from({length:count},(_,i)=>`<div><label>Opção ${choiceLetter(i)}</label><input class="choice-option-input" data-choice-index="${i}" value="${esc(data[i]||'')}" placeholder="Resposta ${choiceLetter(i)}"></div>`).join('');
 const old=correctIndex!==null&&correctIndex!==undefined?Number(correctIndex):Number(correct.value||0);
 correct.innerHTML=Array.from({length:count},(_,i)=>`<option value="${i}">${choiceLetter(i)}</option>`).join(''); correct.value=String(Math.min(Math.max(0,old),count-1));
}

function createUnorderedAnswerRow(answerData=[]){
 const answers=normalizeAnswerList(answerData);
 const row=document.createElement('div');
 row.className='unordered-answer-row';

 const number=document.createElement('span');
 number.className='unordered-answer-number';

 const body=document.createElement('div');
 body.className='unordered-answer-body';

 const mainLine=document.createElement('div');
 mainLine.className='unordered-answer-mainline';

 const input=document.createElement('input');
 input.type='text';
 input.className='unordered-main-input';
 input.placeholder='Resposta correta';
 input.value=answers[0]||'';

 const addAlt=document.createElement('button');
 addAlt.type='button';
 addAlt.className='secondary unordered-add-alt';
 addAlt.textContent='+ alternativa';

 const remove=document.createElement('button');
 remove.type='button';
 remove.className='danger unordered-remove-answer';
 remove.textContent='Remover';

 mainLine.appendChild(input);
 mainLine.appendChild(addAlt);
 mainLine.appendChild(remove);

 const altList=document.createElement('div');
 altList.className='unordered-alt-list';
 answers.slice(1).forEach(v=>{
   altList.appendChild(createUnorderedAltInput(v));
 });

 body.appendChild(mainLine);
 body.appendChild(altList);

 row.appendChild(number);
 row.appendChild(body);

 refreshUnorderedNumbers();
 return row;
}

function createUnorderedAltInput(value=''){
 const chip=document.createElement('span');
 chip.className='unordered-alt-chip';

 const input=document.createElement('input');
 input.type='text';
 input.className='unordered-alt-input';
 input.placeholder='alternativa aceite';
 input.value=value||'';

 const remove=document.createElement('button');
 remove.type='button';
 remove.className='unordered-remove-alt';
 remove.textContent='×';
 remove.title='Remover alternativa';

 chip.appendChild(input);
 chip.appendChild(remove);
 return chip;
}

function refreshUnorderedNumbers(){
 requestAnimationFrame(()=>{
   document.querySelectorAll('#unorderedAnswerList .unordered-answer-row').forEach((row,i)=>{
     const n=row.querySelector('.unordered-answer-number');
     if(n)n.textContent=String(i+1)+'.';
   });
 });
}

function addUnorderedAnswer(answerData=[]){
 const host=document.getElementById('unorderedAnswerList');
 if(!host)return;
 host.appendChild(createUnorderedAnswerRow(answerData));
 refreshUnorderedNumbers();
 const rows=host.querySelectorAll('.unordered-main-input');
 rows[rows.length-1]?.focus();
}

function renderUnorderedAnswerEditor(values=[]){
 const host=document.getElementById('unorderedAnswerList');
 if(!host)return;
 host.innerHTML='';
 const data=Array.isArray(values)&&values.length?values:[[]];
 data.forEach(v=>host.appendChild(createUnorderedAnswerRow(v)));
 refreshUnorderedNumbers();
}

function collectUnorderedAnswers(){
 return [...document.querySelectorAll('#unorderedAnswerList .unordered-answer-row')].map(row=>{
   const primary=row.querySelector('.unordered-main-input')?.value.trim()||'';
   const alternatives=[...row.querySelectorAll('.unordered-alt-input')]
     .map(x=>x.value.trim())
     .filter(Boolean);
   return [primary,...alternatives].filter(Boolean);
 }).filter(arr=>arr.length);
}

function unorderedAnswerSummary(q){
 return (q.respostas_lista||[]).map(a=>(a||[])[0]||'').filter(Boolean).join(' • ');
}

function unorderedCorrectListHTML(q){
 return (q.respostas_lista||[])
   .map((a,i)=>`<div><strong>${i+1}.</strong> ${esc((a||[])[0]||'')}</div>`)
   .join('');
}

function unorderedMatchedIndex(q,value,usedIndexes=[]){
 const needle=normAnswer(value);
 if(!needle)return -1;
 const used=new Set(usedIndexes.map(Number));
 for(let i=0;i<(q.respostas_lista||[]).length;i++){
   if(used.has(i))continue;
   const accepted=(q.respostas_lista[i]||[]).map(normAnswer);
   if(accepted.includes(needle))return i;
 }
 return -1;
}



function createMultiAnswerEditorSlot(values=[]){
 const answers=Array.isArray(values)?values:[];
 const wrap=document.createElement('span');
 wrap.className='multi-answer-slot';
 wrap.contentEditable='false';
 wrap.setAttribute('data-multi-slot','1');

 const head=document.createElement('span');
 head.className='multi-answer-head';

 const badge=document.createElement('span');
 badge.className='multi-answer-label';
 badge.textContent='RESPOSTAS';

 const count=document.createElement('span');
 count.className='multi-answer-count-editor';
 count.textContent=`${answers.length}`;

 const add=document.createElement('button');
 add.type='button';
 add.className='multi-answer-add';
 add.setAttribute('data-add-multi-answer','1');
 add.textContent='+';
 add.title='Adicionar resposta obrigatória';

 head.appendChild(badge);
 head.appendChild(count);
 head.appendChild(add);

 const list=document.createElement('span');
 list.className='multi-answer-editor-list';
 list.setAttribute('data-multi-list','1');

 answers.forEach(v=>list.appendChild(createMultiAnswerEditorItem(v)));

 wrap.appendChild(head);
 wrap.appendChild(list);
 refreshMultiAnswerEditorCount(wrap);
 return wrap;
}

function createMultiAnswerEditorItem(value=''){
 const row=document.createElement('span');
 row.className='multi-answer-editor-item';

 const input=document.createElement('input');
 input.type='text';
 input.className='multi-answer-editor-input';
 input.setAttribute('data-multi-answer','1');
 input.placeholder='resposta obrigatória';
 input.value=value||'';

 const remove=document.createElement('button');
 remove.type='button';
 remove.className='multi-answer-remove';
 remove.setAttribute('data-remove-multi-answer','1');
 remove.textContent='×';
 remove.title='Remover resposta';

 row.appendChild(input);
 row.appendChild(remove);
 return row;
}

function refreshMultiAnswerEditorCount(slot){
 if(!slot)return;
 const count=slot.querySelector('.multi-answer-count-editor');
 if(count)count.textContent=String(slot.querySelectorAll('[data-multi-answer]').length);
}

function addMultiAnswerEditorItem(slot,value=''){
 if(!slot)return;
 pushFillUndoState?.();
 const list=slot.querySelector('[data-multi-list]');
 if(!list)return;
 const item=createMultiAnswerEditorItem(value);
 list.appendChild(item);
 refreshMultiAnswerEditorCount(slot);
 requestAnimationFrame(()=>item.querySelector('input')?.focus());
 updatePromptPreview?.();
}

function collectMultiAnswerSlot(slot){
 return [...slot.querySelectorAll('[data-multi-answer]')]
   .map(x=>x.value.trim())
   .filter(Boolean);
}

function multiSlotCorrectHTML(values){
 return (values||[]).map((v,i)=>`<div><strong>${i+1}.</strong> ${esc(v||'')}</div>`).join('');
}

function normalizeAnswerList(answerData){
 if(Array.isArray(answerData)){
   return answerData.map(x=>String(x??'').trim()).filter(Boolean);
 }
 return String(answerData??'')
   .split('|')
   .map(x=>x.trim())
   .filter(Boolean);
}

function createAlternativeAnswerInput(value=''){
 const chip=document.createElement('span');
 chip.className='fill-alt-chip';

 const input=document.createElement('input');
 input.type='text';
 input.className='fill-alt-input';
 input.setAttribute('data-alt-answer','1');
 input.placeholder='alternativa';
 input.value=value||'';

 const remove=document.createElement('button');
 remove.type='button';
 remove.className='fill-alt-remove';
 remove.setAttribute('data-remove-alt','1');
 remove.title='Remover resposta alternativa';
 remove.textContent='×';

 chip.appendChild(input);
 chip.appendChild(remove);
 return chip;
}

function createFillModeSelect(mode='single'){
 const select=document.createElement('select');
 select.className='fill-mode-select';
 select.setAttribute('data-fill-mode','1');
 select.title='Tipo de campo';
 select.innerHTML=`
   <option value="single">Resposta única</option>
   <option value="set">Conjunto sem ordem</option>`;
 select.value=mode==='set'?'set':'single';
 return select;
}

function createSetAnswerInput(value=''){
 const row=document.createElement('span');
 row.className='fill-set-item';

 const input=document.createElement('input');
 input.type='text';
 input.className='fill-set-input';
 input.setAttribute('data-set-answer','1');
 input.placeholder='resposta obrigatória';
 input.value=value||'';

 const remove=document.createElement('button');
 remove.type='button';
 remove.className='fill-set-remove';
 remove.setAttribute('data-remove-set-answer','1');
 remove.title='Remover resposta';
 remove.textContent='×';

 row.appendChild(input);
 row.appendChild(remove);
 return row;
}

function createFillSlot(answerData='', mode='single', setValues=[]){
 const answers=normalizeAnswerList(answerData);
 const primary=answers[0]||'';
 const alternatives=answers.slice(1);

 const span=document.createElement('span');
 span.className='fill-slot';
 span.contentEditable='false';
 span.setAttribute('data-slot-mode',mode==='set'?'set':'single');

 const main=document.createElement('span');
 main.className='fill-slot-main';

 const badge=document.createElement('span');
 badge.className='fill-slot-label';
 badge.textContent='RESPOSTA';

 const input=document.createElement('input');
 input.type='text';
 input.className='fill-answer-editor';
 input.setAttribute('data-fill-answer','1');
 input.placeholder='escreva a resposta';
 input.value=primary;

 const add=document.createElement('button');
 add.type='button';
 add.className='fill-alt-add';
 add.setAttribute('data-add-alt','1');
 add.title='Adicionar resposta alternativa';
 add.textContent='+';

 const modeSelect=createFillModeSelect(mode);

 main.appendChild(badge);
 main.appendChild(input);
 main.appendChild(add);
 main.appendChild(modeSelect);

 const alts=document.createElement('span');
 alts.className='fill-alt-list';
 alts.setAttribute('data-alt-list','1');
 alternatives.forEach(v=>alts.appendChild(createAlternativeAnswerInput(v)));

 const setBox=document.createElement('span');
 setBox.className='fill-set-box';
 setBox.setAttribute('data-set-box','1');

 const setHead=document.createElement('span');
 setHead.className='fill-set-head';

 const setLabel=document.createElement('span');
 setLabel.className='fill-set-label';
 setLabel.textContent='Respostas obrigatórias';

 const setAdd=document.createElement('button');
 setAdd.type='button';
 setAdd.className='fill-set-add';
 setAdd.setAttribute('data-add-set-answer','1');
 setAdd.textContent='+';
 setAdd.title='Adicionar resposta obrigatória';

 setHead.appendChild(setLabel);
 setHead.appendChild(setAdd);

 const setList=document.createElement('span');
 setList.className='fill-set-list';
 setList.setAttribute('data-set-list','1');

 (Array.isArray(setValues)?setValues:[]).forEach(v=>setList.appendChild(createSetAnswerInput(v)));

 setBox.appendChild(setHead);
 setBox.appendChild(setList);

 span.appendChild(main);
 span.appendChild(alts);
 span.appendChild(setBox);

 applyFillSlotMode(span,mode==='set'?'set':'single');

 return span;
}

function applyFillSlotMode(slot,mode){
 if(!slot)return;
 mode=mode==='set'?'set':'single';
 slot.setAttribute('data-slot-mode',mode);

 const mainInput=slot.querySelector('[data-fill-answer]');
 const altAdd=slot.querySelector('[data-add-alt]');
 const altList=slot.querySelector('[data-alt-list]');
 const setBox=slot.querySelector('[data-set-box]');
 const select=slot.querySelector('[data-fill-mode]');

 if(select)select.value=mode;

 if(mode==='set'){
   if(mainInput)mainInput.classList.add('hidden');
   if(altAdd)altAdd.classList.add('hidden');
   if(altList)altList.classList.add('hidden');
   if(setBox)setBox.classList.remove('hidden');

   const setList=slot.querySelector('[data-set-list]');
   if(setList && !setList.querySelector('[data-set-answer]')){
     // Ao converter uma resposta já preenchida, aproveita o valor como primeira resposta.
     const seed=(mainInput?.value||'').trim();
     if(seed)setList.appendChild(createSetAnswerInput(seed));
     else setList.appendChild(createSetAnswerInput(''));
   }
 }else{
   if(mainInput)mainInput.classList.remove('hidden');
   if(altAdd)altAdd.classList.remove('hidden');
   if(altList)altList.classList.remove('hidden');
   if(setBox)setBox.classList.add('hidden');
 }
 updatePromptPreview?.();
}

function addSetAnswer(slot,value=''){
 if(!slot)return;
 pushFillUndoState?.();
 const list=slot.querySelector('[data-set-list]');
 if(!list)return;
 const row=createSetAnswerInput(value);
 list.appendChild(row);
 requestAnimationFrame(()=>row.querySelector('input')?.focus());
 updatePromptPreview?.();
}

function collectSetAnswers(slot){
 return [...slot.querySelectorAll('[data-set-answer]')]
   .map(x=>x.value.trim())
   .filter(Boolean);
}

function addFillAlternative(slot,value=''){
 if(!slot)return null;
 pushFillUndoState?.();
 let list=slot.querySelector('[data-alt-list]');
 if(!list){
   list=document.createElement('span');
   list.className='fill-alt-list';
   list.setAttribute('data-alt-list','1');
   slot.appendChild(list);
 }
 const chip=createAlternativeAnswerInput(value);
 list.appendChild(chip);
 const input=chip.querySelector('[data-alt-answer]');
 requestAnimationFrame(()=>input?.focus());
 updatePromptPreview?.();
 return input;
}

function removeFillAlternative(button){
 const chip=button?.closest('.fill-alt-chip');
 if(!chip)return;
 pushFillUndoState?.();
 chip.remove();
 updatePromptPreview?.();
}

function createEditorImageNode(src=''){
 const wrap=document.createElement('span');
 wrap.className='editor-inline-image';
 wrap.contentEditable='false';
 wrap.setAttribute('data-editor-image','1');
 wrap.setAttribute('data-src',src);

 const img=document.createElement('img');
 img.src=src;img.draggable=false;
 img.alt='Imagem do enunciado';img.setAttribute('data-image-zoom','1');img.tabIndex=0;img.setAttribute('role','button');img.title='Ampliar imagem';img.setAttribute('aria-label','Ampliar imagem do enunciado');

 const remove=document.createElement('button');
 remove.type='button';
 remove.className='editor-image-remove';
 remove.setAttribute('data-remove-editor-image','1');
 remove.title='Remover imagem';
 remove.textContent='×';

 wrap.appendChild(img);
 wrap.appendChild(remove);
 return wrap;
}

function fileToDataUrl(file){
 return new Promise((resolve,reject)=>{
   const reader=new FileReader();
   reader.onload=()=>resolve(reader.result);
   reader.onerror=()=>reject(new Error('Não foi possível ler a imagem.'));
   reader.readAsDataURL(file);
 });
}

async function uploadInlineImageFile(file){
 if(!IS_ADMIN)throw new Error('As imagens só podem ser inseridas no modo administrador local.');
 if(!file || !String(file.type||'').startsWith('image/'))throw new Error('Selecione um ficheiro de imagem.');

 const dataUrl=await fileToDataUrl(file);
 const filename=file.name||`imagem-${Date.now()}.png`;
 const r=await fetch('/api/upload-image',{
   method:'POST',
   headers:{'Content-Type':'application/json'},
   body:JSON.stringify({filename,dataUrl})
 });
 if(!r.ok)throw new Error('Não foi possível guardar a imagem.');
 const data=await r.json();
 if(typeof data.path!=='string'||!data.path.startsWith('imagens/'))throw new Error('O servidor não confirmou a referência da imagem.');
 return data.path;
}

let lastFillEditorRange=null;
let selectedEditorTable=null;
let copiedEditorTableData=null;

function rememberFillEditorRange(){
 const editor=fillVisualEditorEl();
 const sel=window.getSelection();
 if(!editor||!sel||!sel.rangeCount)return;
 const range=sel.getRangeAt(0);
 if(editor.contains(range.commonAncestorContainer)){
   lastFillEditorRange=range.cloneRange();
 }
}

function restoreFillEditorRange(){
 const editor=fillVisualEditorEl();
 if(!editor)return;
 editor.focus();
 const sel=window.getSelection();
 sel.removeAllRanges();
 if(lastFillEditorRange){
   try{
     if(!editor.contains(lastFillEditorRange.startContainer)||!editor.contains(lastFillEditorRange.endContainer))throw new Error("Posição antiga");
     sel.addRange(lastFillEditorRange);
     return;
   }catch{}
 }
 const range=document.createRange();
 range.selectNodeContents(editor);
 range.collapse(false);
 sel.addRange(range);
}

function insertEditorNodeAtCaret(node){
 const editor=fillVisualEditorEl();
 if(!editor||!node)return;

 restoreFillEditorRange();
 const sel=window.getSelection();
 if(!sel||!sel.rangeCount){
   editor.appendChild(node);
   setCaretAfter(node);
   return;
 }

 const range=sel.getRangeAt(0);
 // Inserir uma imagem não deve apagar uma seleção de texto.
 range.collapse(false);
 const at=range.startContainer,element=at.nodeType===Node.ELEMENT_NODE?at:at.parentElement;
 const atomic=element?.closest('[data-editor-image],.fill-slot,[data-multi-slot],[data-editor-separator],.editor-table-controls');
 if(atomic&&editor.contains(atomic)){
   const outside=atomic.closest('[data-editor-table]')&&atomic.matches('.editor-table-controls')?atomic.closest('[data-editor-table]'):atomic;
   range.setStartAfter(outside);range.collapse(true);
 }
 const point=range.startContainer,pointEl=point.nodeType===Node.ELEMENT_NODE?point:point.parentElement;
 const bold=pointEl?.closest('[data-editor-bold]');
 if(bold&&editor.contains(bold)){
   const tail=document.createRange();tail.selectNodeContents(bold);tail.setStart(range.startContainer,range.startOffset);
   const suffix=createBoldNode('',bold.getAttribute('data-editor-bold')!=='2');suffix.appendChild(tail.extractContents());
   if(suffix.hasChildNodes())bold.after(suffix);
   range.setStartAfter(bold);range.collapse(true);
 }
 range.insertNode(node);

 // Espaço editável a seguir à imagem para facilitar continuar a escrever.
 const spacer=document.createTextNode(' ');
 node.parentNode.insertBefore(spacer,node.nextSibling);

 range.setStartAfter(spacer);
 range.collapse(true);
 sel.removeAllRanges();
 sel.addRange(range);
 rememberFillEditorRange();
 updatePromptPreview();
}

async function insertInlineImageFiles(files){
 const list=[...(files||[])].filter(f=>String(f.type||'').startsWith('image/'));
 if(!list.length||questionSaveInFlight)return;
 inlineImageUploads++;
 try{
   for(const file of list){
     try{
       pushFillUndoState?.();
       const path=await uploadInlineImageFile(file);
       insertEditorNodeAtCaret(createEditorImageNode(path));
     }catch(e){saveMsg(e.message,false);}
   }
 }finally{inlineImageUploads--;if(IS_ADMIN){try{await saveQuestionEditorDraft("rascunho",true);}catch(e){saveMsg(e.message,false);}}}
}

function removeEditorImage(button){
 const node=button?.closest('[data-editor-image]');
 if(!node)return;
 if(!confirm('Remover esta imagem do enunciado? Pode desfazer com Ctrl + Z.'))return;
 pushFillUndoState?.();
 node.remove();
 normalizeFillEditorAfterDelete?.();
 updatePromptPreview?.();
}

function createBoldNode(text='',heavy=true){
 const strong=document.createElement('strong');
 strong.className='editor-bold '+(heavy?'question-bold-heavy':'question-bold-soft');
 strong.setAttribute('data-editor-bold',heavy?'4':'2');
 strong.textContent=text;
 return strong;
}

function visualBoldMarkup(el,content=el.textContent||''){
 content=content.replace(/\uFEFF/g,'');
 const mark=el.getAttribute('data-editor-bold')==='2'?'**':'****';
 return content?mark+content+mark:'';
}

// Formatting is not a container for serializing multimedia controls as text.
function serializeVisualBold(el,walk){
 const mark=el.getAttribute('data-editor-bold')==='2'?'**':'****';
 let out='',plain='';
 function flush(){
   if(!plain)return;
   out+=plain.split(/(\r?\n)/).map(t=>!t||/^\r?\n$/.test(t)?t:mark+t+mark).join('');plain='';
 }
 function visit(node){
   if(node.nodeType===Node.TEXT_NODE){plain+=String(node.nodeValue||'').replace(/\uFEFF/g,'');return;}
   if(node.nodeType!==Node.ELEMENT_NODE)return;
   if(node.matches('[data-editor-image],img,[data-editor-table],.fill-slot,[data-multi-slot],[data-editor-separator],hr,[data-editor-bold],[data-remove-editor-image]')){flush();out+=walk(node);return;}
   if(node.tagName==='BR'){flush();out+='\n';return;}
   if(node.matches('div,p')){flush();if(out&&!out.endsWith('\n'))out+='\n';}
   for(const child of node.childNodes)visit(child);
   if(node.matches('div,p')){flush();if(!out.endsWith('\n'))out+='\n';}
 }
 for(const child of el.childNodes)visit(child);flush();return out;
}
function editorImagePath(el){return String(el.getAttribute('data-src')||el.querySelector('img')?.getAttribute('src')||'').trim();}
function editorImagePaths(editor){
 const paths=[];
 for(const el of editor.querySelectorAll('[data-editor-image],img')){
   if(el.tagName==='IMG'&&el.closest('[data-editor-image]'))continue;
   const src=el.tagName==='IMG'?el.getAttribute('src'):editorImagePath(el);
   if(!src||/[}\r\n]/.test(src))throw new Error('Imagem sem referência válida. Recupere o rascunho antes de guardar.');
   paths.push(src);
 }
 return paths;
}
function serializedImagePaths(raw,depth=0){
 if(depth>30)throw new Error('Tabela com estrutura inválida.');
 const paths=[];
 for(const m of String(raw||'').matchAll(/\{\{img:([^}]+)\}\}|\{\{tbl64:([A-Za-z0-9+/=]+)\}\}/g)){
   if(m[1]!==undefined)paths.push(m[1]);
   else {const table=decodeTableData(m[2]);if(!table)throw new Error('Tabela inválida.');for(const row of table.rows||[])for(const cell of row.cells||[])paths.push(...serializedImagePaths(cell,depth+1));}
 }
 return paths;
}
function assertVisualImageIntegrity(editor,raw){
 for(const button of editor.querySelectorAll('[data-remove-editor-image]'))if(!button.closest('[data-editor-image]'))throw new Error('Foi encontrado um botão de imagem sem referência. Recupere um rascunho antes de guardar.');
 const expected=editorImagePaths(editor),actual=serializedImagePaths(raw);
 // Raw image tokens typed by the user may legitimately add paths; no live image may disappear.
 const counts=new Map();for(const path of actual)counts.set(path,(counts.get(path)||0)+1);
 for(const path of expected){if(!(counts.get(path)>0))throw new Error('Uma imagem do enunciado não foi serializada. A gravação foi bloqueada para proteger o conteúdo.');counts.set(path,counts.get(path)-1);}
}
function rangeTouchesEditorImage(range,editor){
 if(!range||range.collapsed)return false;
 return [...editor.querySelectorAll('[data-editor-image]')].some(el=>{try{return range.intersectsNode(el);}catch{return false;}});
}
function warnProtectedImage(){saveMsg('Para remover uma imagem, utilize apenas o botão × junto à própria imagem.',false);}

function createSeparatorNode(){
 const wrap=document.createElement('span');
 wrap.className='editor-separator-wrap';
 wrap.contentEditable='false';
 wrap.setAttribute('data-editor-separator','1');
 const hr=document.createElement('hr');
 hr.className='editor-separator';
 wrap.appendChild(hr);
 return wrap;
}

function appendVisualInline(container,text,respostas){
 if(!text)return;

 const tokenRe=/(\{\{tbl64:([A-Za-z0-9+/=]+)\}\}|\{\{img:([^}]+)\}\}|\[\[\[(\d+)\]\]\]|\[\[(\d+)\]\]|(?<!\*)\*\*\*\*(?!\*)([^\r\n]+?)(?<!\*)\*\*\*\*(?!\*)|(?<!\*)\*\*(?!\*)([^*\r\n]+?)\*\*(?!\*))/g;

 let last=0,m;
 while((m=tokenRe.exec(text))){
   if(m.index>last){
     container.appendChild(document.createTextNode(text.slice(last,m.index)));
   }

   if(m[2]!==undefined){
     const data=decodeTableData(m[2]);
     if(data)container.appendChild(createEditorTableNode(data));
   }else if(m[3]!==undefined){
     container.appendChild(createEditorImageNode(String(m[3]||'').trim()));
   }else if(m[4]!==undefined){
     const pos=Number(m[4])-1;
     const legacy=(window.__loadingMultiAnswers||[])[pos]||[];
     container.appendChild(createFillSlot([], 'set', legacy));
   }else if(m[5]!==undefined){
     const pos=Number(m[5])-1;
     const fields=window.__loadingAnswerFields||[];
     const field=fields[pos];

     if(field?.modo==='set'){
       container.appendChild(
         createFillSlot([], 'set', Array.isArray(field.respostas)?field.respostas:[])
       );
     }else{
       const accepted=
         (field?.modo==='single' && Array.isArray(field.respostas))
           ? field.respostas
           : (Array.isArray(respostas?.[pos]) ? respostas[pos] : []);

       container.appendChild(createFillSlot(accepted, 'single', []));
     }
   }else{
     const bold=createBoldNode('',m[6]!==undefined);appendVisualInline(bold,m[6]||m[7]||'',respostas);container.appendChild(bold);
   }

   last=tokenRe.lastIndex;
 }

 if(last<text.length){
   container.appendChild(document.createTextNode(text.slice(last)));
 }
}
function loadFillVisualEditor(pergunta='',respostas=[],respostasMultiplas=[],camposResposta=[]){
 window.__loadingMultiAnswers=Array.isArray(respostasMultiplas)?respostasMultiplas:[];
 window.__loadingAnswerFields=Array.isArray(camposResposta)?camposResposta:[];
 window.__loadingTableAnswers=Array.isArray(respostas)?respostas:[];

 setTimeout(installFillEditorDeletionUX,0);

 const editor=document.getElementById('fillVisualEditor');
 lastFillEditorRange=null;
 editor.innerHTML='';

 const lines=String(pergunta||'').split(/\r?\n/);

 lines.forEach((line,idx)=>{
   if(line.trim()==='---'){
     editor.appendChild(createSeparatorNode());
   }else{
     appendVisualInline(editor,line,Array.isArray(respostas)?respostas:[]);
   }

   if(idx<lines.length-1){
     editor.appendChild(document.createElement('br'));
   }
 });

 updatePromptPreview();
 resetFillUndoHistory();

 window.__loadingMultiAnswers=[];
 window.__loadingAnswerFields=[];
 window.__loadingTableAnswers=[];
}
function setCaretAfter(node){
 const editor=document.getElementById('fillVisualEditor');
 if(!editor||!node)return;
 editor.focus();
 const range=document.createRange();
 range.setStartAfter(node);
 range.collapse(true);
 const sel=window.getSelection();
 sel.removeAllRanges();
 sel.addRange(range);
}

// Explicit normal-weight caret after a heading: browsers otherwise inherit <strong>.
function placeNormalAfterBold(bold,newline=false){
 if(!bold?.isConnected)return false;
 const editor=fillVisualEditorEl();if(!editor?.contains(bold))return false;
 const normal=document.createElement('span');normal.setAttribute('data-editor-normal','1');normal.style.fontWeight='400';
 const text=document.createTextNode('\uFEFF');normal.appendChild(text);
 if(newline)bold.after(document.createElement('br'),normal);else bold.after(normal);
 const range=document.createRange();range.setStart(text,1);range.collapse(true);
 const sel=window.getSelection();sel.removeAllRanges();sel.addRange(range);rememberFillEditorRange();return true;
}
function visualBoldAtCaret(){
 const editor=fillVisualEditorEl(),sel=window.getSelection();if(!editor||!sel?.rangeCount||!sel.isCollapsed)return null;
 const r=sel.getRangeAt(0),n=r.startContainer;if(!editor.contains(n))return null;
 const el=n.nodeType===Node.ELEMENT_NODE?n:n.parentElement;
 const bold=el?.closest('[data-editor-bold]');
 if(bold){const tail=document.createRange();tail.selectNodeContents(bold);tail.setStart(n,r.startOffset);if(!tail.toString())return bold;return null;}
 if(n.nodeType===Node.ELEMENT_NODE&&r.startOffset>0){const prev=n.childNodes[r.startOffset-1];if(prev?.hasAttribute?.('data-editor-bold'))return prev;}
 return null;
}
function processFillEditorTokens(){
 const editor=document.getElementById('fillVisualEditor');
 if(!editor)return;
 const walker=document.createTreeWalker(editor,NodeFilter.SHOW_TEXT,{
   acceptNode(node){
     const p=node.parentElement;
     if(p&&(p.closest('.fill-slot')||p.closest('[data-editor-bold]')||p.closest('[data-editor-separator]')||p.closest('.editor-table-controls'))){
       return NodeFilter.FILTER_REJECT;
     }
     const v=node.nodeValue||'';
     return ((document.getElementById('type')?.value==='fill'&&v.includes('[[]]'))||/(?:(?<!\*)\*\*\*\*(?!\*)[^\r\n]+?(?<!\*)\*\*\*\*(?!\*)|(?<!\*)\*\*(?!\*)[^*\r\n]+?\*\*(?!\*))/.test(v)||v.trim()==='---')
       ? NodeFilter.FILTER_ACCEPT
       : NodeFilter.FILTER_REJECT;
   }
 });
 const nodes=[];
 while(walker.nextNode())nodes.push(walker.currentNode);
 const sel=window.getSelection();
 const active=sel?.rangeCount&&editor.contains(sel.getRangeAt(0).commonAncestorContainer)?sel.getRangeAt(0):null;
 let startPoint=active?{node:active.startContainer,offset:active.startOffset}:null;
 let endPoint=active?{node:active.endContainer,offset:active.endOffset}:null;
 const collapsed=!!active?.collapsed;
 let changedSelection=false,focusInput=null;
 nodes.forEach(node=>{
   const value=node.nodeValue||'',parent=node.parentNode;
   if(!parent)return;
   const frag=document.createDocumentFragment(),segments=[];
   const addText=(a,b)=>{if(b<=a)return;const n=document.createTextNode(value.slice(a,b));frag.appendChild(n);segments.push({a,b,n,plain:true});};
   const addToken=(a,b,n)=>{frag.appendChild(n);segments.push({a,b,n});};
   const fillAllowed=document.getElementById('type')?.value==='fill';
   if(value.trim()==='---')addToken(0,value.length,createSeparatorNode());
   else{
     const tokenRe=/(\[\[\]\]|(?<!\*)\*\*\*\*(?!\*)([^\r\n]+?)(?<!\*)\*\*\*\*(?!\*)|(?<!\*)\*\*(?!\*)([^*\r\n]+?)\*\*(?!\*))/g;
     let last=0,m;
     while((m=tokenRe.exec(value))){
       if(m[1]==='[[]]'&&!fillAllowed)continue;
       addText(last,m.index);
       const n=m[1]==='[[]]'?createFillSlot(''):createBoldNode(m[2]||m[3]||'',m[2]!==undefined);
       addToken(m.index,tokenRe.lastIndex,n);
       last=tokenRe.lastIndex;
     }
     if(!segments.length)return;
     addText(last,value.length);
   }
   function mapPoint(point){
     if(!point||point.node!==node)return null;
     changedSelection=true;
     const offset=point.offset;
     const seg=segments.find(x=>offset<=x.b)||segments[segments.length-1];
     if(seg.plain)return {node:seg.n,offset:Math.max(0,offset-seg.a)};
     if(offset<=seg.a)return {before:seg.n};
     if(seg.n.hasAttribute('data-editor-bold')&&offset<seg.b){
       const mark=seg.n.getAttribute('data-editor-bold')==='2'?2:4;
       return {node:seg.n.firstChild,offset:Math.max(0,Math.min(seg.n.textContent.length,offset-seg.a-mark))};
     }
     if(collapsed&&offset===seg.b&&seg.n.classList.contains('fill-slot'))focusInput=seg.n.querySelector('input');
     // A normal text anchor immediately after a newly completed token avoids
     // inheriting bold or jumping to another token elsewhere in the editor.
     if(seg.n.hasAttribute('data-editor-bold')&&collapsed){
       const normal=document.createElement('span');normal.setAttribute('data-editor-normal','1');normal.style.fontWeight='400';
       const t=document.createTextNode('\uFEFF');normal.appendChild(t);seg.n.after(normal);return {node:t,offset:1};
     }
     return {after:seg.n};
   }
   const a=mapPoint(startPoint),b=collapsed&&a?a:mapPoint(endPoint);
   if(a)startPoint=a;if(b)endPoint=b;
   node.replaceWith(frag);
 });
 if(changedSelection&&startPoint&&endPoint){
   try{
     const range=document.createRange();
     function setPoint(which,p){if(p.before)range[which+'Before'](p.before);else if(p.after)range[which+'After'](p.after);else range[which](p.node,p.offset);}
     setPoint('setStart',startPoint);setPoint('setEnd',endPoint);
     sel.removeAllRanges();sel.addRange(range);rememberFillEditorRange();
     if(focusInput&&focusInput.isConnected)focusInput.focus({preventScroll:true});
   }catch{}
 }
 updatePromptPreview();
}


function fillVisualEditorEl(){
 return document.getElementById('fillVisualEditor');
}

function isFillAtomicNode(node){
 if(!node || node.nodeType!==1) return false;
 return node.matches?.('hr, .fill-slot, .fill-answer-slot, [data-fill-slot], [data-editor-image], [contenteditable="false"]');
}

function normalizeFillEditorAfterDelete(){
 const editor=fillVisualEditorEl();
 if(!editor)return;

 // Linhas vazias e os nós que contêm o cursor são conteúdo de edição.
 // Não reconstruir o DOM nem remover parágrafos durante uma eliminação.
 rememberFillEditorRange();
}

function selectWholeFillEditor(){
 const editor=fillVisualEditorEl();
 if(!editor)return false;
 const sel=window.getSelection();
 if(!sel)return false;
 const range=document.createRange();
 range.selectNodeContents(editor);
 sel.removeAllRanges();
 sel.addRange(range);
 return true;
}

function removeSelectedFillAtomicNodes(){
 const editor=fillVisualEditorEl();
 const sel=window.getSelection();
 if(!editor||!sel||sel.rangeCount===0)return false;

 const range=sel.getRangeAt(0);
 if(range.collapsed)return false;

 const nodes=[...editor.querySelectorAll('hr, .fill-slot, .fill-answer-slot, [data-fill-slot], [data-editor-image], [contenteditable="false"]')];
 let removed=false;

 for(const el of nodes){
   try{
     if(!el.contains(range.startContainer)&&!el.contains(range.endContainer)&&range.intersectsNode(el)){
       el.remove();
       removed=true;
     }
   }catch{}
 }

 return removed;
}


function adjacentTableForCaret(range,key){
 let container=range.startContainer;
 let offset=range.startOffset;

 function previousMeaningful(node){
   let n=node;
   while(n && n.nodeType===3 && !n.textContent.trim()) n=n.previousSibling;
   return n;
 }

 function nextMeaningful(node){
   let n=node;
   while(n && n.nodeType===3 && !n.textContent.trim()) n=n.nextSibling;
   return n;
 }

 if(container.nodeType===3){
   const text=container.textContent||'';

   if(key==='Backspace' && offset===0){
     const n=previousMeaningful(container.previousSibling);
     return n?.nodeType===1 && n.matches?.('[data-editor-table]') ? n : null;
   }

   if(key==='Delete' && offset===text.length){
     const n=nextMeaningful(container.nextSibling);
     return n?.nodeType===1 && n.matches?.('[data-editor-table]') ? n : null;
   }

   return null;
 }

 if(container.nodeType===1){
   if(key==='Backspace' && offset>0){
     const n=previousMeaningful(container.childNodes[offset-1]);
     return n?.nodeType===1 && n.matches?.('[data-editor-table]') ? n : null;
   }

   if(key==='Delete' && offset<container.childNodes.length){
     const n=nextMeaningful(container.childNodes[offset]);
     return n?.nodeType===1 && n.matches?.('[data-editor-table]') ? n : null;
   }
 }

 return null;
}

function adjacentAtomicForCaret(range,key){
 let container=range.startContainer;
 let offset=range.startOffset;

 if(container.nodeType===3){
   const text=container.textContent||'';
   if(key==='Backspace' && offset===0){
     let n=container.previousSibling;
     while(n && n.nodeType===3 && !n.textContent.trim()) n=n.previousSibling;
     return isFillAtomicNode(n)?n:null;
   }
   if(key==='Delete' && offset===text.length){
     let n=container.nextSibling;
     while(n && n.nodeType===3 && !n.textContent.trim()) n=n.nextSibling;
     return isFillAtomicNode(n)?n:null;
   }
   return null;
 }

 if(container.nodeType===1){
   if(key==='Backspace' && offset>0){
     let n=container.childNodes[offset-1];
     while(n && n.nodeType===3 && !n.textContent.trim()) n=n.previousSibling;
     return isFillAtomicNode(n)?n:null;
   }
   if(key==='Delete' && offset<container.childNodes.length){
     let n=container.childNodes[offset];
     while(n && n.nodeType===3 && !n.textContent.trim()) n=n.nextSibling;
     return isFillAtomicNode(n)?n:null;
   }
 }

 return null;
}


const fillUndoState={
 undo:[],
 redo:[],
 restoring:false,
 max:100
};

function captureFillEditorState(){
 const editor=fillVisualEditorEl();
 if(!editor)return '';
 const clone=editor.cloneNode(true);
 const liveInputs=[...editor.querySelectorAll('input,textarea,select')];
 const cloneInputs=[...clone.querySelectorAll('input,textarea,select')];
 cloneInputs.forEach((el,i)=>{const live=liveInputs[i];if(!live)return;
   if(el.tagName==='TEXTAREA')el.textContent=live.value;
   else if(el.tagName==='SELECT')[...el.options].forEach((opt,j)=>opt.toggleAttribute('selected',j===live.selectedIndex));
   else {el.setAttribute('value',live.value||'');if(['checkbox','radio'].includes(el.type))el.toggleAttribute('checked',live.checked);}
 });
 return clone.innerHTML;
}

function resetFillUndoHistory(){
 fillUndoState.undo=[];
 fillUndoState.redo=[];
}

function captureFillUndoSnapshot(){
 const editor=fillVisualEditorEl(),sel=window.getSelection();
 const path=node=>{const indexes=[];while(node&&node!==editor){const p=node.parentNode;if(!p)return null;indexes.unshift([...p.childNodes].indexOf(node));node=p;}return node===editor?indexes:null;};
 const r=sel?.rangeCount?sel.getRangeAt(0):null;
 const point=(node,offset)=>({path:path(node),offset});
 return {html:captureFillEditorState(),selection:r&&editor.contains(r.commonAncestorContainer)?[point(r.startContainer,r.startOffset),point(r.endContainer,r.endOffset)]:null};
}
function pushFillUndoState(){
 if(fillUndoState.restoring)return;
 const snap=captureFillUndoSnapshot();
 const last=fillUndoState.undo[fillUndoState.undo.length-1];
 if(last?.html===snap.html){last.selection=snap.selection;return;}
 fillUndoState.undo.push(snap);
 if(fillUndoState.undo.length>fillUndoState.max)fillUndoState.undo.shift();
 fillUndoState.redo=[];
}

function restoreFillEditorState(snapshot){
 const editor=fillVisualEditorEl();if(!editor)return;
 fillUndoState.restoring=true;
 editor.innerHTML=typeof snapshot==='string'?snapshot:snapshot.html;
 fillUndoState.restoring=false;
 editor.focus({preventScroll:true});
 const sel=window.getSelection(),r=document.createRange();
 function resolve(p){let n=editor;for(const i of p.path||[]){n=n.childNodes[i];if(!n)throw Error('Posição inválida');}return [n,Math.min(p.offset,n.nodeType===3?n.length:n.childNodes.length)];}
 try{if(!snapshot.selection)throw Error('Sem posição');r.setStart(...resolve(snapshot.selection[0]));r.setEnd(...resolve(snapshot.selection[1]));}
 catch{r.selectNodeContents(editor);r.collapse(true);}
 sel.removeAllRanges();sel.addRange(r);rememberFillEditorRange();updatePromptPreview();
}

function undoFillEditor(){
 if(!fillUndoState.undo.length)return;
 const current=captureFillUndoSnapshot();
 const prev=fillUndoState.undo.pop();
 fillUndoState.redo.push(current);
 restoreFillEditorState(prev);
}

function redoFillEditor(){
 if(!fillUndoState.redo.length)return;
 const current=captureFillUndoSnapshot();
 const next=fillUndoState.redo.pop();
 fillUndoState.undo.push(current);
 restoreFillEditorState(next);
}

function installFillEditorDeletionUX(){
 const editor=fillVisualEditorEl();
 if(!editor || editor.dataset.deleteUxInstalled==='1')return;
 editor.dataset.deleteUxInstalled='1';

 editor.addEventListener('beforeinput',e=>{
   if(fillUndoState.restoring)return;
   if(e.inputType==='historyUndo'||e.inputType==='historyRedo')return;
   const selection=window.getSelection();
   if(selection?.rangeCount&&rangeTouchesEditorImage(selection.getRangeAt(0),editor)){e.preventDefault();warnProtectedImage();return;}
   if(e.inputType.startsWith('delete')&&selection?.rangeCount&&selection.isCollapsed){const atomic=adjacentAtomicForCaret(selection.getRangeAt(0),e.inputType.includes('Backward')?'Backspace':'Delete');if(atomic?.matches('[data-editor-image]')){e.preventDefault();warnProtectedImage();return;}}
   pushFillUndoState();
 });

 editor.addEventListener('keydown',e=>{
   const key=e.key.toLowerCase();

   if((e.ctrlKey||e.metaKey) && key==='c' && selectedEditorTable){
     e.preventDefault();
     copySelectedEditorTableToClipboard();
     return;
   }

   if((e.ctrlKey||e.metaKey) && key==='v' && copiedEditorTableData && !e.target.matches?.('[data-fill-answer],[data-alt-answer],[data-set-answer],[data-multi-answer]')){
     // O evento paste tratará o clipboard real; este atalho serve como fallback.
     rememberFillEditorRange();
   }
   const inAnswerField=e.target.matches&&e.target.matches('[data-fill-answer],[data-alt-answer],[data-set-answer],[data-multi-answer]');

   if(inAnswerField){
     return;
   }

   if((e.ctrlKey||e.metaKey) && !e.shiftKey && key==='z'){
     e.preventDefault();
     undoFillEditor();
     return;
   }

   if(((e.ctrlKey||e.metaKey) && key==='y') || ((e.ctrlKey||e.metaKey) && e.shiftKey && key==='z')){
     e.preventDefault();
     redoFillEditor();
     return;
   }

   // Ctrl+A seleciona todo o editor, mesmo que o foco esteja num campo interno.
   if((e.ctrlKey||e.metaKey) && key==='a'){
     e.preventDefault();
     selectWholeFillEditor();
     return;
   }

   if(e.key!=='Backspace' && e.key!=='Delete')return;

   const sel=window.getSelection();

   // Se há uma seleção, Delete/Backspace deve mesmo apagar tudo o que foi selecionado,
   // incluindo inputs e linhas horizontais.
   if(sel && sel.rangeCount && !sel.getRangeAt(0).collapsed){
     const range=sel.getRangeAt(0);

     if(rangeTouchesEditorImage(range,editor)){e.preventDefault();warnProtectedImage();return;}
     const protectedTables=[...editor.querySelectorAll('[data-editor-table]')]
       .filter(tbl=>{
         try{const cell=n=>(n.nodeType===1?n:n.parentElement)?.closest('td,th');const a=cell(range.startContainer),b=cell(range.endContainer);return range.intersectsNode(tbl)&&!(a&&a===b&&tbl.contains(a));}catch{return false}
       });

     if(protectedTables.length){
       e.preventDefault();
       protectedTables.forEach(tbl=>{
         tbl.classList.add('editor-table-protected-flash');
         setTimeout(()=>tbl.classList.remove('editor-table-protected-flash'),450);
       });
       return;
     }

     e.preventDefault();
     pushFillUndoState();

     removeSelectedFillAtomicNodes();

     try{
       range.deleteContents();
     }catch{}

     range.collapse(true);
     sel.removeAllRanges();
     sel.addRange(range);
     rememberFillEditorRange();

     normalizeFillEditorAfterDelete();
     updatePromptPreview?.();
     return;
   }

   // Permite apagar HR / campos especiais diretamente com Backspace/Delete.
   if(sel && sel.rangeCount){
     const range=sel.getRangeAt(0);

     // A tabela é estruturalmente protegida:
     // Backspace/Delete junto dela não a pode remover.
     const protectedTable=adjacentTableForCaret(range,e.key);
     if(protectedTable){
       e.preventDefault();
       protectedTable.classList.add('editor-table-protected-flash');
       setTimeout(()=>protectedTable.classList.remove('editor-table-protected-flash'),450);
       return;
     }

     const atomic=adjacentAtomicForCaret(range,e.key);
     if(atomic){
       if(atomic.matches('[data-editor-image]')){e.preventDefault();warnProtectedImage();return;}
       e.preventDefault();
       pushFillUndoState();
       const parent=atomic.parentNode;
       const next=atomic.nextSibling;
       atomic.remove();

       const caret=document.createRange();
       if(next && next.parentNode){
         caret.setStartBefore(next);
       }else if(parent){
         caret.selectNodeContents(parent);
         caret.collapse(false);
       }else{
         caret.selectNodeContents(editor);
         caret.collapse(false);
       }

       sel.removeAllRanges();
       sel.addRange(caret);

       normalizeFillEditorAfterDelete();
       updatePromptPreview?.();
     }
   }
 });

 // Clicar numa linha torna-a selecionável visualmente.
 editor.addEventListener('click',e=>{
   if(e.target && e.target.matches('hr')){
     editor.querySelectorAll('hr.fill-separator-selected').forEach(x=>x.classList.remove('fill-separator-selected'));
     e.target.classList.add('fill-separator-selected');

     const sel=window.getSelection();
     if(sel){
       const range=document.createRange();
       range.selectNode(e.target);
       sel.removeAllRanges();
       sel.addRange(range);
     }
   }else{
     editor.querySelectorAll('hr.fill-separator-selected').forEach(x=>x.classList.remove('fill-separator-selected'));
   }
 });

 // Delete contextual da linha via duplo clique, sem depender da seleção do browser.
 editor.addEventListener('dblclick',e=>{
   if(e.target && e.target.matches('hr')){
     e.preventDefault();
     pushFillUndoState();
     (e.target.closest('[data-editor-separator]')||e.target).remove();
     normalizeFillEditorAfterDelete();
     updatePromptPreview?.();
   }
 });
}

function serializeFillEditor(){
 const editor=document.getElementById('fillVisualEditor');

 const respostas=[];
 const campos_resposta=[];
 const respostas_multiplas=[];

 let counter=0;
 let legacyMultiCounter=0;
 const SEP='\uE000CE_SEPARATOR\uE001';
 function joinNodes(nodes){let out='';for(const child of nodes){const piece=walk(child);if(child.nodeType===Node.ELEMENT_NODE&&['DIV','P'].includes(child.tagName)&&out&&!out.endsWith('\n'))out+='\n';out+=piece;}return out;}
 function resolveSeparators(text){const chunks=text.split(SEP);let out=chunks[0];for(let i=1;i<chunks.length;i++){if(out&&!out.endsWith('\n'))out+='\n';out+='---';if(chunks[i]&&!chunks[i].startsWith('\n'))out+='\n';out+=chunks[i];}return out;}
 function walk(node){
   if(node.nodeType===Node.TEXT_NODE)return node.parentElement?.closest('[data-editor-normal]') ? String(node.nodeValue||'').replace(/\uFEFF/g,'') : node.nodeValue;
   if(node.nodeType!==Node.ELEMENT_NODE)return '';

   const el=node;

   // Compatibilidade: converte campos triplos antigos para o modelo atual.
   if(el.hasAttribute?.('data-multi-slot')){
     legacyMultiCounter++;
     const values=collectMultiAnswerSlot(el);
     respostas_multiplas.push(values);
     return `[[[${legacyMultiCounter}]]]`;
   }

   if(el.classList?.contains('fill-slot')){
     counter++;

     const mode=el.getAttribute('data-slot-mode')==='set'?'set':'single';

     if(mode==='set'){
       const values=collectSetAnswers(el);
       respostas.push([]);
       campos_resposta.push({
         modo:'set',
         respostas:values
       });
     }else{
       const primary=el.querySelector('[data-fill-answer]')?.value.trim()||'';
       const alternatives=[...el.querySelectorAll('[data-alt-answer]')]
         .map(x=>x.value.trim())
         .filter(Boolean);

       const accepted=[primary,...alternatives].filter(Boolean);

       respostas.push(accepted);
       campos_resposta.push({
         modo:'single',
         respostas:accepted
       });
     }

     return `[[${counter}]]`;
   }

   if(el.hasAttribute?.('data-editor-table')){
     const data=collectEditorTableData(el,walk);
     for(const row of data.rows)row.cells=row.cells.map(resolveSeparators);
     const encoded=encodeTableData(data);
     if(!encoded)throw new Error('Não foi possível serializar uma tabela. A gravação foi bloqueada para proteger o conteúdo.');
     return `{{tbl64:${encoded}}}`;
   }

   if(el.hasAttribute?.('data-editor-image')){
     const src=
       el.getAttribute('data-src')||
       el.querySelector('img')?.getAttribute('src')||
       '';

     if(!src)throw new Error('Imagem sem referência. A gravação foi bloqueada.');
     return `{{img:${src}}}`;
   }
   if(el.hasAttribute('data-remove-editor-image'))throw new Error('Botão de imagem sem referência. Recupere o rascunho.');
   if(el.tagName==='IMG'){const src=el.getAttribute('src');if(!src)throw new Error('Imagem sem referência.');return `{{img:${src}}}`;}

   if(el.hasAttribute?.('data-editor-bold')){
     return serializeVisualBold(el,walk);
   }

   if(el.hasAttribute?.('data-editor-separator')||el.tagName==='HR'){
     return SEP;
   }

   if(el.tagName==='BR')return '\n';

   let out=joinNodes(el.childNodes);

   if((el.tagName==='DIV'||el.tagName==='P')&&!out.endsWith('\n')){
     out+='\n';
   }

   return out;
 }

 const pergunta=resolveSeparators(joinNodes(editor.childNodes));
 assertVisualImageIntegrity(editor,pergunta);
 return {
   pergunta:pergunta.replace(/^\n+|\n+$/g,''),
   respostas,
   campos_resposta,
   respostas_multiplas
 };
}
function moveCaretAfterSlot(input){
 const slot=input.closest('.fill-slot');
 if(slot)setCaretAfter(slot);
}

function currentRawPrompt(){
 return serializeFillEditor().pergunta;
}

function updatePromptPreview(){
 const p=document.getElementById('promptPreview');
 if(!p)return;
 try{const raw=currentRawPrompt();
 p.innerHTML=raw?formatQuestionText(raw,false):'<span class="small">O enunciado aparecerá aqui.</span>';}catch(e){p.textContent='Pré-visualização bloqueada: '+e.message;}
}

function visualFragmentToClipboardText(root){
 function walk(node){
   if(node.nodeType===Node.TEXT_NODE) return node.parentElement?.closest('[data-editor-normal]') ? String(node.nodeValue||'').replace(/\uFEFF/g,'') : node.nodeValue;
   if(node.nodeType!==Node.ELEMENT_NODE && node.nodeType!==Node.DOCUMENT_FRAGMENT_NODE) return '';

   if(node.nodeType===Node.ELEMENT_NODE){
     const el=node;
     if(el.hasAttribute?.('data-multi-slot')){
       return '[[[]]]';
     }
     if(el.classList?.contains('fill-slot')){
       const primary=el.querySelector('[data-fill-answer]')?.value?.trim() ?? '';
       const alternatives=[...el.querySelectorAll('[data-alt-answer]')]
         .map(x=>x.value.trim())
         .filter(Boolean);
       return `[[${[primary,...alternatives].filter(Boolean).join('|')}]]`;
     }
     if(el.hasAttribute?.('data-editor-table')){
       const data=collectEditorTableData(el,walk);
       const encoded=encodeTableData(data);
       return encoded?`{{tbl64:${encoded}}}`:'';
     }
     if(el.hasAttribute?.('data-editor-image')){
       const src=el.getAttribute('data-src')||el.querySelector('img')?.getAttribute('src')||'';
       return src?`{{img:${src}}}`:'';
     }
     if(el.hasAttribute?.('data-editor-bold')){
       return serializeVisualBold(el,walk);
     }
     if(el.tagName==='IMG'){const src=el.getAttribute('src');return src?`{{img:${src}}}`:'';}
     if(el.hasAttribute?.('data-remove-editor-image'))return '';
     if(el.hasAttribute?.('data-editor-separator')){
       return '\n---\n';
     }
     if(el.tagName==='BR') return '\n';
   }

   let out='';
   node.childNodes?.forEach(child=>out+=walk(child));
   if(node.nodeType===Node.ELEMENT_NODE && (node.tagName==='DIV'||node.tagName==='P') && !out.endsWith('\n')) out+='\n';
   return out;
 }
 return walk(root).replace(/\n{3,}/g,'\n\n').replace(/^\n+|\n+$/g,'');
}

function clipboardTextToVisualFragment(text){
 const frag=document.createDocumentFragment();
 const lines=String(text||'').split(/\r?\n/);

 function appendInline(line,target=frag){
   const tokenRe=/(\{\{tbl64:([A-Za-z0-9+/=]+)\}\}|\{\{img:([^}]+)\}\}|\[\[([\s\S]*?)\]\]|(?<!\*)\*\*\*\*(?!\*)([^\r\n]+?)(?<!\*)\*\*\*\*(?!\*)|(?<!\*)\*\*(?!\*)([^*\r\n]+?)\*\*(?!\*))/g;
   let last=0,m;
   while((m=tokenRe.exec(line))){
     if(m.index>last) target.appendChild(document.createTextNode(line.slice(last,m.index)));

     if(m[2]!==undefined){
       const data=decodeTableData(m[2]);
       if(data)target.appendChild(createEditorTableNode(data));
     }else if(m[3]!==undefined){
       target.appendChild(createEditorImageNode(String(m[3]||'').trim()));
     }else if(m[4]!==undefined){
       if(document.getElementById('type')?.value==='fill') target.appendChild(createFillSlot(m[4]));
       else target.appendChild(document.createTextNode(`[[${m[4]}]]`));
     }else{
       const bold=createBoldNode('',m[5]!==undefined);appendInline(m[5]||m[6]||'',bold);target.appendChild(bold);
     }
     last=tokenRe.lastIndex;
   }
   if(last<line.length) target.appendChild(document.createTextNode(line.slice(last)));
 }

 lines.forEach((line,i)=>{
   if(line.trim()==='---') frag.appendChild(createSeparatorNode());
   else appendInline(line);
   if(i<lines.length-1) frag.appendChild(document.createElement('br'));
 });
 return frag;
}
function insertVisualFragmentAtSelection(fragment){
 const sel=window.getSelection();
 if(!sel || !sel.rangeCount) return;
 const range=sel.getRangeAt(0);
 if(rangeTouchesEditorImage(range,fillVisualEditorEl())){warnProtectedImage();return;}
 pushFillUndoState();
 range.deleteContents();
 const last=fragment.lastChild;
 range.insertNode(fragment);
 if(last){
   range.setStartAfter(last);
   range.collapse(true);
   sel.removeAllRanges();
   sel.addRange(range);
 }
}

const fillEditor=document.getElementById('fillVisualEditor');
if(fillEditor){
 fillEditor.addEventListener('click',e=>{
   const tableWrap=e.target.closest?.('[data-editor-table]');
   const removeTableBtn=e.target.closest?.('[data-remove-editor-table]');
   if(tableWrap && !removeTableBtn){
     selectEditorTable(tableWrap);
   }else if(!tableWrap){
     clearSelectedEditorTable();
   }

   const add=e.target.closest?.('[data-add-alt]');
   if(add){
     e.preventDefault();
     addFillAlternative(add.closest('.fill-slot'),'');
     return;
   }

   const addSet=e.target.closest?.('[data-add-set-answer]');
   if(addSet){
     e.preventDefault();
     addSetAnswer(addSet.closest('.fill-slot'),'');
     return;
   }

   const removeSet=e.target.closest?.('[data-remove-set-answer]');
   if(removeSet){
     e.preventDefault();
     pushFillUndoState?.();
     removeSet.closest('.fill-set-item')?.remove();
     updatePromptPreview?.();
     return;
   }
   const remove=e.target.closest?.('[data-remove-alt]');
   if(remove){
     e.preventDefault();
     removeFillAlternative(remove);
     return;
   }

   const addMulti=e.target.closest?.('[data-add-multi-answer]');
   if(addMulti){
     e.preventDefault();
     addMultiAnswerEditorItem(addMulti.closest('[data-multi-slot]'),'');
     return;
   }

   const removeMulti=e.target.closest?.('[data-remove-multi-answer]');
   if(removeMulti){
     e.preventDefault();
     pushFillUndoState?.();
     const slot=removeMulti.closest('[data-multi-slot]');
     removeMulti.closest('.multi-answer-editor-item')?.remove();
     refreshMultiAnswerEditorCount(slot);
     updatePromptPreview?.();
     return;
   }

   const removeTable=e.target.closest?.('[data-remove-editor-table]');
   if(removeTable){
     e.preventDefault();
     pushFillUndoState?.();
     const table=removeTable.closest('[data-editor-table]');
     if(table?.querySelector('[data-editor-image],img')&&!confirm('Esta tabela contém imagens. Remover a tabela e as respetivas imagens? Pode desfazer com Ctrl + Z.'))return;
     if(table===selectedEditorTable)clearSelectedEditorTable();
     table?.remove();
     updatePromptPreview?.();
     return;
   }

   const removeImage=e.target.closest?.('[data-remove-editor-image]');
   if(removeImage){
     e.preventDefault();
     removeEditorImage(removeImage);
   }
 });

 fillEditor.addEventListener('change',e=>{
   if(e.target.matches?.('[data-fill-mode]')){
     pushFillUndoState?.();
     applyFillSlotMode(e.target.closest('.fill-slot'),e.target.value);
   }
 });

 fillEditor.addEventListener('cut',e=>{const sel=window.getSelection();if(sel?.rangeCount&&rangeTouchesEditorImage(sel.getRangeAt(0),fillEditor)){e.preventDefault();warnProtectedImage();}});
 fillEditor.addEventListener('dragstart',e=>{if(e.target.closest?.('[data-editor-image]'))e.preventDefault();});
 fillEditor.addEventListener('copy',e=>{
   if(selectedEditorTable){
     e.preventDefault();
     copySelectedEditorTableToClipboard();
     return;
   }

   if(e.target.matches&&e.target.matches('[data-fill-answer],[data-alt-answer],[data-set-answer],[data-multi-answer]')) return;

   const sel=window.getSelection();
   if(!sel || !sel.rangeCount || sel.isCollapsed) return;
   const range=sel.getRangeAt(0);
   if(!fillEditor.contains(range.commonAncestorContainer)) return;

   const fragment=range.cloneContents();
   const text=visualFragmentToClipboardText(fragment);
   if(!text) return;

   e.preventDefault();
   e.clipboardData.setData('text/plain',text);
 });

 fillEditor.addEventListener('paste',async e=>{
   if(e.target.matches&&e.target.matches('[data-fill-answer],[data-alt-answer],[data-set-answer],[data-multi-answer]')){
     setTimeout(updatePromptPreview,0);
     return;
   }

   const imageFiles=[...(e.clipboardData?.files||[])].filter(f=>String(f.type||'').startsWith('image/'));
   if(imageFiles.length){
     e.preventDefault();
     rememberFillEditorRange();
     await insertInlineImageFiles(imageFiles);
     return;
   }

   const text=e.clipboardData?.getData('text/plain');

   // Se a tabela foi copiada dentro deste editor, Ctrl+V duplica a tabela
   // no ponto atual, mesmo que o browser não preserve HTML estruturado.
   if(copiedEditorTableData && (!text || !text.trim())){
     e.preventDefault();
     pasteCopiedEditorTable();
     return;
   }

   if(text===undefined || text===null) return;
   e.preventDefault();
   const fragment=clipboardTextToVisualFragment(text);
   insertVisualFragmentAtSelection(fragment);
   updatePromptPreview();
 });

 fillEditor.addEventListener('input',e=>{
   if(e.target.matches&&e.target.matches('[data-fill-answer],[data-alt-answer],[data-set-answer],[data-multi-answer]')){
     updatePromptPreview();
     return;
   }
   processFillEditorTokens();
 });
 fillEditor.addEventListener('keydown',e=>{
   if(e.target.matches&&e.target.matches('[data-fill-answer]')&&e.key==='Enter'){
     e.preventDefault();
     moveCaretAfterSlot(e.target);
     return;
   }
   if(e.target.matches&&e.target.matches('[data-alt-answer]')&&e.key==='Enter'){
     e.preventDefault();
     addFillAlternative(e.target.closest('.fill-slot'),'');
     return;
   }
   if(e.key==='Enter'&&!e.shiftKey&&!e.ctrlKey&&!e.altKey&&!e.metaKey){
     const bold=visualBoldAtCaret();if(bold){e.preventDefault();pushFillUndoState();placeNormalAfterBold(bold,true);updatePromptPreview();return;}
   }
 });
}


const normalTextBtn=document.getElementById('visualNormalTextBtn');
// A barra pertence exclusivamente ao enunciado multimédia, não ao textarea LaTeX.
normalTextBtn?.addEventListener('pointerdown',()=>rememberFillEditorRange());
normalTextBtn?.addEventListener('mousedown',e=>{rememberFillEditorRange();e.preventDefault();});
normalTextBtn?.addEventListener('click',()=>{
 const editor=fillVisualEditorEl();if(!editor)return;
 const sel=window.getSelection();if(!sel)return;
 const active=sel.rangeCount?sel.getRangeAt(0):null;
 const saved=lastFillEditorRange;
 const usable=r=>r&&editor.contains(r.startContainer)&&editor.contains(r.endContainer);
 let r=usable(active)?active.cloneRange():usable(saved)?saved.cloneRange():null;
 // Não inserir nada dentro dos controlos de resposta ou imagens/tabelas atómicas.
 if(r){const n=r.endContainer,el=n.nodeType===Node.ELEMENT_NODE?n:n.parentElement;if(el?.closest('.fill-slot,[data-multi-slot],[data-editor-image],[data-editor-separator],.editor-table-controls'))r=null;}
 editor.focus({preventScroll:true});
 if(!r){r=document.createRange();r.selectNodeContents(editor);}
 r.collapse(false);sel.removeAllRanges();sel.addRange(r);
 const n=r.startContainer,el=n.nodeType===Node.ELEMENT_NODE?n:n.parentElement;
 const bold=el?.closest('[data-editor-bold]')||visualBoldAtCaret();
 if(bold){
   pushFillUndoState();
   if(bold.contains(r.startContainer)){
     const tail=document.createRange();tail.selectNodeContents(bold);tail.setStart(r.startContainer,r.startOffset);
     if(tail.toString()){const suffix=createBoldNode('',bold.getAttribute('data-editor-bold')!=='2');suffix.appendChild(tail.extractContents());bold.after(suffix);}
   }
   placeNormalAfterBold(bold,false);updatePromptPreview();
 }
 else rememberFillEditorRange();
});
const openTableBuilderBtn=document.getElementById('openTableBuilderBtn');
const tableBuilder=document.getElementById('tableBuilder');
const confirmInsertTableBtn=document.getElementById('confirmInsertTableBtn');
const cancelInsertTableBtn=document.getElementById('cancelInsertTableBtn');

function closeTableBuilder(){
 tableBuilder?.classList.add('hidden');
}

openTableBuilderBtn?.addEventListener('mousedown',()=>{
 rememberFillEditorRange();
});

openTableBuilderBtn?.addEventListener('click',()=>{
 rememberFillEditorRange();
 tableBuilder?.classList.remove('hidden');
 document.getElementById('tableColumnCount')?.focus();
});

cancelInsertTableBtn?.addEventListener('click',closeTableBuilder);

confirmInsertTableBtn?.addEventListener('click',()=>{
 const cols=Math.max(1,Math.min(10,Number(document.getElementById('tableColumnCount')?.value)||1));
 const rows=Math.max(1,Math.min(20,Number(document.getElementById('tableRowCount')?.value)||1));
 const rowLabels=!!document.getElementById('tableHasRowLabels')?.checked;

 const data={
   headers:Array.from({length:cols},(_,i)=>`Coluna ${i+1}`),
   rowLabels,
   rows:Array.from({length:rows},(_,r)=>({
     name:rowLabels?`Linha ${r+1}`:'',
     cells:Array.from({length:cols},()=> '')
   }))
 };

 pushFillUndoState?.();
 insertTableAtCaret(data);
 closeTableBuilder();
 updatePromptPreview();
});

const inlineImageBtn=document.getElementById('insertInlineImageBtn');
const inlineImageFile=document.getElementById('inlineImageFile');

if(fillEditor){
 ['mouseup','keyup','input','focus'].forEach(evt=>{
   fillEditor.addEventListener(evt,rememberFillEditorRange);
 });
}

if(inlineImageBtn&&inlineImageFile){
 inlineImageBtn.addEventListener('mousedown',()=>{
   rememberFillEditorRange();
 });
 inlineImageBtn.addEventListener('click',()=>{
   inlineImageFile.value='';
   inlineImageFile.click();
 });
 inlineImageFile.addEventListener('change',async e=>{
   await insertInlineImageFiles(e.target.files);
   e.target.value='';
 });
}

document.getElementById('imageFile').addEventListener('change',e=>{
 const f=e.target.files[0];
 if(!f)return;
 const r=new FileReader();generalImageReads++;
 r.onload=()=>{
   if(document.getElementById('imageFile').files[0]!==f)return;
   currentImage=r.result;
   document.getElementById('preview').innerHTML=`<img data-image-zoom="1" tabindex="0" role="button" title="Ampliar imagem" aria-label="Ampliar imagem do enunciado" src="${currentImage}">`;
   updateGeneralImageRemoveButton();
 };
 r.onerror=()=>saveMsg('Não foi possível ler a imagem selecionada.',false);
 r.onloadend=()=>{generalImageReads--;};
 r.readAsDataURL(f);
});

function updateGeneralImageRemoveButton(){
 const btn=document.getElementById('removeGeneralImageBtn');
 if(!btn)return;
 btn.classList.toggle('hidden',!currentImage);
}

function removeGeneralImage(){
 currentImage='';
 const input=document.getElementById('imageFile');
 const preview=document.getElementById('preview');
 if(input)input.value='';
 if(preview)preview.innerHTML='';
 updateGeneralImageRemoveButton();
}

document.getElementById('removeGeneralImageBtn')?.addEventListener('click',removeGeneralImage);


function saveMsg(msg,ok){const e=document.getElementById('saveMessage');e.className='feedback '+(ok?'ok':'bad');e.textContent=msg}
async function uploadImageIfNeeded(){if(!currentImage||!currentImage.startsWith('data:'))return currentImage;const file=document.getElementById('imageFile').files[0],filename=file?.name||'imagem.png';const r=await fetch('/api/upload-image',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({filename,dataUrl:currentImage})});if(!r.ok)throw new Error('Não foi possível guardar a imagem.');const data=await r.json();if(typeof data.path!=='string'||!data.path.startsWith('imagens/'))throw new Error('O servidor não confirmou a referência da imagem.');return data.path}
// Save uses the already loaded question collection. Refresh affected queues from
// their persisted ID-based progress, without a second HTTP GET or bank rebuild.
function refreshAfterQuestionSave(previous,next){
 const affected=new Set([previous?.grupo||'teoria',next?.grupo||'teoria']);
 if(!previous)affected.delete('teoria');
 affected.add(next?.grupo||'teoria');
 const road=affected.has('teoria')||affected.has('pratica');
 if(affected.has('teoria')){
   rebuildTrainingForCategoryFilter('theory');
   syncCategorySuggestions('theory');
 }
 if(affected.has('pratica')){
   rebuildTrainingForCategoryFilter('practice');
   syncCategorySuggestions('practice');
 }
 if(road){
   renderCategoryGameSelection();
   if(categoryGame.active&&affected.has(categoryGame.mode==='practice'?'pratica':'teoria')){
     loadCategoryGameSession(categoryGame.mode,categoryGame.selected);
     updateCategoryGameStats();nextCategoryGameQuestion(true);
   }
 }
 if(affected.has('croata')){
   loadCroatianProgress();currentCroatianId=null;previousCroatianId=null;currentCroatianChoiceOrder=[];
   document.getElementById('croatianQuiz')?.replaceChildren();updateCroatianStats();
 }
 if(affected.has('fisica')){
   loadPhysicsProgress();renderPhysicsTrainingCategories();updatePhysicsStats();
 }
 syncQuestionCategorySuggestions();
}
let questionSaveInFlight=false;
async function saveQuestion(){
 if(!IS_ADMIN||questionWriteBusy())return;
 if(inlineImageUploads||generalImageReads){saveMsg('Ainda há imagens a carregar. Aguarde a conclusão antes de guardar.',false);return;}
 if(!durableStores.questions.revision){saveMsg('Base não carregada com segurança. Verifique o servidor antes de gravar.',false);return;}
 questionSaveInFlight=true;
 const editorDuringSave=document.getElementById('editor');if(editorDuringSave)editorDuringSave.inert=true;
 const saveButton=document.querySelector('#editor button[onclick="saveQuestion()"]');
 if(saveButton){saveButton.disabled=true;saveButton.textContent='A guardar…';}
 try{
  if(!IS_ADMIN)return;const tipo=document.getElementById('type').value;let pergunta='',fillData=null;
  const area=document.getElementById('questionArea')?.value||'teoria';
  const rawPhysicsFormula=(document.getElementById('physicsFormulaLatex')?.value||'');
  const physicsFormula=(area==='fisica'&&tipo==='fill'&&rawPhysicsFormula.trim())?rawPhysicsFormula:'';
  // Capture the complete editor BEFORE validation, upload or normalization.
  const id=document.getElementById('editId').value||(newQuestionId??=freshRecordId('q'));
  const previousQuestion=questions.find(x=>x.id===id);
  await saveQuestionEditorDraft('tentativa',true);
  fillData=serializeFillEditor();
  pergunta=fillData.pergunta;
  // An existing image must never silently disappear from an edited record.
  if(previousQuestion){
    const before=[...serializedImagePaths(previousQuestion.pergunta),...serializedImagePaths(previousQuestion.fisica_formula_latex)],after=[...serializedImagePaths(pergunta),...serializedImagePaths(physicsFormula)];
    const remaining=new Map();for(const path of after)remaining.set(path,(remaining.get(path)||0)+1);
    const missing=before.filter(path=>{const n=remaining.get(path)||0;if(!n)return true;remaining.set(path,n-1);return false;});
    if(missing.length&&!confirm(`A versão guardada contém ${missing.length} imagem(ns) que já não aparecem neste enunciado. Confirma que as removeu intencionalmente? Se não, escolha Cancelar e recupere o rascunho.`)){
      saveMsg('Gravação cancelada para proteger as imagens existentes. O rascunho foi conservado.',false);return;
    }
  }
  if(rawPhysicsFormula.trim()&&!physicsFormula){saveMsg('Existe conteúdo no editor LaTeX. Volte à área Física / Preencher espaços para o conservar, ou remova-o explicitamente antes de alterar o tipo de pergunta. O rascunho foi conservado.',false);return;}
  if(tipo!=='fill'&&((fillData.campos_resposta||[]).length||(fillData.respostas_multiplas||[]).length)){saveMsg('O enunciado contém campos de preenchimento. Escolha Preencher espaços ou remova esses campos explicitamente. O rascunho foi conservado.',false);return;}
  const legacyFormulaFields=!!(previousQuestion?.fisica_formula_latex&&JSON.stringify(previousQuestion.campos_resposta||[])===JSON.stringify(fillData.campos_resposta||[])&&JSON.stringify(previousQuestion.respostas_multiplas||[])===JSON.stringify(fillData.respostas_multiplas||[]));
  if(physicsFormula&&!legacyFormulaFields&&((fillData.campos_resposta||[]).length||(fillData.respostas_multiplas||[]).length)){saveMsg('Há campos de resposta no enunciado visual e no LaTeX. Para não perder respostas, coloque todos os campos num único dos dois editores. O rascunho foi conservado.',false);return;}
  if(!pergunta.trim()&&physicsFormula)pergunta='****Fórmula de Física****';
  if(!pergunta.trim()){saveMsg('Escreva o enunciado.',false);return}
  const chapter=area==='fisica'?(document.getElementById('physicsEditorChapter')?.value||''):'';
  if(area==='fisica'){
    const required=!previousQuestion||previousQuestion.grupo!=='fisica'||!!physicsChapterOf(previousQuestion);
    if((required&&!chapter)||(chapter&&!physicsChapterNames().includes(chapter))){saveMsg('Selecione um capítulo para a pergunta de Física.',false);document.getElementById('physicsEditorChapter')?.focus();return;}
  }
  const q={id,categoria:document.getElementById('category').value.trim()||'Sem categoria',tipo,pergunta,grupo:area,explicacao:document.getElementById('explanation').value.trim(),imagem:await uploadImageIfNeeded()};
  if(q.grupo==='fisica'){
    if(chapter)q.capitulo=chapter;
    q.fisica_tipo=document.getElementById('physicsKind')?.value||previousQuestion?.fisica_tipo||'derivada';
    q.fisica_foco=document.getElementById('physicsFocus')?.value?.trim()||previousQuestion?.fisica_foco||'';
    q.fisica_formula_latex=physicsFormula;
    if(physicsFormula){
      const markers=physicsFormulaMarkers(physicsFormula);
      if(!markers.length){saveMsg('Na fórmula de Física, marque pelo menos um espaço com [[...]].',false);return;}
      if(markers.some(m=>!m.answers.length)){saveMsg('Todos os espaços [[...]] da fórmula precisam da resposta correta.',false);return;}
      const units=physicsUnitEditorValues();
      const requireUnit=!!document.getElementById('physicsRequireUnit')?.checked;
      const requireName=!!document.getElementById('physicsRequireName')?.checked;
      if(requireUnit&&!units.length){saveMsg('Indique a unidade correta da pergunta de Física.',false);return;}
      const physicsNames=physicsEditorNames.map(x=>String(x||'').trim()).filter(Boolean);
      if(requireName&&!physicsNames.length){saveMsg('Adicione pelo menos um nome para a grandeza / elemento em foco.',false);return;}
      q.fisica_formula_latex=physicsFormula;
      q.fisica_unidades=units;
      q.fisica_nomes=[...physicsNames];
      q.fisica_exige_nome=requireName;
      q.fisica_exige_unidade=requireUnit;
    }
  }
  if(tipo==='fill'){
    q.respostas=fillData.respostas;
    q.respostas_multiplas=fillData.respostas_multiplas||[];
    q.campos_resposta=fillData.campos_resposta||[];

    if(q.grupo==='fisica'&&q.fisica_formula_latex){
      // A fórmula visual e a unidade são os campos de resposta desta pergunta.
      // Preserve already existing legacy fields; never silently erase them.
      if(!legacyFormulaFields){q.respostas=[];q.respostas_multiplas=[];q.campos_resposta=[];}
    }else if(!q.campos_resposta.length){
      saveMsg('Crie pelo menos um campo [[]] no enunciado.',false);
      return;
    }

    const invalid=(q.grupo==='fisica'&&q.fisica_formula_latex)?-1:q.campos_resposta.findIndex(c=>{
      if(c.modo==='set')return !Array.isArray(c.respostas)||c.respostas.length<2;
      return !Array.isArray(c.respostas)||!c.respostas.length;
    });

    if(invalid>=0){
      const c=q.campos_resposta[invalid];
      saveMsg(
        c?.modo==='set'
          ? `O campo ${invalid+1} em modo Conjunto sem ordem precisa de pelo menos duas respostas obrigatórias.`
          : `Falta indicar a resposta correta do campo ${invalid+1}.`,
        false
      );
      return;
    }
  }
  else if(tipo==='choice'){q.opcoes=[...document.querySelectorAll('.choice-option-input')].map(x=>x.value.trim());if(q.opcoes.length<2){saveMsg('Crie pelo menos duas respostas.',false);return}if(q.opcoes.some(x=>!x)){saveMsg('Preencha todas as respostas que escolheu.',false);return}q.resposta_correta=Number(document.getElementById('choiceAnswer').value)}
  else{q.frase_correta=document.getElementById('statementCorrect').value==='true';q.palavra_errada=document.getElementById('wrongWord').value.trim();q.palavra_correta=document.getElementById('correctWord').value.trim();if(!q.frase_correta&&(!q.palavra_errada||!q.palavra_correta)){saveMsg('Indique a palavra errada e a correta.',false);return}}
  const idx=questions.findIndex(x=>x.id===id),wasEditing=idx>=0&&!!questionEditContext;
  const next=questions.slice();if(idx>=0)next[idx]=q;else next.push(q);
  // Não substituir as escolhas explícitas do editor pelos exemplos originais.
  recordPendingQuestion(q);
  await persistQuestions(next);
  clearPendingQuestion(q.id);
  questions=next;
  // Retain a recoverable editor snapshot even after confirmed saves.
  try{await saveQuestionEditorDraft('guardada',true);}catch(e){console.warn('Cópia local pós-gravação:',e);}
  // The server has acknowledged the write; preserve the saved data even if a UI refresh fails.
  try{
    refreshAfterQuestionSave(previousQuestion,q);
    clearEditor(false);
    if(wasEditing){returnToEditedQuestion(id,true);const status=document.getElementById('modeStatus');if(status)status.textContent='Modo administrador local — última gravação confirmada no disco.';}else saveMsg('Pergunta gravada e verificada em data/perguntas.json.',true);
  }catch(uiError){console.error(uiError);saveMsg('Pergunta gravada. Atualize a página se a lista não estiver atualizada.',true);}
 }catch(e){saveMsg(e.message,false)}
 finally{questionSaveInFlight=false;if(editorDuringSave)editorDuringSave.inert=false;if(saveButton){saveButton.disabled=false;saveButton.textContent='Guardar pergunta';}}
}
function clearEditor(returnAfterCancel=true){
 if(returnAfterCancel&&(questionSaveInFlight||inlineImageUploads||generalImageReads))return;
 if(!questionSaveInFlight)preserveEditorBeforeSwitch();
 if(physicsLiveModel?.edit)physicsLiveCloseBlock(physicsLiveModel,false);
 physicsLatexImageStatus('');
 if(document.getElementById('physicsLiveWorkspace')?.classList.contains('physics-live-expanded'))togglePhysicsLiveExpanded(false);
 newQuestionId=null;
 const cancelTarget=returnAfterCancel&&questionEditContext?questionEditContext.id:null;
 document.getElementById('editorTitle').textContent='Criar nova pergunta';
 ['editId','category','physicsEditorChapter','prompt','explanation','wrongWord','correctWord','physicsFocus','physicsFormulaLatex','physicsUnit','physicsUnitAlternatives'].forEach(id=>{const el=document.getElementById(id);if(el)el.value=''});
 physicsEditorSetNames([]);physicsEditorUnitTargetId='physicsUnit';
 const pk=document.getElementById('physicsKind');if(pk)pk.value='original';
 physicsSetEditorRequirements(true,true);
 document.getElementById('type').value='fill';
 document.getElementById('questionArea').value='teoria';document.getElementById('choiceCount').value='4';document.getElementById('statementCorrect').value='false';document.getElementById('imageFile').value='';document.getElementById('preview').innerHTML='';document.getElementById('fillVisualEditor').innerHTML='';resetFillUndoHistory();lastFillEditorRange=null;clearSelectedEditorTable();copiedEditorTableData=null;currentImage='';updateGeneralImageRemoveButton();renderChoiceEditor([],0);toggleFields();const msg=document.getElementById('saveMessage');if(msg)msg.className='feedback';updatePromptPreview();
 if(cancelTarget)returnToEditedQuestion(cancelTarget,false);else if(returnAfterCancel){questionEditContext=null;updateEditorSecondaryButton()}
 physicsHistoryReset();resetQuestionDraftBaseline();
}

function repairAnswerFieldMetadata(q){
 if(!q || q.tipo!=='fill')return q;

 const markerMatches=[...String(q.pergunta||'').matchAll(/\[\[(\d+)\]\]/g)];
 const highest=markerMatches.reduce((m,x)=>Math.max(m,Number(x[1])||0),0);

 if(!Array.isArray(q.campos_resposta))q.campos_resposta=[];

 for(let pos=0;pos<highest;pos++){
   if(!q.campos_resposta[pos]){
     q.campos_resposta[pos]={
       modo:'single',
       respostas:Array.isArray(q.respostas?.[pos])?q.respostas[pos]:[]
     };
   }
 }

 return q;
}

function editQuestion(id){
 if(questionSaveInFlight||inlineImageUploads||generalImageReads)return;
 const q=repairAnswerFieldMetadata(questions.find(x=>x.id===id));if(!q)return;loadQuestionIntoEditor(q,true);
}
function loadQuestionIntoEditor(q,existing){
 preserveEditorBeforeSwitch();
 if(physicsLiveModel?.edit)physicsLiveCloseBlock(physicsLiveModel,false);
 physicsLatexImageStatus('');
 if(document.getElementById('physicsLiveWorkspace')?.classList.contains('physics-live-expanded'))togglePhysicsLiveExpanded(false);
 if(existing)captureQuestionEditContext(q.id);else questionEditContext=null;
 document.querySelector('[data-panel="editor"]').click();document.getElementById('editorTitle').textContent='Editar pergunta';document.getElementById('editId').value=q.id;document.getElementById('category').value=q.categoria||'';document.getElementById('type').value=q.tipo;
 document.getElementById('questionArea').value=q.grupo||'teoria';document.getElementById('explanation').value=q.explicacao||'';
 document.getElementById('prompt').value='';
 if(q.grupo!=='fisica'){for(const id of ['physicsFormulaLatex','physicsFocus','physicsUnit','physicsUnitAlternatives']){const el=document.getElementById(id);if(el)el.value='';}physicsEditorSetNames([]);}
 loadFillVisualEditor(q.pergunta||'',q.respostas||[],q.respostas_multiplas||[],q.campos_resposta||[]);
 if(q.tipo==='choice'){const count=Math.max(2,Math.min(8,(q.opcoes||[]).length||4));document.getElementById('choiceCount').value=String(count);renderChoiceEditor(q.opcoes||[],q.resposta_correta||0)}
 if(q.tipo==='correct'){document.getElementById('statementCorrect').value=String(!!q.frase_correta);document.getElementById('wrongWord').value=q.palavra_errada||'';document.getElementById('correctWord').value=q.palavra_correta||''}
 if(q.grupo==='fisica'){
   ensurePhysicsFormulaMetadata(q);
   const pk=document.getElementById('physicsKind'),pf=document.getElementById('physicsFocus'),pl=document.getElementById('physicsFormulaLatex'),pu=document.getElementById('physicsUnit'),pa=document.getElementById('physicsUnitAlternatives');
   if(pk)pk.value=q.fisica_tipo||'derivada';if(pf)pf.value=q.fisica_foco||'';if(pl)pl.value=q.fisica_formula_latex||'';
   const units=q.fisica_unidades||q.respostas?.[1]||[];if(pu)pu.value=units[0]||'';if(pa)pa.value=units.slice(1).join(' | ');
   physicsEditorSetNames(physicsNamesForQuestion(q));physicsEditorUnitTargetId='physicsUnit';
   physicsSetEditorRequirements(physicsRequiresName(q),physicsRequiresUnit(q));
 }
 currentImage=q.imagem||'';document.getElementById('preview').innerHTML=q.imagem?`<img data-image-zoom="1" tabindex="0" role="button" title="Ampliar imagem" aria-label="Ampliar imagem do enunciado" src="${q.imagem}">`:'';updateGeneralImageRemoveButton();toggleFields();syncPhysicsEditorChapter();document.getElementById('physicsEditorChapter').value=q.grupo==='fisica'?physicsChapterOf(q):'';updatePromptPreview();updateEditorSecondaryButton();window.scrollTo({top:0,behavior:'smooth'});physicsHistoryReset();resetQuestionDraftBaseline();
}
async function deleteQuestion(id){
 if(!IS_ADMIN||questionWriteBusy())return;
 if(!confirm('Apagar esta pergunta? Será criada uma cópia de segurança antes da eliminação.'))return;
 const q=questions.find(x=>String(x.id)===String(id));if(!q)return;
 const next=questions.filter(x=>String(x.id)!==String(id));
 try{await persistQuestions(next,physicsChapterCatalogue,[String(id)]);questions=next;masteredQuestionIds.delete(String(id));saveTrainingProgress();pruneTrainingProgress();
 rebuildTrainingForCategoryFilter('theory');rebuildTrainingForCategoryFilter('practice');
 loadCroatianProgress();currentCroatianId=null;previousCroatianId=null;document.getElementById('croatianQuiz')?.replaceChildren();updateCroatianStats();
 loadPhysicsProgress();renderPhysicsTrainingCategories();updatePhysicsStats();
 renderCategoryGameSelection();if(categoryGame.active){loadCategoryGameSession(categoryGame.mode,categoryGame.selected);updateCategoryGameStats();nextCategoryGameQuestion(true);}
 renderVisibleQuestionBank();}catch(e){bankWriteError(e);}
}

function renderCategoryGameQuiz(){
  const q=currentCategoryGameQuestion();
  if(!q){nextCategoryGameQuestion();return;}

  const i=questions.findIndex(x=>String(x.id)===String(q.id));
  let controls='';

  if(q.tipo==='fill'){
    controls=`<div class="actions"><button class="primary" onclick="categoryCheckFill(${i})">Corrigir resposta</button><button type="button" class="secondary" onclick="categoryCheckFill(${i},true)">Não quero responder</button><span class="small" data-answer-completion-message role="status" aria-live="polite"></span></div>`;
  }

  if(q.tipo==='choice'){
    categoryGame.choiceOrder=shuffledChoiceOrder(q);
    controls=categoryGame.choiceOrder.map((originalIndex,displayIndex)=>
      `<button class="choice" data-original-index="${originalIndex}" onclick="categoryCheckChoice(${i},${originalIndex},this)">${String.fromCharCode(65+displayIndex)}. ${esc(q.opcoes[originalIndex])}</button>`
    ).join('');
  }else{
    categoryGame.choiceOrder=[];
  }

  if(q.tipo==='correct'){
    controls=`<div id="cyn${i}" class="actions">
      <button class="secondary" onclick="categoryCorrectStep(${i},true,this)">Sim, está certa</button>
      <button class="secondary" onclick="categoryCorrectStep(${i},false,this)">Não, está errada</button>
    </div>
    <div id="cfix${i}" class="ans hidden">
      Altere <strong>${esc(q.palavra_errada||'')}</strong> para
      <input id="cfixInput${i}" class="blank" value="${esc(q.palavra_errada||'')}">
      <button class="primary" onclick="categoryFinishCorrection(${i})">Validar</button>
    </div>`;
  }

  const remaining=categoryGameBasePool().length-categoryGame.correct;

  document.getElementById('categoryGameQuiz').innerHTML=`
    <div class="card" id="cq${i}" data-done="0">
      <div class="toolbar" style="margin-bottom:10px">
        <span class="tag">${esc(q.categoria)}</span>
        <span class="pill">Faltam dominar: ${remaining}</span>
      </div>
      ${q.imagem?`<div class="img"><img data-image-zoom="1" tabindex="0" role="button" title="Ampliar imagem" aria-label="Ampliar imagem do enunciado" src="${esc(q.imagem)}" alt="Imagem da questão"></div>`:''}
      <div class="q">${promptHTML(q)}</div>
      ${controls}
      <div id="cfb${i}" class="feedback"></div>
      <div id="cnext${i}" class="actions hidden" style="margin-top:12px">
        <button class="primary" onclick="nextCategoryGameQuestion()">Próxima pergunta →</button>
      </div>
    </div>`;

  setTimeout(()=>{
    const card=document.getElementById('cq'+i);
    categoryBindSetFields(card,i);
    categoryBindLegacyMulti(card,i);
    categoryBindNormalFill(card,i);
  },0);
}

function categoryFillComplete(card,q){
  const normal=[...card.querySelectorAll('input[data-pos]')].every(inp=>{
    if(inp.dataset.validated!=='1')return false;
    const pos=Number(inp.dataset.pos);
    const field=q.campos_resposta?.[pos];
    const accepted=(field?.modo==='single'?field.respostas:q.respostas?.[pos])||[];
    return accepted.map(normAnswer).includes(normAnswer(inp.dataset.originalValue??inp.value));
  });

  const sets=[...card.querySelectorAll('[data-set-pos]')].every(slot=>{
    const pos=Number(slot.dataset.setPos);
    const total=getSetFieldValues(q,pos).length;
    const used=(slot.dataset.used||'').split(',').filter(Boolean).length;
    return total>0&&used===total;
  });

  const legacy=[...card.querySelectorAll('[data-multi-pos]')].every(slot=>{
    const pos=Number(slot.dataset.multiPos);
    const total=getMultiSlotValues(q,pos).length;
    const used=(slot.dataset.used||'').split(',').filter(Boolean).length;
    return total>0&&used===total;
  });

  return normal&&sets&&legacy;
}

function categoryMaybeFinishFill(i){
  const card=document.getElementById('cq'+i);
  const q=questions[i];
  if(!card||!q||card.dataset.done==='1')return;
  if(categoryFillComplete(card,q)){
    lockFillQuestion(card);
    if(categoryGameRegisterAttempt(i,true))categoryGameFeedback(i,true,q.explicacao);
  }
}

function categoryValidateSingleFill(i,input){
  const card=document.getElementById('cq'+i);
  const q=questions[i];
  if(!card||!q||!input||card.dataset.done==='1'||input.dataset.validated==='1')return;

  const value=input.value.trim();
  if(!value)return;

  const pos=Number(input.dataset.pos);
  const field=q.campos_resposta?.[pos];
  const respostas=field?.modo==='single'?(field.respostas||[]):(q.respostas?.[pos]||[]);
  const hit=respostas.map(normAnswer).includes(normAnswer(value));

  input.dataset.validated='1';
  input.dataset.originalValue=value;
  input.disabled=true;

  const verify=card.querySelector(`[data-verify-pos="${pos}"]`);
  if(verify)verify.disabled=true;

  input.classList.remove('fill-result-correct','fill-result-wrong');

  if(hit){
    input.classList.add('fill-result-correct');
    input.title='Resposta correta';
    categoryMaybeFinishFill(i);
    return;
  }

  const correctValue=respostas[0]||'';
  input.classList.add('fill-result-wrong');
  input.value=correctValue;
  input.title=value?`A sua resposta: ${value} | Correta: ${correctValue}`:`Resposta correta: ${correctValue}`;

  revealAllRemainingFillAnswers(card,q);
  lockFillQuestion(card);
  if(categoryGameRegisterAttempt(i,false))categoryGameFeedback(i,false,q.explicacao);
}

function categoryBindNormalFill(card,i){
  if(!card)return;
  card.querySelectorAll('[data-verify-pos]').forEach(button=>{
    if(button.dataset.categoryBound==='1')return;
    button.dataset.categoryBound='1';
    button.addEventListener('click',()=>{
      const pos=Number(button.dataset.verifyPos);
      const input=card.querySelector(`input[data-pos="${pos}"]`);
      categoryValidateSingleFill(i,input);
    });
  });
}

function categoryCheckFill(i,skip=false){
 const q=questions[i],card=document.getElementById('cq'+i);
 if(!q||!card||card.dataset.done==='1')return;
 if(skip){
   answerCompletionMessage(card,'');
   revealAllRemainingFillAnswers(card,q);
   lockFillQuestion(card);
   if(categoryGameRegisterAttempt(i,false))categoryGameFeedback(i,false,q.explicacao);
   return;
 }
 if(!allTrainingFillEntriesPresent(card,q))return;
 for(const input of card.querySelectorAll('input[data-pos]')){
   if(input.dataset.validated==='1')continue;
   categoryValidateSingleFill(i,input);
   if(card.dataset.done==='1')return;
 }
 categoryMaybeFinishFill(i);
}
function categorySubmitSetAnswer(i,pos){
  const card=document.getElementById('cq'+i);
  const q=questions[i];
  if(!card||!q||card.dataset.done==='1')return;

  const slot=card.querySelector(`[data-set-pos="${pos}"]`);
  const input=slot?.querySelector('[data-set-input]');
  if(!slot||!input||input.disabled)return;

  const value=input.value.trim();
  if(!value)return;

  const values=getSetFieldValues(q,pos);
  const used=(slot.dataset.used||'').split(',').filter(Boolean).map(Number);

  const duplicate=values.findIndex((v,idx)=>used.includes(idx)&&normAnswer(v)===normAnswer(value));
  if(duplicate>=0){
    input.value='';
    input.placeholder='Resposta já indicada';
    return;
  }

  const matched=values.findIndex((v,idx)=>!used.includes(idx)&&normAnswer(v)===normAnswer(value));

  if(matched<0){
    input.classList.add('multi-train-wrong');
    revealAllRemainingFillAnswers(card,q);
    lockFillQuestion(card);
    if(categoryGameRegisterAttempt(i,false))categoryGameFeedback(i,false,q.explicacao);
    return;
  }

  used.push(matched);
  slot.dataset.used=used.join(',');

  const accepted=slot.querySelector('[data-set-accepted]');
  if(accepted){
    const chip=document.createElement('span');
    chip.className='multi-train-chip';
    chip.textContent=values[matched];
    accepted.appendChild(chip);
  }

  const counter=slot.querySelector('[data-set-counter]');
  if(counter)counter.textContent=`${used.length}/${values.length}`;
  input.value='';

  if(used.length===values.length){
    input.disabled=true;
    slot.querySelector('[data-set-submit]')?.setAttribute('disabled','disabled');
  }

  categoryMaybeFinishFill(i);
}

function categoryBindSetFields(card,i){
  if(!card)return;
  card.querySelectorAll('[data-set-pos]').forEach(slot=>{
    const pos=Number(slot.dataset.setPos);
    const input=slot.querySelector('[data-set-input]');
    const btn=slot.querySelector('[data-set-submit]');

    if(input&&!input.dataset.categoryBound){
      input.dataset.categoryBound='1';
      input.addEventListener('keydown',e=>{
        if(e.key==='Enter'){
          e.preventDefault();
          categorySubmitSetAnswer(i,pos);
        }
      });
    }

    if(btn&&!btn.dataset.categoryBound){
      btn.dataset.categoryBound='1';
      btn.addEventListener('click',()=>categorySubmitSetAnswer(i,pos));
    }
  });
}

function categorySubmitLegacyMulti(i,pos){
  const card=document.getElementById('cq'+i);
  const q=questions[i];
  if(!card||!q||card.dataset.done==='1')return;

  const slot=card.querySelector(`[data-multi-pos="${pos}"]`);
  const input=slot?.querySelector('[data-multi-input]');
  if(!slot||!input||input.disabled)return;

  const value=input.value.trim();
  if(!value)return;

  const values=getMultiSlotValues(q,pos);
  const used=(slot.dataset.used||'').split(',').filter(Boolean).map(Number);
  const duplicate=values.findIndex((v,idx)=>used.includes(idx)&&normAnswer(v)===normAnswer(value));

  if(duplicate>=0){
    input.value='';
    input.placeholder='Resposta já indicada';
    return;
  }

  const matched=values.findIndex((v,idx)=>!used.includes(idx)&&normAnswer(v)===normAnswer(value));
  if(matched<0){
    input.classList.add('multi-train-wrong');
    revealAllRemainingFillAnswers(card,q);
    lockFillQuestion(card);
    if(categoryGameRegisterAttempt(i,false))categoryGameFeedback(i,false,q.explicacao);
    return;
  }

  used.push(matched);
  slot.dataset.used=used.join(',');

  const accepted=slot.querySelector('[data-multi-accepted]');
  if(accepted){
    const chip=document.createElement('span');
    chip.className='multi-train-chip';
    chip.textContent=values[matched];
    accepted.appendChild(chip);
  }

  const counter=slot.querySelector('[data-multi-counter]');
  if(counter)counter.textContent=`${used.length}/${values.length}`;
  input.value='';

  if(used.length===values.length){
    input.disabled=true;
    slot.querySelector('[data-multi-submit]')?.setAttribute('disabled','disabled');
  }

  categoryMaybeFinishFill(i);
}

function categoryBindLegacyMulti(card,i){
  if(!card)return;
  card.querySelectorAll('[data-multi-pos]').forEach(slot=>{
    const pos=Number(slot.dataset.multiPos);
    const input=slot.querySelector('[data-multi-input]');
    const btn=slot.querySelector('[data-multi-submit]');

    if(input&&!input.dataset.categoryBound){
      input.dataset.categoryBound='1';
      input.addEventListener('keydown',e=>{
        if(e.key==='Enter'){
          e.preventDefault();
          categorySubmitLegacyMulti(i,pos);
        }
      });
    }

    if(btn&&!btn.dataset.categoryBound){
      btn.dataset.categoryBound='1';
      btn.addEventListener('click',()=>categorySubmitLegacyMulti(i,pos));
    }
  });
}

function categoryCheckChoice(i,originalIndex,btn){
  const q=questions[i];
  const ok=originalIndex===q.resposta_correta;
  if(!categoryGameRegisterAttempt(i,ok))return;

  document.querySelectorAll(`#cq${i} .choice`).forEach(b=>{
    b.disabled=true;
    const optionIndex=Number(b.dataset.originalIndex);
    if(optionIndex===q.resposta_correta)b.style.background='#ecfdf3';
    if(optionIndex===originalIndex&&!ok)b.style.background='#fef3f2';
  });

  categoryGameFeedback(i,ok,q.explicacao);
}

function categoryCorrectStep(i,yes,btn){
  const q=questions[i];
  const card=document.getElementById('cq'+i);
  if(!card||card.dataset.done==='1')return;

  if(q.frase_correta){
    if(categoryGameRegisterAttempt(i,yes)){
      document.querySelectorAll(`#cyn${i} button`).forEach(b=>b.disabled=true);
      categoryGameFeedback(i,yes,q.explicacao);
    }
    return;
  }

  if(yes){
    if(categoryGameRegisterAttempt(i,false)){
      document.querySelectorAll(`#cyn${i} button`).forEach(b=>b.disabled=true);
      categoryGameFeedback(i,false,q.explicacao);
    }
  }else{
    document.getElementById('cfix'+i)?.classList.remove('hidden');
    document.querySelectorAll(`#cyn${i} button`).forEach(b=>b.disabled=true);
    btn.style.background='#ecfdf3';
  }
}

function categoryFinishCorrection(i){
  const q=questions[i];
  const inp=document.getElementById('cfixInput'+i);
  const card=document.getElementById('cq'+i);
  if(!card||!inp||card.dataset.done==='1')return;

  const ok=normAnswer(inp.value)===normAnswer(q.palavra_correta);
  inp.style.background=ok?'#ecfdf3':'#fef3f2';
  inp.disabled=true;

  if(categoryGameRegisterAttempt(i,ok)){
    categoryGameFeedback(i,ok,q.explicacao);
  }
}




function renderPhysicsQuiz(){
 const q=currentPhysicsQuestion();if(!q){nextPhysicsQuestion();return;}
 const i=questions.findIndex(x=>String(x.id)===String(q.id));let controls='';
 const hasFormula=q.tipo==='fill'&&!!q.fisica_formula_latex;
 if(hasFormula)controls=physicsFormulaQuestionHTML(q,i);
 else if(q.tipo==='fill')controls=`<div class="actions"><button class="primary" onclick="physicsCheckFill(${i})">Corrigir resposta</button><button type="button" class="secondary" onclick="physicsCheckFill(${i},true)">Não quero responder</button><span class="small" data-answer-completion-message role="status" aria-live="polite"></span></div>`;
 if(q.tipo==='choice'){currentPhysicsChoiceOrder=shuffledChoiceOrder(q);controls=currentPhysicsChoiceOrder.map((originalIndex,displayIndex)=>`<button class="choice" data-original-index="${originalIndex}" onclick="physicsCheckChoice(${i},${originalIndex},this)">${String.fromCharCode(65+displayIndex)}. ${esc(q.opcoes[originalIndex])}</button>`).join('');}else currentPhysicsChoiceOrder=[];
 if(q.tipo==='correct')controls=`<div id="phyn${i}" class="actions"><button class="secondary" onclick="physicsCorrectStep(${i},true,this)">Sim, está certa</button><button class="secondary" onclick="physicsCorrectStep(${i},false,this)">Não, está errada</button></div><div id="phfix${i}" class="ans hidden">Altere <strong>${esc(q.palavra_errada||'')}</strong> para <input id="phfixInput${i}" class="blank" value="${esc(q.palavra_errada||'')}"><button class="primary" onclick="physicsFinishCorrection(${i})">Validar</button></div>`;
 const remaining=physicsTrainingPool().length-physicsCorrect;
 const prompt=hasFormula?physicsCleanLegacyPrompt(q):promptHTML(q);
 document.getElementById('physicsQuiz').innerHTML=`<div class="card physics-question-card" id="phq${i}" data-done="0"><div class="toolbar" style="margin-bottom:10px"><div><span class="tag">⚛️ ${esc(q.categoria||'Física')}</span><span class="tag physics-kind-tag">${esc(physicsKindLabel(q))}</span></div><span class="pill">Faltam dominar: ${remaining}</span></div>${q.imagem?`<div class="img"><img data-image-zoom="1" tabindex="0" role="button" title="Ampliar imagem" aria-label="Ampliar imagem do enunciado" src="${esc(q.imagem)}" alt="Imagem da questão"></div>`:''}${prompt?`<div class="q physics-prompt">${prompt}</div>`:''}${controls}<div id="phfb${i}" class="feedback"></div><div id="phnext${i}" class="actions hidden" style="margin-top:12px"><button class="primary" onclick="nextPhysicsQuestion()">Próxima pergunta →</button></div></div>`;
 if(hasFormula){physicsRenderCurrentFormula();setTimeout(()=>{const input=document.querySelector('#phq'+i+' [data-physics-name-input]');if(input&&!input.dataset.bound){input.dataset.bound='1';input.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();physicsSubmitName(i);}});}},0);return;}
 setTimeout(()=>{const card=document.getElementById('phq'+i);physicsBindNormalFill(card,i);physicsBindSetFields(card,i);bindAdditionalLegacyFields(card,i,registerPhysicsAttempt,physicsFeedback,physicsMaybeFinishFill);},0);
}

function physicsCleanLegacyPromptText(q){
 // O editor continua a mostrar o enunciado original, sem o rótulo antigo.
 let text=String(q.pergunta||'');
 text=text.replace(/Indique os nomes e a unidade SI da grandeza do primeiro membro\./g,'Indique uma designação aceite e a unidade SI da grandeza do primeiro membro.');
 if(!physicsRequiresName(q)||!physicsRequiresUnit(q)){
   const instruction=physicsRequiresName(q)?'Indique uma designação aceite da grandeza do primeiro membro.':physicsRequiresUnit(q)?'Indique a unidade SI da grandeza do primeiro membro.':'';
   text=text.replace(/Indique uma designação aceite e a unidade SI da grandeza do primeiro membro\./g,instruction);
 }
 // Separators are content, never a truncation delimiter.
 return text.split(/\r?\n/).filter(line=>!/^\s*\**\s*(?:Símbolo\s*\/\s*grandeza|Grandeza\s*\/\s*elemento) em foco\s*:/i.test(line)).join('\n').trim();
}
function physicsCleanLegacyPrompt(q){
 // Nos exercícios iniciais, os títulos frequentemente contêm a solução.
 // Manter apenas contexto necessário, não a identificação da grandeza.
 const id=String(q.id||'');
 if(Object.prototype.hasOwnProperty.call(PHYSICS_SEED_FORMULAS,id)){
   const context={
     'phy-seed-0040':'Indique o intervalo de valores fisicamente admissíveis.',
     'phy-seed-0041':'Considere um corpo negro ideal.',
     'phy-seed-0097':'Considere um corpo negro ideal.',
     'phy-seed-0073':'O sistema recebe energia sob a forma de calor.',
     'phy-seed-0074':'O sistema perde energia sob a forma de calor.',
     'phy-seed-0075':'O exterior realiza trabalho sobre o sistema.',
     'phy-seed-0076':'O sistema realiza trabalho sobre o exterior.',
     'phy-seed-0084':'Exprima a diferença em graus Celsius.',
     'phy-seed-0085':'Converta para metros.',
     'phy-seed-0086':'Converta para metros.',
     'phy-seed-0087':'Converta para metros quadrados.',
     'phy-seed-0088':'Converta para quilogramas.',
     'phy-seed-0089':'Converta para segundos.',
     'phy-seed-0090':'Converta para segundos.',
     'phy-seed-0091':'Converta para joules.',
     'phy-seed-0092':'Converta para joules.',
     'phy-seed-0093':'Exprima em energia por unidade de tempo.'
   };
   return context[id]?esc(context[id]):'';
 }
 const text=String(q.pergunta||'');
 return text?formatQuestionText(text,false):'';
}

function physicsFeedback(i,ok,text){
 const f=document.getElementById('phfb'+i),q=questions[i];if(!f||!q)return;
 f.className='feedback '+(ok?'ok':'bad');
 if(ok){f.innerHTML='✅ Correto. '+esc(text||'');return;}
 const intro=`❌ Incorreto.${text?` ${esc(text)}`:''}`;
 if(q.tipo==='fill'&&q.fisica_formula_latex){
   const details=['A fórmula mostra agora os elementos corretos.'];
   if(physicsRequiresName(q))details.push('Se não acertou a designação, os nomes aceites aparecem a vermelho.');
   if(physicsRequiresUnit(q))details.push('A unidade correta é apresentada no respetivo campo.');
   f.innerHTML=`${intro}<div style="margin-top:8px"><strong>${details.join(' ')}</strong></div><div style="margin-top:8px"><strong>Esta pergunta voltará a aparecer mais tarde.</strong></div>`;
 }else if(q.tipo==='fill')f.innerHTML=`${intro}<div style="margin-top:8px"><strong>Os campos a vermelho mostram as respostas corretas.</strong></div><div style="margin-top:8px"><strong>Esta pergunta voltará a aparecer mais tarde.</strong></div>`;
 else f.innerHTML=`${intro}<div class="correct-answer-reveal"><div class="correct-answer-title">Resposta correta</div><div class="correct-answer-value">${correctAnswerHTML(q)}</div></div><div style="margin-top:8px"><strong>Esta pergunta voltará a aparecer mais tarde.</strong></div>`;
}
function physicsTablePowerExponent(value){
 const text=String(value??'').trim().replace(/\s/g,'').replace(/−/g,'-');
 const sup={'⁻':'-','⁺':'+','⁰':'0','¹':'1','²':'2','³':'3','⁴':'4','⁵':'5','⁶':'6','⁷':'7','⁸':'8','⁹':'9'};
 const superscript=text.match(/^10([⁻⁺⁰¹²³⁴⁵⁶⁷⁸⁹]+)$/);
 const normalized=superscript?'10^'+[...superscript[1]].map(c=>sup[c]).join(''):text;
 const match=normalized.match(/^10\^(?:\{([+-]?\d+)\}|\(([+-]?\d+)\)|([+-]?\d+))$/);
 if(!match)return null;
 const exponent=Number(match[1]??match[2]??match[3]);
 return Number.isSafeInteger(exponent)?exponent:null;
}
function physicsSingleFieldMatches(q,accepted,value){
 const answers=Array.isArray(accepted)?accepted:[];
 const powerAnswers=String(q?.id)===PHYSICS_METRIC_TABLE_QUESTION.id?answers.map(physicsTablePowerExponent).filter(x=>x!==null):[];
 if(powerAnswers.length){
   const entered=physicsTablePowerExponent(value);
   return entered!==null&&powerAnswers.includes(entered);
 }
 if(String(q?.id)===PHYSICS_METRIC_TABLE_QUESTION.id&&/^(?:km|hm|dam|dm|cm|mm|[µμu]m|nm)$/.test(answers[0]||'')){
   const normalizeSymbol=x=>String(x??'').trim().replace(/μ/g,'µ');
   return answers.some(a=>normalizeSymbol(a)===normalizeSymbol(value));
 }
 return answers.map(normAnswer).includes(normAnswer(value));
}
function physicsFillComplete(card,q){const normal=[...card.querySelectorAll('input[data-pos]')].every(inp=>inp.dataset.validated==='1'&&physicsSingleFieldMatches(q,q.campos_resposta?.[Number(inp.dataset.pos)]?.respostas||q.respostas?.[Number(inp.dataset.pos)]||[],inp.dataset.originalValue??inp.value));const sets=[...card.querySelectorAll('[data-set-pos]')].every(slot=>{const pos=Number(slot.dataset.setPos),total=getSetFieldValues(q,pos).length,used=(slot.dataset.used||'').split(',').filter(Boolean).length;return total>0&&used===total;});return normal&&sets&&trainingLegacyFieldsComplete(card,q);}
function physicsMaybeFinishFill(i){const card=document.getElementById('phq'+i),q=questions[i];if(!card||!q||card.dataset.done==='1')return;if(physicsFillComplete(card,q)){lockFillQuestion(card);if(registerPhysicsAttempt(i,true))physicsFeedback(i,true,q.explicacao);}}
function physicsValidateSingleFill(i,input){const card=document.getElementById('phq'+i),q=questions[i];if(!card||!q||!input||card.dataset.done==='1'||input.dataset.validated==='1')return;const value=input.value.trim();if(!value)return;const pos=Number(input.dataset.pos),field=q.campos_resposta?.[pos],respostas=field?.modo==='single'?(field.respostas||[]):(q.respostas?.[pos]||[]),hit=physicsSingleFieldMatches(q,respostas,value);input.dataset.validated='1';input.dataset.originalValue=value;input.disabled=true;const verify=card.querySelector(`[data-verify-pos="${pos}"]`);if(verify)verify.disabled=true;input.classList.remove('fill-result-correct','fill-result-wrong');if(hit){input.classList.add('fill-result-correct');physicsMaybeFinishFill(i);return;}const correctValue=respostas[0]||'';input.classList.add('fill-result-wrong');input.value=correctValue;input.title=`A sua resposta: ${value} | Correta: ${correctValue}`;revealAllRemainingFillAnswers(card,q);lockFillQuestion(card);if(registerPhysicsAttempt(i,false))physicsFeedback(i,false,q.explicacao);}
function physicsBindNormalFill(card,i){if(!card)return;card.querySelectorAll('[data-verify-pos]').forEach(button=>{if(button.dataset.phBound==='1')return;button.dataset.phBound='1';button.addEventListener('click',()=>{const pos=Number(button.dataset.verifyPos),input=card.querySelector(`input[data-pos="${pos}"]`);physicsValidateSingleFill(i,input);});});}
function physicsSubmitSetAnswer(i,pos){const card=document.getElementById('phq'+i),q=questions[i];if(!card||!q||card.dataset.done==='1')return;const slot=card.querySelector(`[data-set-pos="${pos}"]`),input=slot?.querySelector('[data-set-input]');if(!slot||!input||input.disabled)return;const value=input.value.trim();if(!value)return;const values=getSetFieldValues(q,pos),used=(slot.dataset.used||'').split(',').filter(Boolean).map(Number);const duplicate=values.findIndex((v,idx)=>used.includes(idx)&&normAnswer(v)===normAnswer(value));if(duplicate>=0){input.value='';input.placeholder='Resposta já indicada';return;}const matched=values.findIndex((v,idx)=>!used.includes(idx)&&normAnswer(v)===normAnswer(value));if(matched<0){input.classList.add('multi-train-wrong');revealAllRemainingFillAnswers(card,q);lockFillQuestion(card);if(registerPhysicsAttempt(i,false))physicsFeedback(i,false,q.explicacao);return;}used.push(matched);slot.dataset.used=used.join(',');const accepted=slot.querySelector('[data-set-accepted]');if(accepted){const chip=document.createElement('span');chip.className='multi-train-chip';chip.textContent=values[matched];accepted.appendChild(chip);}const counter=slot.querySelector('[data-set-counter]');if(counter)counter.textContent=`${used.length}/${values.length}`;input.value='';if(used.length===values.length){input.disabled=true;slot.querySelector('[data-set-submit]')?.setAttribute('disabled','disabled');}physicsMaybeFinishFill(i);}
function physicsBindSetFields(card,i){if(!card)return;card.querySelectorAll('[data-set-pos]').forEach(slot=>{const pos=Number(slot.dataset.setPos),input=slot.querySelector('[data-set-input]'),btn=slot.querySelector('[data-set-submit]');if(input&&!input.dataset.phBound){input.dataset.phBound='1';input.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();physicsSubmitSetAnswer(i,pos);}});}if(btn&&!btn.dataset.phBound){btn.dataset.phBound='1';btn.addEventListener('click',()=>physicsSubmitSetAnswer(i,pos));}});}
function bindAdditionalLegacyFields(card,i,register,feedbackFn,finish){
 if(!card)return;
 const q=questions[i];
 card.querySelectorAll('[data-multi-pos]').forEach(slot=>{
   const input=slot.querySelector('[data-multi-input]'),btn=slot.querySelector('[data-multi-submit]');
   if(!input||!btn||btn.dataset.extraLegacyBound)return;
   btn.dataset.extraLegacyBound='1';
   const submit=()=>{
     if(card.dataset.done==='1'||input.disabled)return;
     const value=input.value.trim();if(!value)return;
     const values=getMultiSlotValues(q,Number(slot.dataset.multiPos));
     const used=(slot.dataset.used||'').split(',').filter(Boolean).map(Number);
     if(values.some((v,idx)=>used.includes(idx)&&normAnswer(v)===normAnswer(value))){input.value='';input.placeholder='Resposta já indicada';return;}
     const matched=values.findIndex((v,idx)=>!used.includes(idx)&&normAnswer(v)===normAnswer(value));
     if(matched<0){input.classList.add('multi-train-wrong');revealAllRemainingFillAnswers(card,q);lockFillQuestion(card);if(register(i,false))feedbackFn(i,false,q.explicacao);return;}
     used.push(matched);slot.dataset.used=used.join(',');
     const chip=document.createElement('span');chip.className='multi-train-chip';chip.textContent=values[matched];slot.querySelector('[data-multi-accepted]')?.appendChild(chip);
     const counter=slot.querySelector('[data-multi-counter]');if(counter)counter.textContent=`${used.length}/${values.length}`;
     input.value='';if(used.length===values.length){input.disabled=true;btn.disabled=true;}
     finish(i);
   };
   btn.addEventListener('click',submit);input.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();submit();}});
 });
}

function physicsCheckFill(i,skip=false){
 const q=questions[i],card=document.getElementById('phq'+i);
 if(!q||!card||card.dataset.done==='1')return;
 if(skip){
   answerCompletionMessage(card,'');
   revealAllRemainingFillAnswers(card,q);
   lockFillQuestion(card);
   if(registerPhysicsAttempt(i,false))physicsFeedback(i,false,q.explicacao);
   return;
 }
 if(!allTrainingFillEntriesPresent(card,q))return;
 for(const input of card.querySelectorAll('input[data-pos]')){
   if(input.dataset.validated==='1')continue;
   physicsValidateSingleFill(i,input);
   if(card.dataset.done==='1')return;
 }
 physicsMaybeFinishFill(i);
}
function physicsCheckChoice(i,originalIndex,btn){const q=questions[i],ok=originalIndex===q.resposta_correta;if(!registerPhysicsAttempt(i,ok))return;document.querySelectorAll(`#phq${i} .choice`).forEach(b=>{b.disabled=true;const oi=Number(b.dataset.originalIndex);if(oi===q.resposta_correta)b.style.background='#ecfdf3';if(oi===originalIndex&&!ok)b.style.background='#fef3f2';});physicsFeedback(i,ok,q.explicacao);}
function physicsCorrectStep(i,yes,btn){const q=questions[i],card=document.getElementById('phq'+i);if(!card||card.dataset.done==='1')return;if(q.frase_correta){if(registerPhysicsAttempt(i,yes)){document.querySelectorAll(`#phyn${i} button`).forEach(b=>b.disabled=true);physicsFeedback(i,yes,q.explicacao);}return;}if(yes){if(registerPhysicsAttempt(i,false)){document.querySelectorAll(`#phyn${i} button`).forEach(b=>b.disabled=true);physicsFeedback(i,false,q.explicacao);}}else{document.getElementById('phfix'+i)?.classList.remove('hidden');document.querySelectorAll(`#phyn${i} button`).forEach(b=>b.disabled=true);btn.style.background='#ecfdf3';}}
function physicsFinishCorrection(i){const q=questions[i],inp=document.getElementById('phfixInput'+i),card=document.getElementById('phq'+i);if(!card||!inp||card.dataset.done==='1')return;const ok=normAnswer(inp.value)===normAnswer(q.palavra_correta);inp.style.background=ok?'#ecfdf3':'#fef3f2';inp.disabled=true;if(registerPhysicsAttempt(i,ok))physicsFeedback(i,ok,q.explicacao);}

function renderCroatianQuiz(){
 const q=currentCroatianQuestion();
 if(!q){nextCroatianQuestion();return;}
 const i=questions.findIndex(x=>String(x.id)===String(q.id));
 let controls='';
 if(q.tipo==='fill')controls=`<div class="actions"><button class="primary" onclick="croatianCheckFill(${i})">Corrigir resposta</button><button type="button" class="secondary" onclick="croatianCheckFill(${i},true)">Não quero responder</button><span class="small" data-answer-completion-message role="status" aria-live="polite"></span></div>`;
 if(q.tipo==='choice'){
   currentCroatianChoiceOrder=shuffledChoiceOrder(q);
   controls=currentCroatianChoiceOrder.map((originalIndex,displayIndex)=>`<button class="choice" data-original-index="${originalIndex}" onclick="croatianCheckChoice(${i},${originalIndex},this)">${String.fromCharCode(65+displayIndex)}. ${esc(q.opcoes[originalIndex])}</button>`).join('');
 }else currentCroatianChoiceOrder=[];
 if(q.tipo==='correct')controls=`<div id="hryn${i}" class="actions"><button class="secondary" onclick="croatianCorrectStep(${i},true,this)">Sim, está certa</button><button class="secondary" onclick="croatianCorrectStep(${i},false,this)">Não, está errada</button></div><div id="hrfix${i}" class="ans hidden">Altere <strong>${esc(q.palavra_errada||'')}</strong> para <input id="hrfixInput${i}" class="blank" value="${esc(q.palavra_errada||'')}"><button class="primary" onclick="croatianFinishCorrection(${i})">Validar</button></div>`;
 const remaining=croatianQuestions().length-croatianCorrect;
 document.getElementById('croatianQuiz').innerHTML=`<div class="card" id="hrq${i}" data-done="0"><div class="toolbar" style="margin-bottom:10px"><span class="tag">🇭🇷 ${esc(q.categoria||'Croata')}</span><span class="pill">Faltam dominar: ${remaining}</span></div>${q.imagem?`<div class="img"><img data-image-zoom="1" tabindex="0" role="button" title="Ampliar imagem" aria-label="Ampliar imagem do enunciado" src="${esc(q.imagem)}" alt="Imagem da questão"></div>`:''}<div class="q">${promptHTML(q)}</div>${controls}<div id="hrfb${i}" class="feedback"></div><div id="hrnext${i}" class="actions hidden" style="margin-top:12px"><button class="primary" onclick="nextCroatianQuestion()">Próxima pergunta →</button></div></div>`;
 setTimeout(()=>{
   const card=document.getElementById('hrq'+i);
   croatianBindNormalFill(card,i);
   croatianBindSetFields(card,i);bindAdditionalLegacyFields(card,i,registerCroatianAttempt,croatianFeedback,croatianMaybeFinishFill);
   croatianActiveAnswerInput=card?.querySelector(
     '.train-fill-input:not([disabled]),.multi-train-input:not([disabled]),[data-set-input]:not([disabled]),[data-multi-input]:not([disabled]),[id^="hrfixInput"]:not([disabled])'
   )||null;
 },0);
}

function croatianFeedback(i,ok,text){
 const f=document.getElementById('hrfb'+i),q=questions[i];if(!f||!q)return;
 f.className='feedback '+(ok?'ok':'bad');
 if(ok)f.innerHTML='✅ Correto. '+esc(text||'');
 else if(q.tipo==='fill')f.innerHTML=`❌ Incorreto.${text?` ${esc(text)}`:''}<div style="margin-top:8px"><strong>Os campos a vermelho mostram a resposta correta ou as respostas em falta.</strong></div><div style="margin-top:8px"><strong>Esta pergunta voltará a aparecer mais tarde.</strong></div>`;
 else f.innerHTML=`❌ Incorreto.${text?` ${esc(text)}`:''}<div class="correct-answer-reveal"><div class="correct-answer-title">Resposta correta</div><div class="correct-answer-value">${correctAnswerHTML(q)}</div></div><div style="margin-top:8px"><strong>Esta pergunta voltará a aparecer mais tarde.</strong></div>`;
}

function croatianFillComplete(card,q){
 const normal=[...card.querySelectorAll('input[data-pos]')].every(inp=>inp.dataset.validated==='1'&&(((q.campos_resposta?.[Number(inp.dataset.pos)]?.respostas)||q.respostas?.[Number(inp.dataset.pos)]||[]).map(normAnswer).includes(normAnswer(inp.dataset.originalValue??inp.value))));
 const sets=[...card.querySelectorAll('[data-set-pos]')].every(slot=>{const pos=Number(slot.dataset.setPos),total=getSetFieldValues(q,pos).length,used=(slot.dataset.used||'').split(',').filter(Boolean).length;return total>0&&used===total;});
 return normal&&sets&&trainingLegacyFieldsComplete(card,q);
}
function croatianMaybeFinishFill(i){const card=document.getElementById('hrq'+i),q=questions[i];if(!card||!q||card.dataset.done==='1')return;if(croatianFillComplete(card,q)){lockFillQuestion(card);if(registerCroatianAttempt(i,true))croatianFeedback(i,true,q.explicacao);}}
function croatianValidateSingleFill(i,input){
 const card=document.getElementById('hrq'+i),q=questions[i];if(!card||!q||!input||card.dataset.done==='1'||input.dataset.validated==='1')return;
 const value=input.value.trim();if(!value)return;const pos=Number(input.dataset.pos),field=q.campos_resposta?.[pos],respostas=field?.modo==='single'?(field.respostas||[]):(q.respostas?.[pos]||[]),hit=respostas.map(normAnswer).includes(normAnswer(value));
 input.dataset.validated='1';input.dataset.originalValue=value;input.disabled=true;const verify=card.querySelector(`[data-verify-pos="${pos}"]`);if(verify)verify.disabled=true;input.classList.remove('fill-result-correct','fill-result-wrong');
 if(hit){input.classList.add('fill-result-correct');croatianMaybeFinishFill(i);return;}
 const correctValue=respostas[0]||'';input.classList.add('fill-result-wrong');input.value=correctValue;input.title=`A sua resposta: ${value} | Correta: ${correctValue}`;revealAllRemainingFillAnswers(card,q);lockFillQuestion(card);if(registerCroatianAttempt(i,false))croatianFeedback(i,false,q.explicacao);
}
function croatianBindNormalFill(card,i){if(!card)return;card.querySelectorAll('[data-verify-pos]').forEach(button=>{if(button.dataset.hrBound==='1')return;button.dataset.hrBound='1';button.addEventListener('click',()=>{const pos=Number(button.dataset.verifyPos),input=card.querySelector(`input[data-pos="${pos}"]`);croatianValidateSingleFill(i,input);});});}
function croatianSubmitSetAnswer(i,pos){
 const card=document.getElementById('hrq'+i),q=questions[i];if(!card||!q||card.dataset.done==='1')return;const slot=card.querySelector(`[data-set-pos="${pos}"]`),input=slot?.querySelector('[data-set-input]');if(!slot||!input||input.disabled)return;const value=input.value.trim();if(!value)return;const values=getSetFieldValues(q,pos),used=(slot.dataset.used||'').split(',').filter(Boolean).map(Number);const duplicate=values.findIndex((v,idx)=>used.includes(idx)&&normAnswer(v)===normAnswer(value));if(duplicate>=0){input.value='';input.placeholder='Resposta já indicada';return;}const matched=values.findIndex((v,idx)=>!used.includes(idx)&&normAnswer(v)===normAnswer(value));if(matched<0){input.classList.add('multi-train-wrong');revealAllRemainingFillAnswers(card,q);lockFillQuestion(card);if(registerCroatianAttempt(i,false))croatianFeedback(i,false,q.explicacao);return;}used.push(matched);slot.dataset.used=used.join(',');const accepted=slot.querySelector('[data-set-accepted]');if(accepted){const chip=document.createElement('span');chip.className='multi-train-chip';chip.textContent=values[matched];accepted.appendChild(chip);}const counter=slot.querySelector('[data-set-counter]');if(counter)counter.textContent=`${used.length}/${values.length}`;input.value='';if(used.length===values.length){input.disabled=true;slot.querySelector('[data-set-submit]')?.setAttribute('disabled','disabled');}croatianMaybeFinishFill(i);
}
function croatianBindSetFields(card,i){if(!card)return;card.querySelectorAll('[data-set-pos]').forEach(slot=>{const pos=Number(slot.dataset.setPos),input=slot.querySelector('[data-set-input]'),btn=slot.querySelector('[data-set-submit]');if(input&&!input.dataset.hrBound){input.dataset.hrBound='1';input.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();croatianSubmitSetAnswer(i,pos);}});}if(btn&&!btn.dataset.hrBound){btn.dataset.hrBound='1';btn.addEventListener('click',()=>croatianSubmitSetAnswer(i,pos));}});}
function croatianCheckFill(i,skip=false){
 const q=questions[i],card=document.getElementById('hrq'+i);
 if(!q||!card||card.dataset.done==='1')return;
 if(skip){
   answerCompletionMessage(card,'');
   revealAllRemainingFillAnswers(card,q);
   lockFillQuestion(card);
   if(registerCroatianAttempt(i,false))croatianFeedback(i,false,q.explicacao);
   return;
 }
 if(!allTrainingFillEntriesPresent(card,q))return;
 for(const input of card.querySelectorAll('input[data-pos]')){
   if(input.dataset.validated==='1')continue;
   croatianValidateSingleFill(i,input);
   if(card.dataset.done==='1')return;
 }
 croatianMaybeFinishFill(i);
}
function croatianCheckChoice(i,originalIndex,btn){const q=questions[i],ok=originalIndex===q.resposta_correta;if(!registerCroatianAttempt(i,ok))return;document.querySelectorAll(`#hrq${i} .choice`).forEach(b=>{b.disabled=true;const oi=Number(b.dataset.originalIndex);if(oi===q.resposta_correta)b.style.background='#ecfdf3';if(oi===originalIndex&&!ok)b.style.background='#fef3f2';});croatianFeedback(i,ok,q.explicacao);}
function croatianCorrectStep(i,yes,btn){const q=questions[i],card=document.getElementById('hrq'+i);if(!card||card.dataset.done==='1')return;if(q.frase_correta){if(registerCroatianAttempt(i,yes)){document.querySelectorAll(`#hryn${i} button`).forEach(b=>b.disabled=true);croatianFeedback(i,yes,q.explicacao);}return;}if(yes){if(registerCroatianAttempt(i,false)){document.querySelectorAll(`#hryn${i} button`).forEach(b=>b.disabled=true);croatianFeedback(i,false,q.explicacao);}}else{document.getElementById('hrfix'+i)?.classList.remove('hidden');document.querySelectorAll(`#hryn${i} button`).forEach(b=>b.disabled=true);btn.style.background='#ecfdf3';}}
function croatianFinishCorrection(i){const q=questions[i],inp=document.getElementById('hrfixInput'+i),card=document.getElementById('hrq'+i);if(!card||!inp||card.dataset.done==='1')return;const ok=normAnswer(inp.value)===normAnswer(q.palavra_correta);inp.style.background=ok?'#ecfdf3':'#fef3f2';inp.disabled=true;if(registerCroatianAttempt(i,ok))croatianFeedback(i,ok,q.explicacao);}

function renderPracticeIdle(){
 const host=document.getElementById('practiceQuiz');
 if(!host)return;
 const pool=filteredPracticeQuestions();
 if(!pool.length){
   const hasFilter=selectedCategoriesForMode('practice').length>0;
   host.innerHTML=hasFilter
     ? '<div class="card small">Não existem perguntas de prática nas categorias selecionadas. Remova um filtro ou escolha outra categoria.</div>'
     : '<div class="card small">Ainda não existem perguntas marcadas como <strong>Prática de condução</strong>. Na Base de perguntas, use o botão <strong>Mover para prática</strong>.</div>';
   return;
 }
 host.innerHTML='<div class="card small">Abra esta aba para iniciar o treino prático, ou carregue em <strong>Novo treino prático</strong>.</div>';
}

function ensurePracticeTraining(){
 const pool=filteredPracticeQuestions();
 document.getElementById('practiceTotal').textContent=pool.length;
 if(!pool.length){ renderPracticeIdle(); return; }
 if(!currentPracticeId && practicePendingIds.length===pool.length && practiceAnswered===0){
   nextPracticeQuestion(true);
 }else if(currentPracticeId){
   renderPracticeQuiz();
 }else if(!practicePendingIds.length && practiceCorrect===pool.length){
   renderPracticeCompleted();
 }else{
   nextPracticeQuestion();
 }
}

function randomPracticePendingId(){
 if(!practicePendingIds.length)return null;
 let candidates=practicePendingIds;
 if(practicePendingIds.length>1&&previousPracticeId){
   const filtered=practicePendingIds.filter(id=>id!==previousPracticeId);
   if(filtered.length)candidates=filtered;
 }
 const chosen=candidates[Math.floor(Math.random()*candidates.length)];
 const pos=practicePendingIds.indexOf(chosen);
 if(pos>=0)practicePendingIds.splice(pos,1);
 return chosen;
}

function nextPracticeQuestion(initial=false){
 const pool=filteredPracticeQuestions();
 if(!pool.length){renderPracticeIdle();return}
 if(!practicePendingIds.length){
   currentPracticeId=null;
   renderPracticeCompleted();
   return;
 }
 currentPracticeId=randomPracticePendingId();
 renderPracticeQuiz();
}

function renderPracticeCompleted(){
 const pool=filteredPracticeQuestions();
 document.getElementById('practiceQuiz').innerHTML=`
   <div class="card">
     <span class="tag">Treino prático concluído</span>
     <div class="q" style="margin-top:12px"><strong>🎉 Acertou todas as ${pool.length} perguntas de prática.</strong></div>
     <div class="small" style="margin-top:8px">Foram necessárias ${practiceAnswered} tentativa${practiceAnswered===1?'':'s'}.</div>
     <div class="actions" style="margin-top:14px"><button class="primary" onclick="restartPracticeTraining()">Começar novo treino prático</button></div>
   </div>`;
}

function restartPracticeTraining(){
 const pool=filteredPracticeQuestions();
 const practiceIds=pool.map(q=>q.id);

 resetProgressForQuestionIds(practiceIds);
 persistedTrainingStats.practiceAnswered=0;
 saveTrainingProgress();

 practiceCorrect=0;
 practiceAnswered=0;
 practicePendingIds=[...practiceIds];
 currentPracticeId=null;
 previousPracticeId=null;
 currentPracticeChoiceOrder=[];

 document.getElementById('practiceTotal').textContent=pool.length;
 document.getElementById('practiceCorrect').textContent='0';
 document.getElementById('practiceAnswered').textContent='0';
 nextPracticeQuestion(true);
}

function currentPracticeQuestion(){
 return filteredPracticeQuestions().find(q=>q.id===currentPracticeId)||null;
}

function renderPracticeQuiz(){
 const q=currentPracticeQuestion();
 if(!q){nextPracticeQuestion();return}
 const i=questions.findIndex(x=>x.id===q.id);
 let controls='';

 if(q.tipo==='fill'){
   controls=`<div class="actions"><button class="primary" onclick="practiceCheckFill(${i})">Corrigir resposta</button><button type="button" class="secondary" onclick="practiceCheckFill(${i},true)">Não quero responder</button><span class="small" data-answer-completion-message role="status" aria-live="polite"></span></div>`;
 }
 if(q.tipo==='unordered'){
   const total=(q.respostas_lista||[]).length;
   controls=`<div class="unordered-train-box" id="punorderedBox${i}" data-used="">
     <div class="unordered-counter"><strong id="punorderedCount${i}">0/${total}</strong><span> respostas encontradas</span></div>
     <div class="unordered-train-entry">
       <input id="punorderedInput${i}" class="unordered-train-input" placeholder="Escreva uma resposta e prima Enter" autocomplete="off">
       <button class="primary" onclick="practiceSubmitUnorderedAnswer(${i})">Confirmar</button>
     </div>
     <div id="punorderedAccepted${i}" class="unordered-accepted-list"></div>
   </div>`;
 }
 if(q.tipo==='choice'){
   currentPracticeChoiceOrder=shuffledChoiceOrder(q);
   controls=currentPracticeChoiceOrder.map((originalIndex,displayIndex)=>`<button class="choice" data-original-index="${originalIndex}" onclick="practiceCheckChoice(${i},${originalIndex},this)">${String.fromCharCode(65+displayIndex)}. ${esc(q.opcoes[originalIndex])}</button>`).join('');
 }else{
   currentPracticeChoiceOrder=[];
 }
 if(q.tipo==='correct'){
   controls=`<div id="pyn${i}" class="actions"><button class="secondary" onclick="practiceCorrectStep(${i},true,this)">Sim, está certa</button><button class="secondary" onclick="practiceCorrectStep(${i},false,this)">Não, está errada</button></div>
   <div id="pfix${i}" class="ans hidden">Altere <strong>${esc(q.palavra_errada||'')}</strong> para <input id="pfixInput${i}" class="blank" value="${esc(q.palavra_errada||'')}"> <button class="primary" onclick="practiceFinishCorrection(${i})">Validar</button></div>`;
 }

 const remaining=filteredPracticeQuestions().length-practiceCorrect;
 document.getElementById('practiceQuiz').innerHTML=`
   <div class="card" id="pq${i}" data-done="0">
     <div class="toolbar" style="margin-bottom:10px">
       <span class="tag">${esc(q.categoria)}</span>
       <span class="pill">Faltam dominar: ${remaining}</span>
     </div>
     ${q.imagem?`<div class="img"><img data-image-zoom="1" tabindex="0" role="button" title="Ampliar imagem" aria-label="Ampliar imagem do enunciado" src="${esc(q.imagem)}" alt="Imagem da questão"></div>`:''}
     <div class="q">${promptHTML(q)}</div>
     ${controls}
     <div id="pfb${i}" class="feedback"></div>
     <div id="pnext${i}" class="actions hidden" style="margin-top:12px"><button class="primary" onclick="nextPracticeQuestion()">Próxima pergunta →</button></div>
   </div>`;
 setTimeout(()=>{
   const c=document.getElementById('pq'+i);
   initPracticeMultiRuntime(c);
   bindSetFieldRuntime(c,true);
   bindImmediateFillValidation(c,i,true);
 },0);
}

function registerPracticeAttempt(i,ok){
 const c=document.getElementById('pq'+i);
 if(!c||c.dataset.done==='1')return false;

 c.dataset.done='1';
 practiceAnswered++;
 persistedTrainingStats.practiceAnswered=practiceAnswered;

 if(ok){
   if(!isQuestionMastered(currentPracticeId)){
     setQuestionMastered(currentPracticeId,true);
     practiceCorrect++;
   }
 }else{
   // Falhou: continua por dominar e regressa à fila.
   setQuestionMastered(currentPracticeId,false);
   if(currentPracticeId&&!practicePendingIds.includes(currentPracticeId)){
     practicePendingIds.push(currentPracticeId);
   }
 }

 saveTrainingProgress();

 previousPracticeId=currentPracticeId;

 document.getElementById('practiceCorrect').textContent=practiceCorrect;
 document.getElementById('practiceAnswered').textContent=practiceAnswered;

 const next=document.getElementById('pnext'+i);
 if(next){
   next.classList.remove('hidden');
   const btn=next.querySelector('button');
   if(btn)btn.disabled=false;
 }
 return true;
}

function practiceCorrectAnswerHTML(q){
 if(q.tipo==='fill'){
   const fields=(q.campos_resposta||[]).length
     ? q.campos_resposta.map((c,i)=>{
         if(c.modo==='set'){
           return `<div style="margin-top:6px"><strong>Campo ${i+1} — conjunto:</strong>${multiSlotCorrectHTML(c.respostas||[])}</div>`;
         }
         return `<div><strong>Campo ${i+1}:</strong> ${esc((c.respostas||[])[0]||'')}</div>`;
       }).join('')
     : (q.respostas||[]).map((a,i)=>`<div><strong>Campo ${i+1}:</strong> ${esc((a||[])[0]||'')}</div>`).join('');
   return fields;
 }
 if(q.tipo==='choice'){
   const idx=Number(q.resposta_correta||0);
   const displayIndex=currentPracticeChoiceOrder.indexOf(idx);
   const letter=displayIndex>=0?String.fromCharCode(65+displayIndex):'';
   return `<div>${letter?`<strong>${letter}.</strong> `:''}${esc(q.opcoes?.[idx]||'')}</div>`;
 }
 if(q.tipo==='correct'){
   if(q.frase_correta)return '<div><strong>A frase está correta.</strong></div>';
   return `<div>Substituir <strong>${esc(q.palavra_errada||'')}</strong> por <strong>${esc(q.palavra_correta||'')}</strong>.</div>`;
 }
 return '';
}

function practiceFeedback(i,ok,text){
 const f=document.getElementById('pfb'+i);
 const q=questions[i];
 f.className='feedback '+(ok?'ok':'bad');
 if(ok){
   f.innerHTML='✅ Correto. '+esc(text||'');
 }else if(q.tipo==='fill'){
   f.innerHTML=`❌ Incorreto.${text?` ${esc(text)}`:''}
     <div style="margin-top:8px"><strong>Os campos a vermelho mostram a resposta correta.</strong></div>
     <div style="margin-top:8px"><strong>Esta pergunta voltará a aparecer mais tarde.</strong></div>`;
 }else{
   f.innerHTML=`❌ Incorreto.${text?` ${esc(text)}`:''}
     <div class="correct-answer-reveal">
       <div class="correct-answer-title">Resposta correta</div>
       <div class="correct-answer-value">${practiceCorrectAnswerHTML(q)}</div>
     </div>
     <div style="margin-top:8px"><strong>Esta pergunta voltará a aparecer mais tarde.</strong></div>`;
 }
}


function practiceSubmitUnorderedAnswer(i){
 const q=questions[i];
 const card=document.getElementById('pq'+i);
 const box=document.getElementById('punorderedBox'+i);
 const input=document.getElementById('punorderedInput'+i);
 if(!q||!card||!box||!input||card.dataset.done==='1')return;

 const value=input.value.trim();
 if(!value)return;

 const used=(box.dataset.used||'')
   .split(',')
   .filter(Boolean)
   .map(Number);

 const duplicateIndex=(q.respostas_lista||[]).findIndex((accepted,idx)=>
   used.includes(idx) && (accepted||[]).map(normAnswer).includes(normAnswer(value))
 );
 if(duplicateIndex>=0){
   input.value='';
   input.placeholder='Essa resposta já foi indicada';
   input.classList.add('unordered-duplicate');
   setTimeout(()=>input.classList.remove('unordered-duplicate'),700);
   return;
 }

 const matched=unorderedMatchedIndex(q,value,used);

 if(matched<0){
   input.classList.add('unordered-wrong');
   input.disabled=true;
   box.querySelectorAll('button').forEach(b=>b.disabled=true);
   if(registerPracticeAttempt(i,false))practiceFeedback(i,false,q.explicacao);
   return;
 }

 used.push(matched);
 box.dataset.used=used.join(',');

 const acceptedHost=document.getElementById('punorderedAccepted'+i);
 if(acceptedHost){
   const chip=document.createElement('span');
   chip.className='unordered-accepted-chip';
   chip.textContent=(q.respostas_lista[matched]||[])[0]||value;
   acceptedHost.appendChild(chip);
 }

 const total=(q.respostas_lista||[]).length;
 document.getElementById('punorderedCount'+i).textContent=`${used.length}/${total}`;
 input.value='';
 input.placeholder='Escreva outra resposta';

 if(used.length>=total){
   input.disabled=true;
   box.querySelectorAll('button').forEach(b=>b.disabled=true);
   if(registerPracticeAttempt(i,true))practiceFeedback(i,true,q.explicacao);
 }
}

function practiceCheckFill(i,skip=false){
 const q=questions[i],card=document.getElementById('pq'+i);
 if(!q||!card||card.dataset.done==='1')return;
 if(skip){
   answerCompletionMessage(card,'');
   revealAllRemainingFillAnswers(card,q);
   lockFillQuestion(card);
   if(registerPracticeAttempt(i,false))practiceFeedback(i,false,q.explicacao);
   return;
 }
 if(!allTrainingFillEntriesPresent(card,q))return;
 for(const input of card.querySelectorAll('input[data-pos]')){
   if(input.dataset.validated==='1')continue;
   validateSingleFillField(i,input,true);
   if(card.dataset.done==='1')return;
 }
 maybeFinishFillQuestion(i,true);
}
function practiceCheckChoice(i,originalIndex,btn){
 const q=questions[i],ok=originalIndex===q.resposta_correta;
 if(!registerPracticeAttempt(i,ok))return;
 document.querySelectorAll(`#pq${i} .choice`).forEach(b=>{
   b.disabled=true;
   const optionIndex=Number(b.dataset.originalIndex);
   if(optionIndex===q.resposta_correta)b.style.background='#ecfdf3';
   if(optionIndex===originalIndex&&!ok)b.style.background='#fef3f2';
 });
 practiceFeedback(i,ok,q.explicacao);
}

function practiceCorrectStep(i,yes,btn){
 const q=questions[i],card=document.getElementById('pq'+i);
 if(!card||card.dataset.done==='1')return;
 if(q.frase_correta){
   if(registerPracticeAttempt(i,yes)){
     document.querySelectorAll(`#pyn${i} button`).forEach(b=>b.disabled=true);
     practiceFeedback(i,yes,q.explicacao);
   }
   return;
 }
 if(yes){
   if(registerPracticeAttempt(i,false)){
     document.querySelectorAll(`#pyn${i} button`).forEach(b=>b.disabled=true);
     practiceFeedback(i,false,q.explicacao);
   }
 }else{
   document.getElementById('pfix'+i).classList.remove('hidden');
   document.querySelectorAll(`#pyn${i} button`).forEach(b=>b.disabled=true);
   btn.style.background='#ecfdf3';
 }
}

function practiceFinishCorrection(i){
 const q=questions[i],inp=document.getElementById('pfixInput'+i);
 const card=document.getElementById('pq'+i);
 if(!card||card.dataset.done==='1')return;
 const ok=normAnswer(inp.value)===normAnswer(q.palavra_correta);
 inp.style.background=ok?'#ecfdf3':'#fef3f2';
 inp.disabled=true;
 if(registerPracticeAttempt(i,ok))practiceFeedback(i,ok,q.explicacao);
}

async function fetchExpressions(){
 const url = IS_ADMIN ? '/api/expressions' : `data/expressoes.json?v=${Date.now()}`;
 const r = await fetch(url,{cache:'no-store'});
 return readDurableStore('expressions',r);
}

async function persistExpressions(next=expressions,deletes=[]){return writeDurableStore('expressions',next,deletes);}
async function loadExpressions(){
 try{
   expressions = await fetchExpressions();
   exprCorrect = 0;
   exprAnswered = 0;
   expressionPendingIds = expressions.map(e=>e.id);
   currentExpressionId = null;
   previousExpressionId = null;
   document.getElementById('exprTotal').textContent = expressions.length;
   document.getElementById('exprCorrect').textContent = '0';
   document.getElementById('exprAnswered').textContent = '0';
   if(document.getElementById('expressionBase')?.classList.contains('active'))renderExpressionBank();
   nextExpressionQuestion(true);
 }catch(e){
   document.getElementById('expressionQuiz').innerHTML =
     `<div class="card feedback bad" style="display:block">${esc(e.message)}</div>`;
 }
}

function acceptedExpressionAnswers(e){
 const arr = [e.expressao, ...(e.alternativas || [])].filter(Boolean);
 return [...new Set(arr.map(x=>String(x).trim()).filter(Boolean))];
}

function randomExpressionPendingId(){
 if(!expressionPendingIds.length) return null;
 let candidates = expressionPendingIds;
 if(expressionPendingIds.length > 1 && previousExpressionId){
   const filtered = expressionPendingIds.filter(id=>id!==previousExpressionId);
   if(filtered.length) candidates = filtered;
 }
 const chosen = candidates[Math.floor(Math.random()*candidates.length)];
 const pos = expressionPendingIds.indexOf(chosen);
 if(pos >= 0) expressionPendingIds.splice(pos,1);
 return chosen;
}

function nextExpressionQuestion(initial=false){
 const host = document.getElementById('expressionQuiz');
 if(!host) return;

 if(!expressions.length){
   host.innerHTML = '<div class="card small">Ainda não existem expressões guardadas.</div>';
   return;
 }

 if(!expressionPendingIds.length){
   currentExpressionId = null;
   host.innerHTML = `
     <div class="card">
       <span class="tag">Treino concluído</span>
       <div class="q" style="margin-top:12px"><strong>🎉 Acertou todas as ${expressions.length} expressões.</strong></div>
       <div class="small" style="margin-top:8px">Foram necessárias ${exprAnswered} tentativa${exprAnswered===1?'':'s'}.</div>
       <div class="actions" style="margin-top:14px">
         <button class="primary" onclick="restartExpressionTraining()">Começar novo treino</button>
       </div>
     </div>`;
   return;
 }

 currentExpressionId = randomExpressionPendingId();
 renderExpressionQuiz();
}

function restartExpressionTraining(){
 exprCorrect = 0;
 exprAnswered = 0;
 expressionPendingIds = expressions.map(e=>e.id);
 currentExpressionId = null;
 previousExpressionId = null;
 document.getElementById('exprCorrect').textContent = '0';
 document.getElementById('exprAnswered').textContent = '0';
 nextExpressionQuestion(true);
}

function currentExpression(){
 return expressions.find(e=>e.id===currentExpressionId) || null;
}

function renderExpressionQuiz(){
 const host = document.getElementById('expressionQuiz');
 if(!host) return;

 const e = currentExpression();
 if(!e){
   if(expressions.length && expressionPendingIds.length) nextExpressionQuestion();
   return;
 }

 const i = expressions.findIndex(x=>x.id===e.id);
 const remaining = expressions.length - exprCorrect;

 host.innerHTML = `
   <div class="card" id="exprQ${i}" data-done="0">
     <div class="toolbar" style="margin-bottom:10px">
       <span class="tag">Expressões informais</span>
       <span class="pill">Faltam dominar: ${remaining}</span>
     </div>

     <div class="q">
       Qual é a expressão informal correspondente a:
       <div class="ans" style="font-size:19px;margin-top:10px"><strong>${esc(e.definicao)}</strong></div>
     </div>

     <div style="margin-top:14px">
       <input id="exprInput${i}" class="blank" style="min-width:280px" placeholder="Escreva a expressão">
     </div>

     <div class="actions">
       <button class="primary" onclick="checkExpression(${i})">Corrigir resposta</button>
     </div>

     <div id="exprFb${i}" class="feedback"></div>
     <div id="exprNext${i}" class="actions hidden" style="margin-top:12px">
       <button class="primary" onclick="nextExpressionQuestion()">Próxima expressão →</button>
     </div>
   </div>`;
}

function checkExpression(i){
 const card = document.getElementById('exprQ'+i);
 if(!card || card.dataset.done==='1') return;

 const e = expressions[i];
 const inp = document.getElementById('exprInput'+i);
 const answers = acceptedExpressionAnswers(e).map(norm);
 const ok = answers.includes(norm(inp.value));

 card.dataset.done = '1';
 exprAnswered++;

 if(ok){
   exprCorrect++;
 }else{
   if(currentExpressionId && !expressionPendingIds.includes(currentExpressionId)){
     expressionPendingIds.push(currentExpressionId);
   }
 }

 previousExpressionId = currentExpressionId;
 document.getElementById('exprCorrect').textContent = exprCorrect;
 document.getElementById('exprAnswered').textContent = exprAnswered;

 inp.disabled = true;
 inp.style.background = ok ? '#ecfdf3' : '#fef3f2';

 const fb = document.getElementById('exprFb'+i);
 fb.className = 'feedback ' + (ok ? 'ok' : 'bad');
 fb.innerHTML = ok
   ? `✅ Correto. A expressão é <strong>${esc(e.expressao)}</strong>.${e.nota ? ' '+esc(e.nota) : ''}`
   : `❌ A resposta correta é <strong>${esc(e.expressao)}</strong>.${e.nota ? ' '+esc(e.nota) : ''} <strong>Esta expressão voltará a aparecer mais tarde.</strong>`;

 const next = document.getElementById('exprNext'+i);
 if(next) next.classList.remove('hidden');
}

function renderExpressionBank(){
 const host = document.getElementById('expressionBank');
 if(!host) return;
 const s = norm(document.getElementById('exprSearch')?.value || '');
 const list = expressions.filter(e =>
   !s || norm((e.definicao||'')+' '+(e.expressao||'')+' '+(e.nota||'')).includes(s)
 );
 document.getElementById('exprBankCount').textContent = list.length===expressions.length?String(list.length):`${list.length} de ${expressions.length}`;
 host.innerHTML = paginateBank(host,list,s).map(e=>`
   <div class="item">
     <div class="head">
       <div>
         <span class="tag">Expressão informal</span>
         <div class="q" style="margin-top:10px">${esc(e.definicao)}</div>
       </div>
       ${IS_ADMIN ? `<div class="actions">
         <button class="secondary" onclick="editExpression('${e.id}')">Editar</button>
         <button class="danger" onclick="deleteExpression('${e.id}')">Apagar</button>
       </div>` : ''}
     </div>
     <div class="ans"><strong>Expressão:</strong> ${esc(e.expressao)}</div>
     ${e.nota ? `<div class="small" style="margin-top:8px"><strong>Nota:</strong> ${esc(e.nota)}</div>` : ''}
   </div>
 `).join('') || '<div class="card small">Sem resultados.</div>';
}

function expressionSaveMessage(msg,ok){
 const el = document.getElementById('exprSaveMessage');
 el.className = 'feedback ' + (ok ? 'ok' : 'bad');
 el.textContent = msg;
}

async function saveExpression(){
 if(!IS_ADMIN||expressionSaveInFlight||durableStores.expressions.busy)return;
 expressionSaveInFlight=true;
 try{
   const definicao = document.getElementById('exprDefinition').value.trim();
   const expressao = document.getElementById('exprText').value.trim();
   if(!definicao || !expressao){
     expressionSaveMessage('Preencha a definição e a expressão correta.',false);
     return;
   }

   const alternativasRaw = document.getElementById('exprAlternatives').value.trim();
   const alternativas = alternativasRaw
     ? alternativasRaw.split('|').map(x=>x.trim()).filter(Boolean)
     : [];

   const id = document.getElementById('exprEditId').value || (newExpressionId??=freshRecordId('expr'));
   const obj = {
     id,
     definicao,
     expressao,
     alternativas,
     nota: document.getElementById('exprNote').value.trim()
   };

   const idx = expressions.findIndex(x=>x.id===id), next=expressions.slice();
   if(idx>=0)next[idx]=obj;else next.push(obj);
   await persistExpressions(next);expressions=next;
   restartExpressionTraining();
   clearExpressionEditor();expressionSaveMessage('Expressão gravada e verificada.',true);
   document.getElementById('exprTotal').textContent=expressions.length;
   if(document.getElementById('expressionBase')?.classList.contains('active'))renderExpressionBank();
 }catch(e){expressionSaveMessage(e.message,false);}
 finally{expressionSaveInFlight=false;}
}

function clearExpressionEditor(){
 newExpressionId=null;
 document.getElementById('exprEditorTitle').textContent = 'Adicionar expressão';
 ['exprEditId','exprDefinition','exprText','exprAlternatives','exprNote'].forEach(id=>{
   document.getElementById(id).value='';
 });
 const msg=document.getElementById('exprSaveMessage');
 if(msg) msg.className='feedback';
}

function editExpression(id){
 if(!IS_ADMIN||expressionSaveInFlight) return;
 const e = expressions.find(x=>x.id===id);
 if(!e) return;
 document.querySelector('[data-panel="expressions"]').click();
 document.getElementById('exprEditorTitle').textContent='Editar expressão';
 document.getElementById('exprEditId').value=e.id;
 document.getElementById('exprDefinition').value=e.definicao||'';
 document.getElementById('exprText').value=e.expressao||'';
 document.getElementById('exprAlternatives').value=(e.alternativas||[]).join('|');
 document.getElementById('exprNote').value=e.nota||'';
 window.scrollTo({top:document.getElementById('exprEditorTitle').offsetTop-30,behavior:'smooth'});
}

async function deleteExpression(id){
 if(!IS_ADMIN||expressionSaveInFlight||durableStores.expressions.busy)return;
 if(!confirm('Apagar esta expressão? Será criada uma cópia de segurança.'))return;
 const next=expressions.filter(e=>String(e.id)!==String(id));
 try{await persistExpressions(next,[String(id)]);expressions=next;restartExpressionTraining();renderExpressionBank();}catch(e){bankWriteError(e);}
}

initMode();renderChoiceEditor([],0);toggleFields();updatePromptPreview();loadQuestions();loadExpressions();

setTimeout(installFillEditorDeletionUX,0);

setTimeout(updateGeneralImageRemoveButton,0);

document.addEventListener('keydown',e=>{
 const input=e.target.closest?.('[data-inline-category-input]');
 if(!input || input.readOnly)return;

 const card=input.closest('[data-question-id]');
 const id=card?.getAttribute('data-question-id');
 if(!id)return;

 if(e.key==='Enter'){
   e.preventDefault();
   saveInlineCategoryEdit(id);
 }else if(e.key==='Escape'){
   e.preventDefault();
   cancelInlineCategoryEdit(id);
 }
});

setTimeout(installAnswerAutocomplete,0);

setTimeout(()=>{loadCroatianSuggestionsPreference();installCroatianKeyboardTracking();},0);


document.getElementById('questionArea')?.addEventListener('change',togglePhysicsEditor);
document.getElementById('physicsKind')?.addEventListener('change',()=>{
 // Sugestão inicial para perguntas novas; as opções continuam independentes do tipo.
 if(!document.getElementById('editId')?.value){const math=document.getElementById('physicsKind')?.value==='matemática';physicsSetEditorRequirements(!math,!math);}
 updatePhysicsFormulaEditorPreview();
});
setTimeout(()=>{renderPhysicsEditorSymbolPalette();togglePhysicsEditor();updatePhysicsFormulaEditorPreview();},0);


document.addEventListener('keydown',e=>{
 if(e.target?.id==='physicsEditorNameInput'&&e.key==='Enter'){e.preventDefault();physicsEditorAddName();}
});
installPhysicsLiveEditor();
installPhysicsLatexImages();
installPhysicsBlockEditing();

window.addEventListener('beforeunload',event=>{if(questionSaveInFlight||expressionSaveInFlight||durableStores.questions.busy||durableStores.expressions.busy||inlineImageUploads||generalImageReads){event.preventDefault();event.returnValue='';}});


// Rascunhos do editor: independentes da base de perguntas, persistentes no navegador.
// Guardar o DOM editável e os valores dos controlos, não a pré-visualização.
const QUESTION_DRAFT_DB='codigoEstrada.editorDrafts.v1';
const QUESTION_DRAFT_FALLBACK='codigoEstrada.editorDraftFallback.v1';
const QUESTION_DRAFT_FIELDS=['editId','category','type','questionArea','physicsEditorChapter','explanation','physicsKind','physicsFocus','physicsFormulaLatex','physicsUnit','physicsUnitAlternatives','physicsRequireName','physicsRequireUnit','physicsEditorNameInput','choiceCount','choiceAnswer','statementCorrect','wrongWord','correctWord'];
let questionDraftDbPromise=null,questionDraftBaseline=null,questionDraftId=null,questionDraftLastSignature=null,questionDraftBusy=false,questionDraftRestoring=false;
function questionDraftStatus(message){const el=document.getElementById('questionDraftStatus');if(el)el.textContent=message;}
function snapshotQuestionEditor(){
 const fields={};for(const id of QUESTION_DRAFT_FIELDS){const el=document.getElementById(id);if(el)fields[id]=el.type==='checkbox'?el.checked:el.value;}
 return {fields,visual:captureFillEditorState(),names:[...physicsEditorNames],choices:[...document.querySelectorAll('.choice-option-input')].map(el=>el.value),image:currentImage||'',newId:newQuestionId};
}
function questionDraftSignature(snap){return JSON.stringify(snap);}
function resetQuestionDraftBaseline(){questionDraftId=null;questionDraftLastSignature=null;questionDraftBaseline=questionDraftSignature(snapshotQuestionEditor());}
function openQuestionDraftDB(){
 if(!questionDraftDbPromise)questionDraftDbPromise=new Promise((resolve,reject)=>{
   if(!window.indexedDB){reject(new Error('IndexedDB indisponível'));return;}
   const req=indexedDB.open(QUESTION_DRAFT_DB,1);req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains('drafts'))req.result.createObjectStore('drafts',{keyPath:'key'});};
   req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);req.onblocked=()=>reject(new Error('Armazenamento de rascunhos bloqueado.'));
 });return questionDraftDbPromise;
}
async function writeQuestionDraft(record){
 // Fallback síncrono também permite recuperar após uma atualização imediata.
 let fallback=false;const serialized=JSON.stringify(record);if(serialized.length<=512000)try{localStorage.setItem(QUESTION_DRAFT_FALLBACK,serialized);fallback=true;}catch{}
 try{const db=await openQuestionDraftDB();await new Promise((resolve,reject)=>{const tx=db.transaction('drafts','readwrite');tx.objectStore('drafts').put(record);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||new Error('Rascunho não gravado'));});}
 catch(e){if(!fallback)try{localStorage.setItem(QUESTION_DRAFT_FALLBACK,serialized);fallback=true;}catch{}if(!fallback)throw new Error('Não foi possível criar uma cópia local do rascunho. Exporte o rascunho antes de continuar.');}
}
async function saveQuestionEditorDraft(kind='rascunho',force=false){
 if(!IS_ADMIN||questionDraftRestoring)return;
 const snap=snapshotQuestionEditor(),signature=questionDraftSignature(snap);
 if(!force&&(signature===questionDraftBaseline||signature===questionDraftLastSignature))return;
 if(!force&&questionDraftBusy)return;
 const id=questionDraftId||(questionDraftId=snap.fields.editId||snap.newId||freshRecordId('draft'));
 const key=(kind==='guardada'?'guardada:':kind==='tentativa'?'tentativa:':'rascunho:')+id;
 const record={key,id,kind,updated:Date.now(),snapshot:snap};
 questionDraftBusy=true;
 try{await writeQuestionDraft(record);if(questionDraftId===id){questionDraftLastSignature=signature;questionDraftStatus('Cópia local do editor guardada às '+new Date(record.updated).toLocaleTimeString('pt-PT')+'.');}}
 catch(e){questionDraftStatus('Atenção: cópia local não confirmada. Exporte o rascunho.');if(force)throw e;}
 finally{questionDraftBusy=false;}
}
function preserveEditorBeforeSwitch(){if(!IS_ADMIN||questionDraftRestoring||questionSaveInFlight||questionDraftBaseline===null)return;const snap=snapshotQuestionEditor();if(questionDraftSignature(snap)!==questionDraftBaseline){saveQuestionEditorDraft('rascunho',true).catch(e=>{console.warn(e);});}}
async function listQuestionDrafts(){
 let rows=[];try{const db=await openQuestionDraftDB();rows=await new Promise((resolve,reject)=>{const req=db.transaction('drafts','readonly').objectStore('drafts').getAll();req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});}catch{}
 try{const fallback=JSON.parse(localStorage.getItem(QUESTION_DRAFT_FALLBACK)||'null');if(fallback&&(!rows.some(r=>r.key===fallback.key&&r.updated>=fallback.updated))){rows=rows.filter(r=>r.key!==fallback.key);rows.push(fallback);}}catch{}
 return rows.sort((a,b)=>b.updated-a.updated);
}
function restoreQuestionDraft(record){
 const snap=record.snapshot;if(!snap||!snap.fields)throw new Error('Rascunho inválido.');
 questionDraftRestoring=true;
 if(physicsLiveModel?.edit)physicsLiveCloseBlock(physicsLiveModel,false);
 physicsLatexImageStatus('');
 if(document.getElementById('physicsLiveWorkspace')?.classList.contains('physics-live-expanded'))togglePhysicsLiveExpanded(false);
 try{
   document.querySelector('[data-panel="editor"]')?.click();
   const f={...snap.fields};if(!f.editId&&snap.newId&&questions.some(q=>String(q.id)===String(snap.newId)))f.editId=snap.newId;const existing=questions.some(q=>String(q.id)===String(f.editId));
   if(existing)captureQuestionEditContext(f.editId);else questionEditContext=null;
   for(const id of ['type','questionArea','category','editId']){const el=document.getElementById(id);if(el&&f[id]!==undefined)el.value=f[id];}
   document.getElementById('editorTitle').textContent=existing?'Editar pergunta — rascunho recuperado':'Criar pergunta — rascunho recuperado';
   toggleFields();
   for(const id of QUESTION_DRAFT_FIELDS){const el=document.getElementById(id);if(!el||f[id]===undefined)continue;if(el.type==='checkbox')el.checked=!!f[id];else el.value=f[id];}
   renderChoiceEditor(snap.choices||[],Number(f.choiceAnswer||0));
   const template=document.createElement('template');template.innerHTML=snap.visual||'';template.content.querySelectorAll('script,iframe,object,embed,link,meta,style,svg,math').forEach(el=>el.remove());template.content.querySelectorAll('*').forEach(el=>{for(const attr of [...el.attributes])if(/^on/i.test(attr.name)||attr.name==='srcdoc'||(/^(src|href|data-src)$/i.test(attr.name)&&/^\s*javascript:/i.test(attr.value)))el.removeAttribute(attr.name);});
   document.getElementById('fillVisualEditor').replaceChildren(template.content);
   clearSelectedEditorTable();lastFillEditorRange=null;resetFillUndoHistory();
   physicsEditorSetNames(snap.names||[]);physicsSyncEditorRequirements();
   currentImage=snap.image||'';document.getElementById('imageFile').value='';const preview=document.getElementById('preview');preview.replaceChildren();if(currentImage){const img=document.createElement('img');img.src=currentImage;preview.appendChild(img);}
   updateGeneralImageRemoveButton();updatePromptPreview();updatePhysicsFormulaEditorPreview();updateEditorSecondaryButton();
   newQuestionId=snap.newId||null;physicsHistoryReset();questionDraftId=record.id;questionDraftBaseline=questionDraftSignature(snapshotQuestionEditor());questionDraftLastSignature=questionDraftBaseline;
   saveMsg('Rascunho recuperado. Reveja o conteúdo e guarde quando estiver pronto.',true);questionDraftStatus('Rascunho recuperado de '+new Date(record.updated).toLocaleString('pt-PT')+'.');
 }finally{questionDraftRestoring=false;}
}
async function recoverQuestionEditorDraft(){
 if(!IS_ADMIN||questionWriteBusy()||inlineImageUploads||generalImageReads)return;
 await saveQuestionEditorDraft().catch(()=>{});
 const rows=await listQuestionDrafts();if(!rows.length){alert('Não existem rascunhos locais desta atualização. As cópias anteriores da base podem estar em .local-backups/perguntas.');return;}
 const options=rows.slice(0,20);const message=options.map((r,i)=>`${i+1}. ${new Date(r.updated).toLocaleString('pt-PT')} — ${r.kind} — ${r.snapshot.fields.questionArea||''} — ${r.snapshot.fields.category||'Sem categoria'}`).join('\n');
 const answer=prompt('Escolha o número da cópia a recuperar:\n'+message,'1');if(answer===null)return;const row=options[Number(answer)-1];if(!row){alert('Número inválido.');return;}
 if(!confirm('Reabrir esta cópia no editor? Não altera a base até clicar em Guardar.'))return;
 restoreQuestionDraft(row);
}
function exportQuestionEditorDraft(){
 const snap=snapshotQuestionEditor();const blob=new Blob([JSON.stringify({kind:'exportada',key:'exportada',id:questionDraftId||freshRecordId('draft'),updated:Date.now(),snapshot:snap},null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='rascunho-pergunta-'+Date.now()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
async function importQuestionEditorDraft(input){try{if(inlineImageUploads||generalImageReads||questionSaveInFlight){saveMsg('Aguarde a conclusão do carregamento ou gravação antes de importar um rascunho.',false);return;}const file=input.files[0];if(!file)return;const record=JSON.parse(await file.text());if(!record?.snapshot?.fields||typeof record.snapshot.visual!=='string')throw new Error('Ficheiro de rascunho inválido.');if(!confirm('Abrir o rascunho exportado?'))return;await saveQuestionEditorDraft();restoreQuestionDraft(record);}catch(e){alert(e.message);}finally{input.value='';}}
function installQuestionDraftAutosave(){
 if(!IS_ADMIN)return;resetQuestionDraftBaseline();
 const autosave=()=>{if(questionSaveInFlight||questionDraftRestoring||!document.getElementById('editor')?.classList.contains('active'))return;saveQuestionEditorDraft().catch(()=>{});};
 setInterval(autosave,1200);
 document.querySelectorAll('.tab').forEach(tab=>tab.addEventListener('click',()=>{if(tab.dataset.panel!=='editor'&&document.getElementById('editor')?.classList.contains('active'))autosave();},true));
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')autosave();});
 window.addEventListener('pagehide',()=>{if(document.getElementById('editor')?.classList.contains('active'))autosave();});
 window.addEventListener('beforeunload',event=>{if(!questionDraftRestoring&&document.getElementById('editor')?.classList.contains('active')&&questionDraftBaseline!==null){const sig=questionDraftSignature(snapshotQuestionEditor());if(sig!==questionDraftBaseline&&sig!==questionDraftLastSignature){autosave();event.preventDefault();event.returnValue='';}}});
}
installQuestionDraftAutosave();


// Visualizador de imagens: delegação única, inclusive para cartões paginados
// e imagens de rascunhos antigos. Não altera o conteúdo nem o progresso.
(function installQuestionImageViewer(){
 const dialog=document.getElementById('questionImageViewer');if(!dialog)return;
 const viewport=document.getElementById('questionImageViewport'),picture=document.getElementById('questionImageFull'),status=document.getElementById('questionImageZoomStatus');
 const minus=document.getElementById('questionImageMinus'),plus=document.getElementById('questionImagePlus'),fit=document.getElementById('questionImageFit');
 const selector='img[data-image-zoom],.question-inline-image img,.editor-inline-image img,.physics-inline-illustration img,.img img';
 let zoom=1,base=1,origin=null,editorRange=null,priorFocus=null,previousOverflow='',generation=0;
 function layout(center=true){
   if(!picture.naturalWidth||!picture.naturalHeight)return;
   const oldWidth=picture.offsetWidth,oldHeight=picture.offsetHeight;
   const cx=oldWidth?((viewport.scrollLeft+viewport.clientWidth/2-picture.offsetLeft)/oldWidth):.5;
   const cy=oldHeight?((viewport.scrollTop+viewport.clientHeight/2-picture.offsetTop)/oldHeight):.5;
   base=Math.min(viewport.clientWidth/picture.naturalWidth,viewport.clientHeight/picture.naturalHeight);
   if(!Number.isFinite(base)||base<=0)return;
   const scale=base*zoom;
   picture.style.width=Math.max(1,Math.floor(picture.naturalWidth*scale))+'px';
   picture.style.height=Math.max(1,Math.floor(picture.naturalHeight*scale))+'px';
   if(center){viewport.scrollLeft=picture.offsetLeft+picture.offsetWidth*cx-viewport.clientWidth/2;viewport.scrollTop=picture.offsetTop+picture.offsetHeight*cy-viewport.clientHeight/2;}
   status.textContent=zoom===1?'Ajustado ao ecrã':Math.round(zoom*100)+'% do ajuste';
   minus.disabled=zoom<=1;plus.disabled=zoom>=8;fit.disabled=zoom===1;
 }
 function changeZoom(factor){if(!picture.naturalWidth)return;zoom=Math.min(8,Math.max(1,zoom*factor));layout();}
 function open(img){
   if(dialog.open)return;
   const src=img.currentSrc||img.src;if(!src)return;
   const ed=document.getElementById('fillVisualEditor');const sel=window.getSelection();
   editorRange=null;
   if(ed&&sel?.rangeCount&&ed.contains(sel.getRangeAt(0).commonAncestorContainer))editorRange=sel.getRangeAt(0).cloneRange();
   origin=img;priorFocus=document.activeElement;previousOverflow=document.body.style.overflow;
   zoom=1;picture.style.width='';picture.style.height='';picture.hidden=true;status.textContent='A carregar imagem…';minus.disabled=plus.disabled=fit.disabled=true;
   const ticket=++generation;
   picture.onload=()=>{if(ticket!==generation||!dialog.open)return;picture.hidden=false;layout(false);viewport.scrollLeft=0;viewport.scrollTop=0;};
   picture.onerror=()=>{if(ticket===generation&&dialog.open){picture.hidden=true;status.textContent='Não foi possível carregar a imagem.';}};
   picture.alt=img.alt||'Imagem do enunciado';
   dialog.showModal();document.body.style.overflow='hidden';
   picture.src=src;
   if(picture.complete&&picture.naturalWidth)picture.onload();
 }
 document.addEventListener('click',e=>{
   const img=e.target.closest?.(selector);if(!img||dialog.contains(img)||e.button!==0||img.closest('#physicsFormulaEditorPreview.physics-live-selecting'))return;
   e.preventDefault();e.stopPropagation();open(img);
 },true);
 // Do not move the insertion point in the multimedia editor on pointer clicks.
 document.addEventListener('mousedown',e=>{if(e.button===0&&e.target.closest?.('.editor-inline-image img'))e.preventDefault();},true);
 document.addEventListener('keydown',e=>{
   if(dialog.open){
     if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();dialog.close();}
     else if(e.key==='+'||e.key==='='||e.key==='-'){e.preventDefault();e.stopImmediatePropagation();changeZoom(e.key==='-'?1/1.5:1.5);}
     return;
   }
   if((e.key==='Enter'||e.key===' ')&&e.target.matches?.(selector)){e.preventDefault();e.stopImmediatePropagation();open(e.target);}
 },true);
 minus.addEventListener('click',()=>changeZoom(1/1.5));plus.addEventListener('click',()=>changeZoom(1.5));
 fit.addEventListener('click',()=>{zoom=1;layout(false);viewport.scrollLeft=0;viewport.scrollTop=0;});
 document.getElementById('questionImageClose').addEventListener('click',()=>dialog.close());
 viewport.addEventListener('wheel',e=>{if(!e.ctrlKey&&!e.metaKey)return;e.preventDefault();changeZoom(e.deltaY<0?1.2:1/1.2);},{passive:false});
 viewport.addEventListener('dblclick',e=>{if(e.target===picture){zoom=zoom===1?2:1;layout();}});
 window.addEventListener('resize',()=>{if(dialog.open)layout();});
 dialog.addEventListener('close',()=>{
   ++generation;picture.onload=picture.onerror=null;picture.removeAttribute('src');picture.hidden=true;document.body.style.overflow=previousOverflow;
   const ed=document.getElementById('fillVisualEditor');
   if(editorRange&&ed?.contains(editorRange.commonAncestorContainer)&&origin?.closest('.editor-inline-image')){
     ed.focus({preventScroll:true});const sel=window.getSelection();sel.removeAllRanges();sel.addRange(editorRange);
   }else if(priorFocus?.isConnected&&priorFocus!==document.body){priorFocus.focus({preventScroll:true});}
   else if(origin?.isConnected){origin.focus({preventScroll:true});}
   editorRange=null;origin=null;priorFocus=null;
 });
})();
