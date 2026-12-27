/** Optional providers. Keys stay in Worker secrets and never enter browser code. */
const hosted = [
  { key: "GROQ_API_KEY", url: "https://api.groq.com/openai/v1/chat/completions", model: "openai/gpt-oss-20b", reasoning: true },
  { key: "SAMBANOVA_API_KEY", url: "https://api.sambanova.ai/v1/chat/completions", model: "gpt-oss-120b" },
];

export class ProviderBlocked extends Error {}

function ollamaEndpoint(base) {
  try {
    const url = new URL(base);
    // Only an administrator can set this value. Never follow redirects with credentials.
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash ||
        url.hostname === "localhost" || url.hostname === "ollama.com" || url.hostname.endsWith(".ollama.com")) return null;
    return url.href.replace(/\/$/, "") + "/api/chat";
  } catch {
    return null;
  }
}

function providers(env) {
  const result = hosted.filter(({ key }) => typeof env[key] === "string" && env[key].trim())
    .map(p => ({ ...p, token: env[p.key] }));
  const url = ollamaEndpoint(env.OLLAMA_BASE_URL);
  if (url && typeof env.OLLAMA_API_KEY === "string" && env.OLLAMA_API_KEY.trim() &&
      typeof env.OLLAMA_MODEL === "string" && env.OLLAMA_MODEL.trim()) {
    result.push({ url, model: env.OLLAMA_MODEL, token: env.OLLAMA_API_KEY, ollama: true });
  }
  return result;
}

/** Yield complete replies only. A refusal stops the chain, including after an HTTP 200. */
export async function* fallbackReplies(env, input, signal) {
  for (const provider of providers(env)) {
    if (signal?.aborted) return;
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal?.addEventListener("abort", abort, { once: true });
    const timer = setTimeout(abort, 6500);
    try {
      const headers = { "Content-Type": "application/json" };
      if (provider.token) headers.Authorization = "Bearer " + provider.token;
      const body = provider.ollama
        ? { model: provider.model, messages: input.messages, stream: false,
            options: { temperature: input.temperature, num_predict: input.max_tokens } }
        : { model: provider.model, messages: input.messages, stream: false, temperature: input.temperature,
            ...(provider.reasoning
              ? { reasoning_effort: "low", max_completion_tokens: input.max_tokens + 400 }
              : { max_tokens: input.max_tokens }) };
      const response = await fetch(provider.url, {
        method: "POST", headers, body: JSON.stringify(body), signal: controller.signal, redirect: "manual",
      });
      const data = await response.json();
      if (!response.ok) {
        console.warn("Jet provider failed", provider.key ?? "OLLAMA", "HTTP", response.status);
        const error = data.error;
        const description = typeof error === "string" ? error : JSON.stringify(error ?? {});
        if (/content[_ .-]?(?:policy|filter)|safety[_ .-]?(?:violation|blocked)|moderation/i.test(description))
          throw new ProviderBlocked("content policy");
        continue;
      }
      const choice = data.choices?.[0];
      if (choice?.finish_reason === "content_filter" || choice?.message?.refusal || data.message?.refusal)
        throw new ProviderBlocked("content policy");
      // Truncated actions or answers must not be passed to the browser as completed.
      if (choice?.finish_reason === "length" || (provider.ollama && data.done !== true)) continue;
      const answer = provider.ollama ? data.message?.content : choice?.message?.content;
      if (typeof answer === "string" && answer.trim() && answer.length <= 12000) yield answer;
    } catch (error) {
      if (error instanceof ProviderBlocked) throw error;
      console.warn("Jet provider failed", provider.key ?? "OLLAMA", error?.name ?? "Error");
      // A network error, invalid response or timeout affects only this provider.
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
    }
  }
}
