import test from "node:test";
import assert from "node:assert/strict";
import {ensureLoginSession,endLoginSession,addLocalUsageEvent,readLocalUsageEvents,sumUsageEvents,usageByMonth,mergeById} from "../src/ai-usage-history.mjs";
const store=()=>{const data=new Map();return {getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};};
test("login session persists after page reload and ends at logout",()=>{
 const s=store();const first=ensureLoginSession("user",s,()=>"session-a");
 const restored=ensureLoginSession("user",s,()=>"session-b");
 assert.equal(first.id,restored.id);
 endLoginSession("user",s);
 assert.equal(ensureLoginSession("user",s,()=>"session-c").id,"session-c");
});
test("events remain separated by user and monthly totals sum correctly",()=>{
 const s=store();
 const a={id:"a",session_id:"x",created_at:"2026-11-25T10:00:00Z",input_tokens:100,output_tokens:40,estimated_cost_usd:0.001};
 const b={...a,id:"b",created_at:"2026-12-01T10:00:00Z",input_tokens:200,output_tokens:80,estimated_cost_usd:0.002};
 addLocalUsageEvent("user-a",a,s);addLocalUsageEvent("user-a",b,s);addLocalUsageEvent("user-a",b,s);
 assert.equal(readLocalUsageEvents("user-b",s).length,0);
 const rows=readLocalUsageEvents("user-a",s);
 assert.equal(rows.length,2);
 assert.equal(sumUsageEvents(rows).input,300);
 assert.deepEqual(usageByMonth(rows).map(m=>[m.month,m.calls]),[["2026-11",1],["2026-12",1]]);
 assert.equal(sumUsageEvents(mergeById(rows,[a])).calls,2);
});
