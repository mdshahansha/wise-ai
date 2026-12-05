import { z } from 'zod';

const envSchema = z.object({
  /** Bind address. Must be the Tailscale IP (100.x.y.z) or 127.0.0.1 — never 0.0.0.0. */
  FLATMATE_HOST: z.string().default('127.0.0.1'),
  FLATMATE_PORT: z.coerce.number().int().min(1).max(65535).default(8787),
  FLATMATE_DATA_DIR: z.string().default('./data'),
});

export type Config = z.infer<typeof envSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const config = envSchema.parse(env);
  if (config.FLATMATE_HOST === '0.0.0.0' || config.FLATMATE_HOST === '::') {
    throw new Error('Refusing to bind to all interfaces. Set FLATMATE_HOST to the Tailscale IP or 127.0.0.1.');
  }
  return config;
}
