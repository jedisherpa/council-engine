import { Router } from 'express';
import { z } from 'zod';
import { error } from '../lib/http.js';
import { isAdmin, isHost } from './adminAuth.js';
import type { LensPack } from '../config/lensPack.js';
import type { WebSocketHub } from '../ws/hub.js';
import {
  getCouncil,
  getPlayersByCouncil,
  getResponsesByCouncil,
  getSynthesisByCouncil,
  listCouncils
} from '../db/queries.js';
import { deliberationManager } from '../game/deliberation.js';

const controlSchema = z.object({
  action: z.enum(['force_start', 'force_advance'])
});

type CouncilSnapshot = {
  council: any;
  players: any[];
  responses: any[];
  synthesis: any[];
  engineState: { phase: string; act: number } | null;
};

export function createAdminRoutes(params: { lensPack: LensPack; wsHub?: WebSocketHub }) {
  const router = Router();
  const { lensPack, wsHub } = params;

  async function buildCouncilState(councilId: string): Promise<CouncilSnapshot> {
    const council = await getCouncil(councilId);
    if (!council) {
      throw new Error('Council not found');
    }
    const players = await getPlayersByCouncil(council.id);
    const responses = await getResponsesByCouncil(council.id);
    const synthesis = await getSynthesisByCouncil(council.id);
    const engineState = deliberationManager.getState(council.id);
    return { council, players, responses, synthesis, engineState };
  }

  async function sendCouncilState(req: any, res: any, councilId: string) {
    const council = await getCouncil(councilId);
    if (!council) return error(res, 404, 'Council not found');

    if (!isAdmin(req) && !isHost(req, council)) {
      return error(res, 401, 'Unauthorized');
    }

    const state = await buildCouncilState(councilId);
    res.json(state);
    wsHub?.broadcast('admin', councilId, { type: 'state_update', payload: state });
    return state;
  }

  async function handleControlAction(req: any, res: any, councilId: string) {
    const parsed = controlSchema.safeParse(req.body);
    if (!parsed.success) {
      return error(res, 400, 'Invalid payload', parsed.error.message);
    }

    const council = await getCouncil(councilId);
    if (!council) return error(res, 404, 'Council not found');

    if (!isAdmin(req) && !isHost(req, council)) {
      return error(res, 401, 'Unauthorized');
    }

    if (!wsHub) return error(res, 500, 'WebSocket hub unavailable');

    if (parsed.data.action === 'force_start') {
      const players = await getPlayersByCouncil(council.id);
      const responses = await getResponsesByCouncil(council.id);
      deliberationManager.start({
        council,
        players,
        responses,
        lensPack,
        wsHub,
        force: true
      });
      const state = await buildCouncilState(councilId);
      wsHub.broadcast('admin', councilId, { type: 'state_update', payload: state });
      return res.json({ status: 'deliberation', forced: true });
    }

    if (!deliberationManager.getState(council.id)) {
      return error(res, 409, 'Deliberation is not running');
    }

    deliberationManager.forceAdvance(council.id);
    wsHub.broadcast('deliberation', council.id, { type: 'force_advance' });
    const state = await buildCouncilState(councilId);
    wsHub.broadcast('admin', councilId, { type: 'state_update', payload: state });
    return res.json({ status: 'advanced' });
  }

  router.get('/api/admin/councils', async (req, res) => {
    if (!isAdmin(req)) return error(res, 401, 'Unauthorized');

    const councils = await listCouncils();
    const summaries = await Promise.all(
      councils.map(async (council) => {
        const players = await getPlayersByCouncil(council.id);
        const responses = await getResponsesByCouncil(council.id);
        return {
          id: council.id,
          question: council.question,
          status: council.status,
          mode: council.mode,
          inviteCode: council.inviteCode,
          createdAt: council.createdAt,
          playerCount: players.length,
          responseCount: responses.length
        };
      })
    );

    res.json({ councils: summaries });
  });

  router.get('/api/admin/councils/:id', async (req, res) => {
    return sendCouncilState(req, res, req.params.id);
  });

  router.post('/api/admin/councils/:id/control', async (req, res) => {
    return handleControlAction(req, res, req.params.id);
  });

  // Legacy aliases
  router.get('/api/council/:councilId/state', async (req, res) => {
    return sendCouncilState(req, res, req.params.councilId);
  });

  router.post('/api/council/:councilId/control', async (req, res) => {
    return handleControlAction(req, res, req.params.councilId);
  });

  return router;
}
