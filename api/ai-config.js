// Server-side source of truth for Claude models and per-task token limits.
// Tune these settings without changing any React component.
export const AI_MODELS = Object.freeze({
  economy: process.env.CLAUDE_MODEL_ECONOMY || "claude-haiku-5-5",
  quality: process.env.CLAUDE_MODEL_QUALITY || "claude-sonnet-5-5",
});

export const AI_TASKS = Object.freeze({
  dictionary: { tier: "economy", maxTokens: 1800 },
  examples:   { tier: "economy", maxTokens: 280 },
  combine:    { tier: "economy", maxTokens: 550 },
  story:      { tier: "economy", maxTokens: 3000 },
  cloze:      { tier: "economy", maxTokens: 2200 },
  chat:       { tier: "quality", maxTokens: 260 },
});

// Server-owned cost estimates, USD per 1,000,000 input/output tokens.
export const AI_PRICING_USD_PER_MILLION = Object.freeze({
  "claude-haiku-5-5": { input: 0.10, output: 0.50 },
  "claude-sonnet-5-5": { input: 2.00, output: 10.00 },
  "claude-opus-5-5": { input: 4.00, output: 20.00 },
});

export const SELECTABLE_MODELS = Object.freeze([
  "claude-haiku-5-5", "claude-sonnet-5-5", "claude-opus-5-5",
]);

export function resolveAiTask(task, requestedModel = null) {
  const entry = Object.prototype.hasOwnProperty.call(AI_TASKS, task) ? AI_TASKS[task] : null;
  if (!entry) return null;
  return { model: SELECTABLE_MODELS.includes(requestedModel) ? requestedModel : AI_MODELS[entry.tier], maxTokens: entry.maxTokens };
}
