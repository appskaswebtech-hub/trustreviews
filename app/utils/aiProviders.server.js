// app/utils/aiProviders.server.js
// Talks to the merchant's own AI account: OpenAI (ChatGPT), Anthropic (Claude)
// or Google (Gemini). The key and optional model come from the shop's
// Integration row (providers.js: AI_PROVIDER_KEYS). Server-only.
//
// callAi() returns { text, refused }. On an HTTP failure it throws an Error
// carrying `status` (and `provider`); utils/ai.server.js turns that into a
// message for the merchant.
import Anthropic from "@anthropic-ai/sdk";
import { AI_DEFAULT_MODELS } from "./providers";

const OPENAI_URL = "https://api.openai.com/v1";
const GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta";
const TIMEOUT_MS = 120000;

// Claude: server-side refusal fallback only exists on these models.
const CLAUDE_FALLBACK_MODELS = new Set(["claude-fable-5-2", "claude-fable-5-1", "claude-opus-5-5", "claude-opus-5"]);
const CLAUDE_FALLBACK_BETA = "server-side-fallback-2026-07-01";
// Claude models that accept output_config.effort.
const CLAUDE_EFFORT_MODEL = /^claude-(fable|mythos|opus-5|opus-4-[5-8]|sonnet-5|sonnet-4-6|haiku-5)/;

export function modelFor(provider, model) {
  // Google shows model names as "models/gemini-…"; the URL already adds "models/".
  return String(model || "").trim().replace(/^models\//, "") || AI_DEFAULT_MODELS[provider];
}

function httpError(provider, status, message) {
  return Object.assign(new Error(message || `HTTP ${status}`), { status, provider });
}

async function fetchJson(url, init) {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  let body = null;
  try { body = await res.json(); } catch { body = null; }
  return { res, body };
}

// Tests can swap the Anthropic client factory.
let anthropicFactory = (apiKey) => new Anthropic({ apiKey, timeout: TIMEOUT_MS });
export function setAnthropicFactoryForTests(factory) {
  anthropicFactory = factory || ((apiKey) => new Anthropic({ apiKey, timeout: TIMEOUT_MS }));
}

async function callOpenAi({ apiKey, model, system, prompt, maxTokens }) {
  const { res, body } = await fetchJson(`${OPENAI_URL}/chat/completions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      max_completion_tokens: maxTokens,
      messages: [
        ...(system ? [{ role: "system", content: system }] : []),
        { role: "user", content: prompt },
      ],
    }),
  });
  if (!res.ok) throw httpError("openai", res.status, body?.error?.message);
  const message = body?.choices?.[0]?.message || {};
  if (message.refusal) return { text: "", refused: true };
  return { text: String(message.content || ""), refused: false };
}

async function callGemini({ apiKey, model, system, prompt, maxTokens }) {
  const { res, body } = await fetchJson(`${GEMINI_URL}/models/${encodeURIComponent(model)}:generateContent`, {
    method: "POST",
    headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json" },
    body: JSON.stringify({
      ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { maxOutputTokens: maxTokens },
    }),
  });
  if (!res.ok) throw httpError("gemini", res.status, body?.error?.message);
  if (body?.promptFeedback?.blockReason) return { text: "", refused: true };
  const candidate = body?.candidates?.[0];
  if (!candidate || ["SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII", "RECITATION"].includes(candidate.finishReason)) {
    return { text: "", refused: true };
  }
  const text = (candidate.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || "").join("");
  return { text, refused: false };
}

async function callClaude({ apiKey, model, system, prompt, maxTokens, effort }) {
  const client = anthropicFactory(apiKey);
  const params = {
    model,
    max_tokens: maxTokens,
    ...(system ? { system } : {}),
    messages: [{ role: "user", content: prompt }],
    ...(CLAUDE_EFFORT_MODEL.test(model) && effort ? { output_config: { effort } } : {}),
  };
  let response;
  try {
    response = CLAUDE_FALLBACK_MODELS.has(model)
      ? await client.beta.messages.create({ ...params, betas: [CLAUDE_FALLBACK_BETA], fallbacks: "default" })
      : await client.messages.create(params);
  } catch (error) {
    throw httpError("anthropic", error?.status || 0, error?.message);
  }
  if (response.stop_reason === "refusal") return { text: "", refused: true };
  const text = (response.content || []).filter((b) => b.type === "text").map((b) => b.text).join("");
  return { text, refused: false };
}

const CALLERS = { openai: callOpenAi, anthropic: callClaude, gemini: callGemini };

export async function callAi({ provider, apiKey, model, system, prompt, maxTokens = 4000, effort = "low" }) {
  const call = CALLERS[provider];
  if (!call) throw httpError(provider, 0, "Unknown AI provider");
  return call({ apiKey, model: modelFor(provider, model), system, prompt, maxTokens, effort });
}

// ---- Test Connection (Integrations page) ----
// Checks both the key and the model, so a typo in either is caught here
// instead of on the first AI request.
function testResult(status, label, model, message) {
  if (status === 401 || status === 403) return { ok: false, error: `${label} rejected this API key.` };
  if (status === 404) return { ok: false, error: `Model "${model}" was not found for this key. Leave the model empty or enter one your account can use.` };
  if (status === 429) return { ok: false, error: `${label} says this account is over its limit or has no credit left.` };
  return { ok: false, error: message || `${label} could not be reached (HTTP ${status}).` };
}

async function testOpenAi(apiKey, model) {
  const m = modelFor("openai", model);
  try {
    const { res, body } = await fetchJson(`${OPENAI_URL}/models/${encodeURIComponent(m)}`, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    return res.ok ? { ok: true } : testResult(res.status, "OpenAI", m, body?.error?.message);
  } catch (error) {
    return { ok: false, error: `OpenAI could not be reached: ${error.message}` };
  }
}

async function testGemini(apiKey, model) {
  const m = modelFor("gemini", model);
  try {
    const { res, body } = await fetchJson(`${GEMINI_URL}/models/${encodeURIComponent(m)}`, {
      headers: { "x-goog-api-key": apiKey },
    });
    // Gemini answers a bad key with 400 API_KEY_INVALID.
    if (res.status === 400 && /api key/i.test(body?.error?.message || "")) return testResult(401, "Google", m);
    return res.ok ? { ok: true } : testResult(res.status, "Google", m, body?.error?.message);
  } catch (error) {
    return { ok: false, error: `Google could not be reached: ${error.message}` };
  }
}

async function testClaude(apiKey, model) {
  const m = modelFor("anthropic", model);
  try {
    await anthropicFactory(apiKey).models.retrieve(m);
    return { ok: true };
  } catch (error) {
    return error?.status
      ? testResult(error.status, "Anthropic", m, error.message)
      : { ok: false, error: `Anthropic could not be reached: ${error?.message}` };
  }
}

export const AI_TESTERS = { openai: testOpenAi, anthropic: testClaude, gemini: testGemini };
