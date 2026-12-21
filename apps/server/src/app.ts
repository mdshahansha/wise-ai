import Fastify, { type FastifyInstance } from 'fastify';
import { ZodError } from 'zod';
import { computeShares, MoneyError, paise } from '@flatmate/financial-engine';
import { splitPreviewRequest, type ApiError, type HealthResponse } from '@flatmate/shared';
import type { DB } from './database/db';
import { AppError } from './errors';
import { requireActor } from './core/context';
import { authenticate, registerAuthRoutes } from './modules/auth';
import { registerExpenseRoutes } from './modules/expenses';
import { registerMemberRoutes } from './modules/members';
import { registerRentRoutes } from './modules/rent';
import { registerRoomRoutes } from './modules/rooms';
import { registerPaymentRoutes } from './modules/payments';
import { registerNotificationRoutes } from './modules/notifications';
import { registerGroupRoutes } from './modules/groups';
import { registerPushRoutes } from './modules/push';
import { noPush, type PushSenders } from './push/senders';
import { registerRentomojoRoutes } from './modules/rentomojo';
import { registerSyncRoutes } from './modules/sync';
import { registerBackupRoutes } from './modules/backups';
import { registerReportRoutes } from './modules/reports';
import { registerAiRoutes, type AiOptions } from './modules/ai';
import { noLlm } from './ai/ollama';
import fastifyStatic from '@fastify/static';
import type { ServerOptions } from 'node:https';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { contentSecurityPolicy } from './core/csp';

export interface AppOptions {
  /** Folder holding flatmate.sqlite; backups go in its `backups` subfolder. */
  dataDir?: string;
  /** Built web app (apps/web/dist). When set, the host serves the PWA itself. */
  webRoot?: string;
  /** TLS key and certificate, e.g. from `tailscale cert`. */
  https?: Pick<ServerOptions, 'key' | 'cert'>;
  /** Local AI: model client and Tesseract path. Defaults to no model and `tesseract` on PATH. */
  ai?: AiOptions;
  /** Device alerts. Off unless set up; in-app notifications work either way. */
  push?: PushSenders;
}

export const VERSION = '0.6.0';
export const CSRF_HEADER = 'x-flatmate';

declare module 'fastify' {
  interface FastifyInstance {
    /** Every API route registered, for the authorization matrix test. */
    apiRoutes: { method: string; url: string }[];
  }
}

export function buildApp(db: DB, opts: AppOptions = {}): FastifyInstance {
  const app = (opts.https
    ? Fastify({ logger: false, bodyLimit: 1_000_000, trustProxy: false, https: opts.https })
    : Fastify({ logger: false, bodyLimit: 1_000_000, trustProxy: false })) as unknown as FastifyInstance;
  const apiRoutes: { method: string; url: string }[] = [];
  app.decorate('apiRoutes', apiRoutes);
  app.addHook('onRoute', (r) => {
    for (const m of [r.method].flat()) if (m !== 'HEAD' && r.url.startsWith('/api/')) apiRoutes.push({ method: m, url: r.url });
  });

  const indexPath = opts.webRoot ? join(opts.webRoot, 'index.html') : undefined;
  const csp = indexPath && existsSync(indexPath) ? contentSecurityPolicy(readFileSync(indexPath, 'utf8')) : "default-src 'none'; frame-ancestors 'none'";

  app.addHook('onRequest', async (req, reply) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('Referrer-Policy', 'no-referrer');
    reply.header('X-Frame-Options', 'DENY');
    reply.header('Cross-Origin-Opener-Policy', 'same-origin');
    reply.header('Permissions-Policy', 'camera=(self), microphone=(), geolocation=(), payment=()');
    reply.header('Content-Security-Policy', csp);
    if (opts.https) reply.header('Strict-Transport-Security', 'max-age=31536000');
    if (!req.url.startsWith('/api/')) return;
    reply.header('Cache-Control', 'no-store');
    // CSRF defence in depth (cookies are SameSite=Strict): mutations must carry a custom header.
    if (req.method !== 'GET' && req.method !== 'HEAD' && req.headers[CSRF_HEADER] !== '1') {
      throw new AppError('FORBIDDEN', 'Missing request header', 403);
    }
    authenticate(db, req);
  });

  app.setErrorHandler((err, _req, reply) => {
    let body: ApiError;
    let status: number;
    if (err instanceof ZodError) {
      status = 400;
      body = { error: { code: 'VALIDATION', message: err.issues[0]?.message ?? 'Invalid input', details: err.flatten() } };
    } else if (err instanceof MoneyError) {
      status = 400;
      body = { error: { code: 'VALIDATION', message: err.message } };
    } else if (err instanceof AppError) {
      status = err.status;
      body = { error: { code: err.code, message: err.message, details: err.details } };
    } else if ((err as { statusCode?: number }).statusCode === 400) {
      status = 400;
      body = { error: { code: 'VALIDATION', message: 'Malformed request' } };
    } else {
      status = 500;
      console.error(err);
      body = { error: { code: 'INTERNAL', message: 'Internal server error' } };
    }
    void reply.status(status).send(body);
  });

  app.get('/api/v1/health', async (): Promise<HealthResponse> => ({ status: 'ok', version: VERSION, time: new Date().toISOString() }));

  app.post('/api/v1/expenses/preview-split', async (req) => {
    requireActor(req);
    const { total, split } = splitPreviewRequest.parse(req.body);
    return { shares: computeShares(paise(total), split) };
  });

  registerAuthRoutes(app, db);
  registerMemberRoutes(app, db);
  registerRoomRoutes(app, db);
  registerExpenseRoutes(app, db);
  registerRentRoutes(app, db);
  registerPaymentRoutes(app, db);
  registerNotificationRoutes(app, db);
  registerGroupRoutes(app, db);
  registerPushRoutes(app, db, opts.push ?? noPush);
  registerRentomojoRoutes(app, db);
  registerSyncRoutes(app, db);
  registerBackupRoutes(app, db, opts.dataDir);
  registerReportRoutes(app, db);
  registerAiRoutes(app, db, opts.ai ?? { llm: noLlm, tesseract: 'tesseract' });

  if (opts.webRoot) {
    const webRoot = opts.webRoot;
    void app.register(fastifyStatic, {
      root: webRoot,
      wildcard: false,
      cacheControl: false,
      // Serves the .br / .gz files written at build time when the browser accepts them.
      preCompressed: true,
      // Hashed build files never change; the shell and service worker must always revalidate.
      setHeaders: (res, path) => {
        res.raw.setHeader('Cache-Control', /[\\/]assets[\\/]/.test(path) ? 'public, max-age=31536000, immutable' : 'no-cache');
      },
    });
    // Client-side routes (/payments, /members/…) load the app shell.
    app.setNotFoundHandler((req, reply) => {
      if (req.method === 'GET' && !req.url.startsWith('/api/')) return reply.header('Cache-Control', 'no-cache').sendFile('index.html');
      return reply.status(404).send({ error: { code: 'NOT_FOUND', message: 'Not found' } });
    });
  }
  return app;
}
