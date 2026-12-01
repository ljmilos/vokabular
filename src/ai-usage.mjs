// Client-side model choices and transparent estimated spend. No API keys are stored here.
export const AI_MODEL_OPTIONS = Object.freeze([
 {id:"claude-haiku-5-5",label:"Claude Haiku 5.5",input:0.10,output:0.50},
 {id:"claude-sonnet-5-5",label:"Claude Sonnet 5.5",input:2.00,output:10.00},
 {id:"claude-opus-5-5",label:"Claude Opus 5.5",input:4.00,output:20.00},
]);
export const AI_CATEGORIES = Object.freeze([
 {id:"dictionary",label:"Dodavanje reči, prevod, sinonimi i IPA",defaultModel:"claude-haiku-5-5"},
 {id:"examples",label:"Dodatni primer rečenice",defaultModel:"claude-haiku-5-5"},
 {id:"combine",label:"Kombinovanje reči u rečenice",defaultModel:"claude-haiku-5-5"},
 {id:"story",label:"AI mini-priče",defaultModel:"claude-haiku-5-5"},
 {id:"cloze",label:"AI rečenice i dopunjavanje",defaultModel:"claude-haiku-5-5"},
 {id:"chat",label:"AI razgovor / tutor",defaultModel:"claude-sonnet-5-5"},
]);
const validModels = new Set(AI_MODEL_OPTIONS.map(m=>m.id));
export const DEFAULT_AI_MODELS = Object.fromEntries(AI_CATEGORIES.map(c=>[c.id,c.defaultModel]));
const key=(userId,suffix)=>"vocab_ai_v1:"+userId+":"+suffix;
export function sanitizeModelSelection(raw) {
 const out={...DEFAULT_AI_MODELS};
 if(raw && typeof raw==="object") for(const c of AI_CATEGORIES) {
  if(validModels.has(raw[c.id]))out[c.id]=raw[c.id];
 }
 return out;
}
export function emptyUsage(){return {calls:0,input:0,output:0,cost:0};}
export function readAiSettings(userId, storage) {
 try {
  const models=sanitizeModelSelection(JSON.parse(storage.getItem(key(userId,"models"))||"{}"));
  const log=JSON.parse(storage.getItem(key(userId,"usage"))||"null");
  const total=log && Number.isFinite(log.calls) ? {
   calls:Math.max(0,log.calls),input:Math.max(0,Number(log.input)||0),
   output:Math.max(0,Number(log.output)||0),cost:Math.max(0,Number(log.cost)||0)
  }:emptyUsage();
  const rawBudget=storage.getItem(key(userId,"remaining"));
  // The manually entered balance is a starting ESTIMATE, not Anthropic billing data.
  const balance=rawBudget===null?null:Number(rawBudget);
  return {models,total,remaining:Number.isFinite(balance)&&balance>=0?balance:null};
 } catch {return {models:{...DEFAULT_AI_MODELS},total:emptyUsage(),remaining:null};}
}
export function saveAiModels(userId,models,storage){
 const safe=sanitizeModelSelection(models);
 storage.setItem(key(userId,"models"),JSON.stringify(safe));
 return safe;
}
export function saveRemainingBudget(userId,amount,storage){
 const n=Number(amount);
 if(!Number.isFinite(n)||n<0||n>1000000)throw new Error("Unesi iznos između 0 i 1.000.000 USD.");
 storage.setItem(key(userId,"remaining"),String(n));
 return n;
}
export function recordAiUsage(userId, data, storage) {
 const model=AI_MODEL_OPTIONS.find(m=>m.id===data?.model);
 const u=data?.usage;
 if(!model||!u||!Number.isFinite(u.input_tokens)||!Number.isFinite(u.output_tokens))return null;
 const input=Math.max(0,u.input_tokens),output=Math.max(0,u.output_tokens);
 const cost=input*model.input/1e6+output*model.output/1e6;
 const before=readAiSettings(userId,storage);
 const delta={calls:1,input,output,cost};
 const total={calls:before.total.calls+1,input:before.total.input+input,output:before.total.output+output,cost:before.total.cost+cost};
 storage.setItem(key(userId,"usage"),JSON.stringify(total));
 let remaining=before.remaining;
 if(remaining!==null){remaining=Math.max(0,remaining-cost);storage.setItem(key(userId,"remaining"),String(remaining));}
 return {delta,total,remaining};
}
