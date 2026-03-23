import { Router } from 'express';
import { z } from 'zod';
import type { DidRegistry } from '../../sphere/didRegistry.js';
import { ConductorError, SphereConductor } from '../../sphere/conductor.js';
import { generateMissionReport, MissionServiceError } from '../../agents/missionService.js';

const dispatchMissionSchema = z.object({
  threadId: z.string().uuid().optional(),
  missionId: z.string().uuid().optional(),
  agentDid: z.string().min(1),
  objective: z.string().min(3),
  provider: z.enum(['morpheus', 'groq', 'auto']).default('auto'),
  idempotencyKey: z.string().min(1).optional(),
  traceId: z.string().uuid().optional(),
  prismHolderApproved: z.boolean().optional()
});

const haltAllSchema = z.object({
  actorDid: z.string().min(1),
  actorRole: z.string().min(1),
  reason: z.string().min(3),
  confirmerDid: z.string().min(1).optional(),
  emergencyCredential: z.string().min(1).optional(),
  prismHolderApproved: z.boolean().optional()
});

function parseBooleanHeader(value: string | undefined): boolean {
  return value?.toLowerCase() === 'true';
}

export function createC2Routes(options: {
  conductor: SphereConductor;
  didRegistry: DidRegistry;
}) {
  const router = Router();

  router.post('/api/v1/c2/missions', async (req, res) => {
    const parsed = dispatchMissionSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Invalid payload',
        details: parsed.error.flatten()
      });
    }

    const input = parsed.data;
    const prismHolderApproved =
      input.prismHolderApproved ?? parseBooleanHeader(req.header('x-prism-holder-approved'));

    options.didRegistry.register({ did: input.agentDid });

    const thread = options.conductor.createThread({
      threadId: input.threadId,
      missionId: input.missionId,
      createdBy: input.agentDid
    });

    try {
      const dispatchEntry = options.conductor.dispatchIntent({
        threadId: thread.threadId,
        missionId: thread.missionId,
        authorAgentId: input.agentDid,
        intent: 'DISPATCH_MISSION',
        payload: {
          objective: input.objective,
          provider: input.provider,
          submittedAt: new Date().toISOString()
        },
        idempotencyKey: input.idempotencyKey,
        traceId: input.traceId,
        prismHolderApproved
      });

      const report = await generateMissionReport({
        agentDid: input.agentDid,
        objective: input.objective,
        provider: input.provider
      });

      if (report.degraded) {
        options.conductor.markThreadDegradedNoLlm(
          thread.threadId,
          report.degradedReason ?? 'LLM unavailable'
        );
      }

      const reportEntry = options.conductor.dispatchIntent({
        threadId: thread.threadId,
        missionId: thread.missionId,
        authorAgentId: input.agentDid,
        intent: 'MISSION_REPORT',
        payload: {
          report,
          completedAt: new Date().toISOString()
        },
        causationId: [dispatchEntry.clientEnvelope.messageId],
        prismHolderApproved: true,
        idempotencyKey: input.idempotencyKey ? `${input.idempotencyKey}:report` : undefined,
        traceId: input.traceId
      });

      return res.status(201).json({
        threadId: thread.threadId,
        missionId: thread.missionId,
        state: options.conductor.getThread(thread.threadId)?.state,
        report,
        logEntries: [
          dispatchEntry.clientEnvelope.messageId,
          reportEntry.clientEnvelope.messageId
        ]
      });
    } catch (err) {
      if (err instanceof MissionServiceError) {
        options.conductor.markThreadDegradedNoLlm(thread.threadId, err.message);
        return res.status(503).json({
          error: err.code,
          message: err.message
        });
      }

      if (err instanceof ConductorError) {
        return res.status(err.status).json({ error: err.code, message: err.message });
      }

      return res.status(500).json({ error: 'INTERNAL_ERROR' });
    }
  });

  router.get('/api/v1/c2/threads/:threadId', (req, res) => {
    const thread = options.conductor.getThread(req.params.threadId);
    if (!thread) {
      return res.status(404).json({ error: 'Thread not found' });
    }

    return res.json({
      threadId: thread.threadId,
      missionId: thread.missionId,
      createdAt: thread.createdAt,
      createdBy: thread.createdBy,
      state: thread.state,
      entries: thread.entries
    });
  });

  router.get('/api/v1/c2/threads/:threadId/replay', (req, res) => {
    const fromSequence = Number.parseInt(String(req.query.from_sequence ?? '1'), 10);
    const thread = options.conductor.getThread(req.params.threadId);
    if (!thread) {
      return res.status(404).json({ error: 'Thread not found' });
    }

    return res.json({
      threadId: thread.threadId,
      fromSequence,
      entries: options.conductor.getThreadReplay(thread.threadId, Number.isNaN(fromSequence) ? 1 : fromSequence)
    });
  });

  router.get('/api/v1/c2/threads/:threadId/stream', (req, res) => {
    const thread = options.conductor.getThread(req.params.threadId);
    if (!thread) {
      return res.status(404).json({ error: 'Thread not found' });
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    const send = (event: string, payload: unknown) => {
      res.write(`event: ${event}\n`);
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    send('ready', {
      threadId: thread.threadId,
      missionId: thread.missionId,
      state: thread.state,
      replayFrom: thread.entries.length > 0 ? thread.entries[thread.entries.length - 1].ledgerEnvelope.sequence : 0
    });

    const onLogEntry = (payload: { threadId: string; entry: unknown }) => {
      if (payload.threadId !== thread.threadId) {
        return;
      }
      send('log_entry', payload.entry);
    };

    const heartbeat = setInterval(() => {
      send('heartbeat', { at: new Date().toISOString() });
    }, 15000);

    options.conductor.on('log_entry', onLogEntry);

    req.on('close', () => {
      clearInterval(heartbeat);
      options.conductor.off('log_entry', onLogEntry);
      res.end();
    });
  });

  router.post('/api/v1/threads/halt-all', (req, res) => {
    const parsed = haltAllSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Invalid payload',
        details: parsed.error.flatten()
      });
    }

    const input = parsed.data;
    const prismHolderApproved =
      input.prismHolderApproved ?? parseBooleanHeader(req.header('x-prism-holder-approved'));

    try {
      const result = options.conductor.haltAllThreads({
        actorDid: input.actorDid,
        actorRole: input.actorRole,
        reason: input.reason,
        confirmerDid: input.confirmerDid,
        emergencyCredential: input.emergencyCredential,
        prismHolderApproved
      });

      return res.status(202).json({
        haltedCount: result.haltedCount,
        threadIds: result.threadIds,
        timestamp: new Date().toISOString()
      });
    } catch (err) {
      if (err instanceof ConductorError) {
        return res.status(err.status).json({ error: err.code, message: err.message });
      }
      return res.status(500).json({ error: 'INTERNAL_ERROR' });
    }
  });

  return router;
}
