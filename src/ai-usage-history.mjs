// Usage history utilities. User login sessions survive browser refresh and end
// at manual sign-out or token expiry, independently of component lifecycle.
const SESSION_PREFIX="vocab_ai_login_session_v1:";
const EVENTS_PREFIX="vocab_ai_events_v1:";
export const makeEmptyUsage=()=>({calls:0,input:0,output:0,cost:0});
export const sessionStorageKey=userId=>SESSION_PREFIX+userId;
export const eventStorageKey=userId=>EVENTS_PREFIX+userId;
export function getTokenExpiry(token) {
 try {
  const part=token.split(".")[1];
  if(!part)return null;
  const decoded=atob(part.replace(/-/g,"+").replace(/_/g,"/"));
  const exp=JSON.parse(decoded).exp;
  return Number.isFinite(Number(exp))?Number(exp)*1000:null;
 } catch {return null;}
}
export function ensureLoginSession(userId,store,generateId) {
 const key=sessionStorageKey(userId);
 try {
  const existing=JSON.parse(store.getItem(key)||"null");
  if(existing?.id && existing?.startedAt)return existing;
 }catch{}
 const session={id:generateId(),startedAt:new Date().toISOString()};
 store.setItem(key,JSON.stringify(session));
 return session;
}
export function endLoginSession(userId,store) {
 if(userId)store.removeItem(sessionStorageKey(userId));
}
export function addLocalUsageEvent(userId,record,store) {
 const key=eventStorageKey(userId);
 let rows=[];
 try {rows=JSON.parse(store.getItem(key)||"[]");if(!Array.isArray(rows))rows=[];}catch{}
 if(rows.some(row=>row.id===record.id))return rows;
 rows.push(record);
 // Local backup only. Cloud is the source of truth after SQL migration.
 rows=rows.slice(-3000);
 try{store.setItem(key,JSON.stringify(rows));}catch{}
 return rows;
}
export function readLocalUsageEvents(userId,store) {
 try{const data=JSON.parse(store.getItem(eventStorageKey(userId))||"[]");return Array.isArray(data)?data:[];}catch{return [];}
}
export function sumUsageEvents(events) {
 return events.reduce((acc,e)=>{
  acc.calls++;
  acc.input+=Math.max(0,Number(e.input_tokens)||0);
  acc.output+=Math.max(0,Number(e.output_tokens)||0);
  acc.cost+=Math.max(0,Number(e.estimated_cost_usd)||0);
  return acc;
 },makeEmptyUsage());
}
export function usageByMonth(events) {
 const months=new Map();
 for(const event of events) {
  const date=new Date(event.created_at);
  if(!Number.isFinite(date.getTime()))continue;
  const month=String(date.getFullYear())+"-"+String(date.getMonth()+1).padStart(2,"0");
  const agg=months.get(month)||{month,...makeEmptyUsage()};
  const subtotal=sumUsageEvents([event]);
  agg.calls+=subtotal.calls;agg.input+=subtotal.input;agg.output+=subtotal.output;agg.cost+=subtotal.cost;
  months.set(month,agg);
 }
 return [...months.values()].sort((a,b)=>a.month.localeCompare(b.month));
}
export function mergeById(cloudRows,localRows) {
 const records=new Map();
 // Include local entries that haven't yet been synchronized, without double count.
 for(const row of localRows||[])if(row?.id)records.set(row.id,row);
 for(const row of cloudRows||[])if(row?.id)records.set(row.id,row);
 return [...records.values()].sort((a,b)=>String(a.created_at).localeCompare(String(b.created_at)));
}
