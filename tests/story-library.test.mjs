import test from "node:test";
import assert from "node:assert/strict";
import {loadSavedStories, saveStoryLocally, deleteStoryLocally, searchSavedStories} from "../src/story-library.mjs";

function memoryStore() {
  const values = new Map();
  return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
}
const sample = {id:"s1",title:"Office Story",titleSr:"Kancelarijska priča",paragraphs:["A stapler was missing."],serbian:"Heftralica je nestala.",usedWords:["stapler"],selectionWords:["worth"]};

test("saves, loads and searches stories without calling AI", () => {
  const storage = memoryStore();
  const saved=saveStoryLocally("u1",sample,storage);
  assert.equal(saved.length,1);
  assert.ok(saved[0].savedAt);
  assert.equal(searchSavedStories(loadSavedStories("u1",storage),"kancelarijska").length,1);
  assert.equal(searchSavedStories(loadSavedStories("u1",storage),"stapler").length,1);
  assert.equal(searchSavedStories(loadSavedStories("u1",storage),"worth").length,1);
  assert.equal(searchSavedStories(loadSavedStories("u1",storage),"xyz").length,0);
});

test("does not duplicate an already saved story and isolates users", () => {
 const storage=memoryStore();
 saveStoryLocally("u1",sample,storage);
 assert.equal(saveStoryLocally("u1",sample,storage).length,1);
 assert.equal(loadSavedStories("u2",storage).length,0);
 assert.equal(deleteStoryLocally("u1","s1",storage).length,0);
});

test("does not persist incomplete stories", () => {
 const storage=memoryStore();
 assert.throws(()=>saveStoryLocally("u1",{...sample,paragraphs:[]},storage));
 assert.equal(loadSavedStories("u1",storage).length,0);
});
