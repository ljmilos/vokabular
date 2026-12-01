import { resolveAiTask } from "./ai-config.js";
import { randomUUID } from "node:crypto";
import { AI_MODEL_OPTIONS } from "../src/ai-usage.mjs";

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
  let authenticatedUserId = null;
  try {
    const authResponse = await fetch(process.env.SUPABASE_URL.replace(/[/]$/,"") + "/auth/v1/user", {
      headers: { apikey: process.env.SUPABASE_KEY, Authorization: "Bearer " + accessToken }
    });
    if (!authResponse.ok) return res.status(401).json({ error: { message: "Sesija je istekla. Prijavi se ponovo." } });
    const authUser = await authResponse.json().catch(()=>null);
    if (!authUser?.id) return res.status(401).json({ error: { message: "Sesija nije potvrđena." } });
    authenticatedUserId = authUser.id;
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

    // Persist successful, authenticated calls with verified provider counters.
    // Store no prompts, API keys or message contents. A missing SQL migration
    // must not prevent Claude from returning a paid-for response.
    if (response.ok && data?.usage && Number.isFinite(data.usage.input_tokens) &&
      Number.isFinite(data.usage.output_tokens)) {
      const price = AI_MODEL_OPTIONS.find(entry => entry.id === options.model);
      const validUuid = value => typeof value === "string" &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
      if (price && validUuid(body?.session_id)) {
        const inputTokens = Math.max(0, Math.floor(data.usage.input_tokens));
        const outputTokens = Math.max(0, Math.floor(data.usage.output_tokens));
        const estimatedCost = inputTokens * price.input / 1_000_000 +
          outputTokens * price.output / 1_000_000;
        try {
          const saveResponse = await fetch(process.env.SUPABASE_URL.replace(/[/]$/, "") +
            "/rest/v1/vocab_ai_usage_events", {
            method: "POST",
            headers: {
              apikey: process.env.SUPABASE_KEY,
              Authorization: "Bearer " + accessToken,
              "Content-Type": "application/json",
              Prefer: "resolution=ignore-duplicates,return=minimal"
            },
            body: JSON.stringify({
              id: validUuid(body?.request_id) ? body.request_id : randomUUID(),
              user_id: authenticatedUserId,
              session_id: body.session_id,
              task, model: options.model,
              input_tokens: inputTokens, output_tokens: outputTokens,
              estimated_cost_usd: estimatedCost
            })
          });
          if (!saveResponse.ok) console.warn("ai_usage_persist", saveResponse.status);
        } catch (saveError) {
          console.warn("ai_usage_persist_error", saveError?.message || "error");
        }
      }
    }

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
