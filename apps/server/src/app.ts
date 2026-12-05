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
import { registerRentomojoRoutes } from './modules/rentomojo';

export const VERSION = '0.3.0';
export const CSRF_HEADER = 'x-flatmate';

export function buildApp(db: DB): FastifyInstance {
  const app = Fastify({ logger: false, bodyLimit: 1_000_000, trustProxy: false });

  app.addHook('onRequest', async (req, reply) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('Referrer-Policy', 'no-referrer');
    reply.header('Cache-Control', 'no-store');
    if (!req.url.startsWith('/api/')) return;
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
  registerRentomojoRoutes(app, db);
  return app;
}
