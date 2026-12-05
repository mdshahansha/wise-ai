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
});

export type Config = z.infer<typeof envSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const config = envSchema.parse(env);
  if (config.FLATMATE_HOST === '0.0.0.0' || config.FLATMATE_HOST === '::') {
    throw new Error('Refusing to bind to all interfaces. Set FLATMATE_HOST to the Tailscale IP or 127.0.0.1.');
  }
  if (Boolean(config.FLATMATE_TLS_CERT) !== Boolean(config.FLATMATE_TLS_KEY)) {
    throw new Error('Set both FLATMATE_TLS_CERT and FLATMATE_TLS_KEY, or neither.');
  }
  return config;
}
