import { resolveAiTask } from "./ai-config.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: { message: "Method not allowed" } });

  const key = process.env.ANTHROPIC_API_KEY || process.env.VITE_ANTHROPIC_KEY;
  if (!key) return res.status(503).json({ error: { message: "AI API key is not configured." } });

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
    const task = typeof body?.task === "string" ? body.task : "";
    const options = resolveAiTask(task);
    if (!options) return res.status(400).json({ error: { message: "Unknown AI task." } });

    const messages = body?.messages;
    if (!Array.isArray(messages) || messages.length < 1 || messages.length > 12 ||
        !messages.every(m => ["user", "assistant"].includes(m?.role) &&
          typeof m?.content === "string" && m.content.length > 0 && m.content.length <= 32000)) {
      return res.status(400).json({ error: { message: "Invalid AI messages." } });
    }

    // Client can request fewer tokens but cannot choose a model or exceed the task budget.
    const requested = Number(body.max_tokens);
    const max_tokens = Number.isFinite(requested) && requested >= 64
      ? Math.min(Math.floor(requested), options.maxTokens) : options.maxTokens;

    const started = Date.now();
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": key,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({ model: options.model, max_tokens, messages }),
    });
    const data = await response.json().catch(() => ({ error: { message: "Invalid AI provider response." } }));

    // Usage is logged without prompts, vocabulary, conversation content, or API keys.
    console.info("ai_usage", JSON.stringify({
      task, model: options.model, status: response.status,
      input_tokens: data.usage?.input_tokens ?? null,
      output_tokens: data.usage?.output_tokens ?? null,
      duration_ms: Date.now() - started,
    }));

    return res.status(response.status).json(data);
  } catch (error) {
    console.error("ai_proxy_error", error?.message || "Unknown error");
    return res.status(500).json({ error: { message: "AI service error." } });
  }
}
