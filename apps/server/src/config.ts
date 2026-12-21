import { z } from 'zod';

const envSchema = z.object({
  /** Bind address. Must be the Tailscale IP (100.x.y.z) or 127.0.0.1 — never 0.0.0.0. */
  FLATMATE_HOST: z.string().default('127.0.0.1'),
  FLATMATE_PORT: z.coerce.number().int().min(1).max(65535).default(8787),
  FLATMATE_DATA_DIR: z.string().default('./data'),
  /** Built web app to serve. Defaults to apps/web/dist when it exists. */
  FLATMATE_WEB_ROOT: z.string().optional(),
  /** TLS certificate and key from `tailscale cert`. Both set turns HTTPS on. */
  FLATMATE_TLS_CERT: z.string().optional(),
  FLATMATE_TLS_KEY: z.string().optional(),
  /** Local AI. `auto` uses Ollama when it answers, `off` never calls it. Deterministic features always work. */
  FLATMATE_AI: z.enum(['auto', 'off']).default('auto'),
  FLATMATE_OLLAMA_URL: z.string().url().default('http://127.0.0.1:11434'),
  FLATMATE_OLLAMA_MODEL: z.string().default('qwen2.5:3b-instruct'),
  /** Contact address sent to browser push services, e.g. the host's own https address. Turns browser alerts on; needs HTTPS. */
  FLATMATE_PUSH_SUBJECT: z.string().regex(/^(https:\/\/|mailto:)/, 'FLATMATE_PUSH_SUBJECT must start with https:// or mailto:').optional(),
  /** Tesseract binary for bill scanning. */
  FLATMATE_TESSERACT: z.string().default('tesseract'),
});

export type Config = z.infer<typeof envSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const config = envSchema.parse(env);
  if (config.FLATMATE_HOST === '0.0.0.0' || config.FLATMATE_HOST === '::') {
    throw new Error('Refusing to bind to all interfaces. Set FLATMATE_HOST to the Tailscale IP or 127.0.0.1.');
  }
  const ollama = new URL(config.FLATMATE_OLLAMA_URL);
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(ollama.hostname)) {
    // Bills and balances must not leave the host.
    throw new Error('FLATMATE_OLLAMA_URL must point at this computer (127.0.0.1).');
  }
  if (Boolean(config.FLATMATE_TLS_CERT) !== Boolean(config.FLATMATE_TLS_KEY)) {
    throw new Error('Set both FLATMATE_TLS_CERT and FLATMATE_TLS_KEY, or neither.');
  }
  return config;
}
