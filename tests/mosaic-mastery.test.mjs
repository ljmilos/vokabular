import test from "node:test";
import assert from "node:assert/strict";
import { learningNeedWeight, learningProgressPercent } from "../src/mosaic-mastery.mjs";

const word = {status: "new"};
const attempt = (grades) => ({
 total: grades.length,
 good: grades.filter(x=>x==="good").length,
 hard: grades.filter(x=>x==="hard").length,
 errors: grades.filter(x=>x==="again").length,
 events: grades.map((grade,i)=>({grade,time:Date.parse("2026-12-01T00:00:00Z")+i*60000}))
});
test("brand-new untouched words have maximum visual priority", () => {
 const untouched = learningNeedWeight(word, attempt([]));
 assert.equal(untouched, 15);
 assert.ok(untouched > learningNeedWeight(word, attempt(["again","again","again"])));
 assert.ok(untouched > learningNeedWeight({status:"known"},attempt([])));
});
test("successful spaced repetition gradually shrinks a tile", () => {
 const weights = [0,1,2,3,4,5,6].map(n => learningNeedWeight(word,attempt(Array(n).fill("good")),
  n ? {streak:n,interval_days:Math.max(1,n*2)} : null));
 for(let i=1;i<weights.length;i++) assert.ok(weights[i]<weights[i-1], `${weights[i]} should be smaller than ${weights[i-1]}`);
});
test("failures keep words larger; new failure restores some priority", () => {
 const winning = attempt(["good","good","good","good","good","good"]);
 const struggling = attempt(["again","hard","again","good","again","hard"]);
 assert.ok(learningNeedWeight(word,struggling) > learningNeedWeight(word,winning,{streak:6,interval_days:21}));
});
test("manual learning and known statuses receive progressively lower priority before reviews", () => {
 assert.ok(learningNeedWeight({status:"new"}) > learningNeedWeight({status:"learning"}));
 assert.ok(learningNeedWeight({status:"learning"}) > learningNeedWeight({status:"known"}));
});

test("progress starts at zero even if word is manually marked known", () => {
 assert.equal(learningProgressPercent({total:0,good:0}),0);
 assert.equal(learningProgressPercent({total:0,good:0},{streak:5,interval_days:21}),0);
});
test("progress increases with positive evidence and stays below 100", () => {
 const first=learningProgressPercent(attempt(["good"]),{streak:1,interval_days:1});
 const repeated=learningProgressPercent(attempt(Array(6).fill("good")),{streak:6,interval_days:21});
 assert.ok(first>0 && first<repeated);
 assert.ok(repeated<=99);
 const failures=learningProgressPercent(attempt(["again","hard","again","good","again","hard"]));
 assert.ok(failures<repeated);
});
