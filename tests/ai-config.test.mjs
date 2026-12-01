import test from "node:test";
import assert from "node:assert/strict";
import { AI_TASKS, AI_MODELS, resolveAiTask } from "../api/ai-config.js";

test("all configured tasks resolve with a model and a positive token budget", () => {
  for (const task of Object.keys(AI_TASKS)) {
    const config = resolveAiTask(task);
    assert.ok(config?.model);
    assert.ok(config.maxTokens >= 64);
  }
});

test("unknown AI task cannot select a model", () => {
  assert.equal(resolveAiTask("not-a-task"), null);
  assert.equal(resolveAiTask("__proto__"), null);
});

test("dictionary and chat use distinct configurable tiers", () => {
  assert.equal(resolveAiTask("dictionary").model, AI_MODELS.economy);
  assert.equal(resolveAiTask("chat").model, AI_MODELS.quality);
});

test("allowed override is used while arbitrary models are rejected", () => {
 assert.equal(resolveAiTask("dictionary","claude-sonnet-5-5").model,"claude-sonnet-5-5");
 assert.equal(resolveAiTask("dictionary","claude-opus-5-5").model,"claude-opus-5-5");
 assert.equal(resolveAiTask("dictionary","claude-invented-999").model,AI_MODELS.economy);
});
