import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import express from 'express';

let app: ReturnType<typeof express>;

beforeAll(async () => {
  process.env.DATABASE_URL = process.env.DATABASE_URL || 'postgresql://council:council@localhost:5432/council';
  process.env.MORPHEUS_BASE_URL = process.env.MORPHEUS_BASE_URL || 'https://api.mor.org/api/v1';
  process.env.MORPHEUS_API_KEY = process.env.MORPHEUS_API_KEY || 'test';
  process.env.MORPHEUS_MODEL = process.env.MORPHEUS_MODEL || 'hermes-3-llama-3.1-405b';
  process.env.MORPHEUS_ORCHESTRATOR_MODEL = process.env.MORPHEUS_ORCHESTRATOR_MODEL || 'venice:web';
  process.env.MORPHEUS_FALLBACK_MODEL = process.env.MORPHEUS_FALLBACK_MODEL || 'qwen3-235b';
  process.env.GROQ_BASE_URL = process.env.GROQ_BASE_URL || 'https://api.groq.com/openai/v1';
  process.env.GROQ_API_KEY = process.env.GROQ_API_KEY || 'test';
  process.env.GROQ_MODEL = process.env.GROQ_MODEL || 'llama-3.3-70b-versatile';
  process.env.GROQ_ORCHESTRATOR_MODEL = process.env.GROQ_ORCHESTRATOR_MODEL || 'llama-3.3-70b-versatile';
  process.env.GROQ_FALLBACK_API_KEY = process.env.GROQ_FALLBACK_API_KEY || 'test';
  process.env.CORS_ORIGINS = process.env.CORS_ORIGINS || 'http://localhost:3000';
  process.env.LENS_PACK = process.env.LENS_PACK || 'hands-of-the-void';
  process.env.EMAIL_PROVIDER = 'none';

  const { createRoutes } = await import('./routes.js');
  const { loadLensPack } = await import('../config/lensPack.js');
  const { WebSocketHub } = await import('../ws/hub.js');

  app = express();
  app.use(express.json());

  const lensPack = await loadLensPack(process.env.LENS_PACK);
  const wsHub = new WebSocketHub();
  app.use(createRoutes(lensPack, wsHub));
  app.get('/api/health', (_req, res) => res.json({ ok: true }));
});

describe('GET /api/health', () => {
  it('should return 200 OK', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
  });
});
