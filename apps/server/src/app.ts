import Fastify, { type FastifyInstance } from 'fastify';
import { ZodError } from 'zod';
import { computeShares, MoneyError, paise } from '@flatmate/financial-engine';
import { splitPreviewRequest, type ApiError, type HealthResponse } from '@flatmate/shared';
import { AppError } from './errors';

export const VERSION = '0.1.0';

export function buildApp(): FastifyInstance {
  const app = Fastify({ logger: false, bodyLimit: 1_000_000 });

  app.setErrorHandler((err, _req, reply) => {
    let body: ApiError;
    let status: number;
    if (err instanceof ZodError) {
      status = 400;
      body = { error: { code: 'VALIDATION', message: 'Invalid input', details: err.flatten() } };
    } else if (err instanceof MoneyError) {
      status = 400;
      body = { error: { code: 'VALIDATION', message: err.message } };
    } else if (err instanceof AppError) {
      status = err.status;
      body = { error: { code: err.code, message: err.message, details: err.details } };
    } else {
      status = 500;
      app.log.error(err);
      body = { error: { code: 'INTERNAL', message: 'Internal server error' } };
    }
    void reply.status(status).send(body);
  });

  app.get('/api/v1/health', async (): Promise<HealthResponse> => ({
    status: 'ok',
    version: VERSION,
    time: new Date().toISOString(),
  }));

  // Pure engine endpoint: authoritative split preview (auth added in Phase 3).
  app.post('/api/v1/expenses/preview-split', async (req) => {
    const { total, split } = splitPreviewRequest.parse(req.body);
    return { shares: computeShares(paise(total), split) };
  });

  return app;
}
