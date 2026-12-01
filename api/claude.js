import { resolveAiTask } from "./ai-config.js";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: { message: "Method not allowed" } });

  const key = process.env.ANTHROPIC_API_KEY || process.env.VITE_ANTHROPIC_KEY;
  if (!key) return res.status(503).json({ error: { message: "AI API key is not configured." } });

  // Never expose the paid Anthropic API to unauthenticated public callers.
  const auth = req.headers.authorization || "";
  const accessToken = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!accessToken) return res.status(401).json({ error: { message: "Prijavi se pre korišćenja AI funkcija." } });
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_KEY) {
    return res.status(503).json({ error: { message: "Auth configuration is not available." } });
  }
  try {
    const authResponse = await fetch(process.env.SUPABASE_URL.replace(/[/]$/,"") + "/auth/v1/user", {
      headers: { apikey: process.env.SUPABASE_KEY, Authorization: "Bearer " + accessToken }
    });
    if (!authResponse.ok) return res.status(401).json({ error: { message: "Sesija je istekla. Prijavi se ponovo." } });
    const authUser = await authResponse.json().catch(()=>null);
    if (!authUser?.id) return res.status(401).json({ error: { message: "Sesija nije potvrđena." } });
  } catch {
    return res.status(503).json({ error: { message: "Autentifikacija trenutno nije dostupna." } });
  }

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
    const task = typeof body?.task === "string" ? body.task : "";
    const options = resolveAiTask(task, body?.model);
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

    // Haiku 5.5 defaults to adaptive thinking. For simple JSON generation, disable it
    // so thinking tokens do not exhaust the response budget before JSON is complete.
    // Sonnet 5.5 does not accept thinking: disabled; retain its default behavior.
    const generationOptions = options.model.startsWith("claude-haiku-5-5")
      ? { thinking: { type: "disabled" } }
      : { output_config: { effort: "low" } };

    const started = Date.now();
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": key,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({ model: options.model, max_tokens, messages, ...generationOptions }),
    });
    const data = await response.json().catch(() => ({ error: { message: "Invalid AI provider response." } }));

    // Usage is logged without prompts, vocabulary, conversation content, or API keys.
    console.info("ai_usage", JSON.stringify({
      task, model: options.model, status: response.status,
      input_tokens: data.usage?.input_tokens ?? null,
      output_tokens: data.usage?.output_tokens ?? null,
      duration_ms: Date.now() - started,
      stop_reason: data.stop_reason ?? null,
      content_types: Array.isArray(data.content) ? data.content.map(item => item.type) : [],
    }));

    return res.status(response.status).json(data);
  } catch (error) {
    console.error("ai_proxy_error", error?.message || "Unknown error");
    return res.status(500).json({ error: { message: "AI service error." } });
  }
}
