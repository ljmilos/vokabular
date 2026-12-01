import test from "node:test";
import assert from "node:assert/strict";
import {DEFAULT_AI_MODELS,sanitizeModelSelection,readAiSettings,saveAiModels,saveRemainingBudget,recordAiUsage} from "../src/ai-usage.mjs";
const storage=()=>{const map=new Map();return {getItem:key=>map.has(key)?map.get(key):null,setItem:(k,v)=>map.set(k,v)}};
test("models are allowlisted and isolated per user",()=>{
 const s=storage();
 saveAiModels("u1",{dictionary:"claude-sonnet-5-5",chat:"arbitrary-invalid-model"},s);
 assert.equal(readAiSettings("u1",s).models.dictionary,"claude-sonnet-5-5");
 assert.equal(readAiSettings("u1",s).models.chat,DEFAULT_AI_MODELS.chat);
 assert.equal(readAiSettings("u2",s).models.dictionary,DEFAULT_AI_MODELS.dictionary);
});
test("usage is computed from provider tokens, persisted and estimates remaining budget",()=>{
 const s=storage();
 saveRemainingBudget("u1",5,s);
 const result=recordAiUsage("u1",{model:"claude-haiku-5-5",usage:{input_tokens:200,output_tokens:500}},s);
 assert.equal(result.total.calls,1);
 assert.equal(result.total.input,200);
 assert.equal(result.total.output,500);
 assert.ok(Math.abs(result.delta.cost-0.00027)<1e-10);
 assert.ok(result.remaining<5);
 assert.equal(readAiSettings("u1",s).total.calls,1);
 assert.equal(readAiSettings("u2",s).total.calls,0);
});
test("bad provider usage or unknown model cannot produce made-up prices",()=>{
 const s=storage();
 assert.equal(recordAiUsage("u1",{model:"model-x",usage:{input_tokens:100,output_tokens:2}},s),null);
 assert.equal(recordAiUsage("u1",{model:"claude-haiku-5-5"},s),null);
 assert.throws(()=>saveRemainingBudget("u1",-10,s));
});
