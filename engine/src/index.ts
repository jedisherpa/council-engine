import http from 'node:http';
import express from 'express';
import cors from 'cors';
import * as Sentry from '@sentry/node';
import { nodeProfilingIntegration } from '@sentry/profiling-node';
import pino from 'pino';
import { env } from './config/env.js';
import { loadLensPack } from './config/lensPack.js';
import { createRoutes } from './api/routes.js';
import { createC2Routes } from './api/v1/c2Routes.js';
import { createAdminRoutes } from './api/adminRoutes.js';
import { WebSocketHub } from './ws/hub.js';
import { registerWeeklyJobs } from './cron/weekly.js';
import { loadGovernancePolicies } from './governance/policyLoader.js';
import { createIntentValidator } from './governance/contactLensValidator.js';
import { DidRegistry } from './sphere/didRegistry.js';
import { SphereConductor } from './sphere/conductor.js';

const logger = pino({
  transport: process.env.NODE_ENV !== 'production' ? { target: 'pino-pretty' } : undefined
});

const app = express();

const sentryDsn = process.env.SENTRY_DSN?.trim();
if (sentryDsn && sentryDsn !== '__REPLACE__') {
  Sentry.init({
    dsn: sentryDsn,
    integrations: [
      Sentry.httpIntegration(),
      Sentry.expressIntegration(),
      nodeProfilingIntegration()
    ],
    tracesSampleRate: 1.0,
    profilesSampleRate: 1.0
  });
}

app.use(express.json({ limit: '2mb' }));
app.use(
  cors({
    origin: env.CORS_ORIGINS.split(',').map((v) => v.trim()),
    credentials: true
  })
);

const lensPack = await loadLensPack(env.LENS_PACK);
const governancePolicies = await loadGovernancePolicies({
  governanceDir: env.GOVERNANCE_DIR
});
const validateIntent = createIntentValidator(governancePolicies);
const didRegistry = new DidRegistry();
const conductor = new SphereConductor({
  conductorSecret: env.CONDUCTOR_PRIVATE_KEY,
  validateIntent
});
const server = http.createServer(app);
const wsHub = new WebSocketHub();

app.use(createRoutes(lensPack, wsHub));
app.use(
  createC2Routes({
    conductor,
    didRegistry
  })
);
app.use(createAdminRoutes({ lensPack, wsHub }));

logger.info(
  {
    governanceRoot: governancePolicies.governanceRoot,
    contactLensCount: governancePolicies.contactLensesByDid.size,
    checksums: governancePolicies.checksums
  },
  'Loaded governance policies'
);

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.get('/api/config/lenses', (_req, res) => {
  res.json(lensPack);
});

app.get('/api/config/status', (_req, res) => {
  res.json({
    providerDefault: env.LLM_PROVIDER_DEFAULT,
    lensPack: lensPack.pack_id,
    dbStatus: 'unknown'
  });
});

if (sentryDsn && sentryDsn !== '__REPLACE__') {
  Sentry.setupExpressErrorHandler(app);
}

app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

server.on('upgrade', (req, socket, head) => {
  if (!req.url?.startsWith('/ws/')) {
    socket.destroy();
    return;
  }
  wsHub.handleUpgrade(req, socket, head);
});

server.listen(env.PORT, () => {
  logger.info(`Council Engine listening on :${env.PORT}`);
});

registerWeeklyJobs(lensPack);
