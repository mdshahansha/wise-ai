/**
 * Minimal client for a local Ollama server. Only ever talks to this computer (enforced in config),
 * so financial data never leaves the host. Every call has a timeout; failure means "no LLM", never an error page.
 */
export interface LlmClient {
  available(): Promise<boolean>;
  /** Asks for a JSON object. Returns undefined when the model is unavailable or answers with invalid JSON. */
  json(system: string, user: string): Promise<unknown>;
  readonly model: string;
}

export function ollamaClient(baseUrl: string, model: string, timeoutMs = 30_000): LlmClient {
  let cache: { ok: boolean; at: number } | null = null;
  const call = async (path: string, init?: RequestInit, ms = timeoutMs) => {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), ms);
    try { return await fetch(new URL(path, baseUrl), { ...init, signal: ctrl.signal }); } finally { clearTimeout(t); }
  };
  return {
    model,
    async available() {
      if (cache && Date.now() - cache.at < 60_000) return cache.ok;
      let ok = false;
      try {
        const res = await call('/api/tags', undefined, 1500);
        if (res.ok) {
          const tags = (await res.json()) as { models?: { name: string }[] };
          ok = (tags.models ?? []).some((m) => m.name === model || m.name.startsWith(`${model}:`) || m.name === `${model}:latest`);
        }
      } catch { ok = false; }
      cache = { ok, at: Date.now() };
      return ok;
    },
    async json(system, user) {
      try {
        const res = await call('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ model, stream: false, format: 'json', options: { temperature: 0 }, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }),
        });
        if (!res.ok) return undefined;
        const body = (await res.json()) as { message?: { content?: string } };
        return JSON.parse(body.message?.content ?? '');
      } catch { return undefined; }
    },
  };
}

/** Used when AI is switched off. */
export const noLlm: LlmClient = { model: 'none', available: async () => false, json: async () => undefined };
