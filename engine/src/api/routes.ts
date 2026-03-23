import { Router } from 'express';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { error } from '../lib/http.js';
import { bearerToken } from '../lib/auth.js';
import { randomCode, randomToken } from '../lib/crypto.js';
import { wordCount } from '../lib/words.js';
import { getEmailProvider } from '../email/index.js';
import type { Council } from '../db/schema.js';
import type { LensPack } from '../config/lensPack.js';
import type { WebSocketHub } from '../ws/hub.js';
import { pickLensForJoin, availableLenses } from '../game/lensAssignment.js';
import { generateHint } from '../llm/service.js';
import { deliberationManager } from '../game/deliberation.js';
import {
  createCouncil,
  createPlayer,
  createResponse,
  createSeason,
  createSeasonPlayer,
  getCouncil,
  getCouncilByInvite,
  getPlayersByCouncil,
  getResponsesByCouncil,
  getSeason,
  getSeasonPlayerByEmail,
  getSeasonPlayers,
  getSynthesisByCouncil,
  listSeasonQuestions,
  updateCouncilStatus,
  updatePlayer,
  upsertSeasonQuestion
} from '../db/queries.js';

const createGameSchema = z.object({
  question: z.string().min(3),
  groupSize: z.number().int().min(2).max(12).optional(),
  mode: z.enum(['instant', 'weekly']).default('instant'),
  provider: z.enum(['morpheus', 'groq', 'auto']).optional(),
  positionRevealSeconds: z.number().int().min(5).max(120).optional()
});

const joinGameSchema = z.object({
  name: z.string().min(1),
  email: z.string().email().optional()
});

const swapSchema = z.object({
  playerId: z.string().uuid(),
  targetLensId: z.string().min(1)
});

const respondSchema = z.object({
  playerId: z.string().uuid(),
  content: z.string().min(1)
});

const createSeasonSchema = z.object({
  name: z.string().min(1),
  durationWeeks: z.number().int().min(4).max(12),
  lensRotation: z.enum(['fixed', 'rotating', 'hybrid']).default('fixed'),
  cronTime: z.string().min(3).default('08:00'),
  provider: z.enum(['morpheus', 'groq', 'auto']).optional()
});

const seasonJoinSchema = z.object({
  name: z.string().min(1),
  email: z.string().email()
});

const seasonQuestionSchema = z.object({
  weekNumber: z.number().int().min(1).max(52),
  question: z.string().min(3)
});

function inviteBase(reqOrigin?: string | null): string {
  if (reqOrigin) return reqOrigin;
  const first = env.CORS_ORIGINS.split(',')[0]?.trim();
  return first || 'https://play.antechamber.art';
}

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function createRoutes(lensPack: LensPack, wsHub?: WebSocketHub) {
  const router = Router();
  const emailProvider = getEmailProvider();

  async function handleJoin(
    req: Request,
    res: Response,
    council: Council,
    payload: z.infer<typeof joinGameSchema>
  ) {
    if (!['setup', 'assignment'].includes(council.status)) {
      return error(res, 409, 'Game is not accepting new players');
    }

    const players = await getPlayersByCouncil(council.id);
    if (players.length >= council.groupSize) {
      return error(res, 409, 'Game is full');
    }

    const assignedIds = players.map((p) => p.avatarId);
    const lens = pickLensForJoin(lensPack, assignedIds, council.groupSize >= 4, council.groupSize);

    const seatNumber = Array.from({ length: council.groupSize }, (_, i) => i + 1).find(
      (seat) => !players.some((p) => p.seatNumber === seat)
    );

    if (!seatNumber) {
      return error(res, 409, 'No seats available');
    }

    const playerToken = randomToken(24);

    let ghlContactId: string | undefined;
    if (payload.email && emailProvider.ensureContact) {
      const contact = await emailProvider.ensureContact(payload.email, payload.name);
      ghlContactId = contact.contactId;
    }

    let hintText = '';
    try {
      const hintPromise = generateHint({
        lens,
        question: council.question,
        provider: (council.llmProvider ?? env.LLM_PROVIDER_DEFAULT) as 'morpheus' | 'groq' | 'auto'
      });
      hintText = await Promise.race([hintPromise, delay(2000).then(() => '')]);
    } catch {
      hintText = '';
    }

    const player = await createPlayer({
      name: payload.name,
      email: payload.email,
      playerToken,
      councilId: council.id,
      seatNumber,
      avatarId: lens.id,
      avatarName: lens.avatar_name,
      epistemology: lens.epistemology,
      hintText,
      originalAvatarId: lens.id,
      ghlContactId
    });

    if (council.status === 'setup') {
      await updateCouncilStatus(council.id, 'assignment');
    }

    wsHub?.broadcast('lobby', council.id, {
      type: 'player_joined',
      player: {
        seatNumber: player.seatNumber,
        avatarName: player.avatarName,
        name: player.name
      }
    });

    return res.json({
      councilId: council.id,
      playerId: player.id,
      playerToken,
      seatNumber,
      avatar: {
        id: lens.id,
        name: lens.avatar_name,
        epistemology: lens.epistemology,
        philosophy: lens.philosophy,
        signatureColor: lens.signature_color
      },
      hint: player.hintText ?? ''
    });
  }

  async function handleDeliberation(
    req: Request,
    res: Response,
    council: Council,
    options: { force?: boolean } = {}
  ) {
    const token = bearerToken(req);
    if (!token || token !== council.hostToken) {
      return error(res, 401, 'Unauthorized');
    }

    if (!options.force && council.status !== 'response') {
      return error(res, 409, 'Game is not ready for deliberation');
    }

    const players = await getPlayersByCouncil(council.id);
    const responses = await getResponsesByCouncil(council.id);

    if (!wsHub) {
      return error(res, 500, 'WebSocket hub unavailable');
    }

    deliberationManager.start({
      council,
      players,
      responses,
      lensPack,
      wsHub,
      force: options.force
    });

    return res.json({ status: 'deliberation', forced: options.force ?? false });
  }


  router.post('/api/games', async (req, res) => {
    const parsed = createGameSchema.safeParse(req.body);
    if (!parsed.success) {
      return error(res, 400, 'Invalid payload', parsed.error.message);
    }

    const { question, mode, provider } = parsed.data;
    const groupSize = parsed.data.groupSize ?? env.DEFAULT_GROUP_SIZE;
    const hostToken = randomToken(24);
    const hostId = randomToken(12);
    const inviteCode = randomCode(8);
    const llmProvider = provider ?? env.LLM_PROVIDER_DEFAULT;

    const council = await createCouncil({
      mode,
      question,
      groupSize,
      hostId,
      hostToken,
      llmProvider,
      lensPackId: lensPack.pack_id,
      positionRevealSeconds: parsed.data.positionRevealSeconds ?? env.POSITION_REVEAL_SECONDS,
      inviteCode
    });

    const base = inviteBase(req.headers.origin);
    const inviteLinks = Array.from({ length: groupSize }, (_, i) => ({
      seatNumber: i + 1,
      url: `${base}/join/${inviteCode}`
    }));

    res.json({
      id: council.id,
      inviteCode,
      inviteLinks,
      hostToken,
      hostId,
      provider: llmProvider
    });
  });

  router.get('/api/games/:id', async (req, res) => {
    const council = await getCouncil(req.params.id);
    if (!council) return error(res, 404, 'Game not found');

    const players = await getPlayersByCouncil(council.id);
    const responses = await getResponsesByCouncil(council.id);
    const submittedIds = new Set(responses.map((r) => r.playerId));

    const publicCouncil = {
      id: council.id,
      mode: council.mode,
      question: council.question,
      status: council.status,
      groupSize: council.groupSize,
      inviteCode: council.inviteCode,
      llmProvider: council.llmProvider,
      lensPackId: council.lensPackId,
      positionRevealSeconds: council.positionRevealSeconds,
      createdAt: council.createdAt
    };

    const publicPlayers = players.map((player) => ({
      id: player.id,
      name: player.name,
      seatNumber: player.seatNumber,
      avatarId: player.avatarId,
      avatarName: player.avatarName,
      epistemology: player.epistemology,
      swapped: player.swapped
    }));

    res.json({
      council: publicCouncil,
      players: publicPlayers,
      submitted: Array.from(submittedIds)
    });
  });

  router.get('/api/games/invite/:code', async (req, res) => {
    const council = await getCouncilByInvite(req.params.code);
    if (!council) return error(res, 404, 'Invite not found');
    res.json({ councilId: council.id });
  });

  router.post('/api/games/:id/start', async (req, res) => {
    const council = await getCouncil(req.params.id);
    if (!council) return error(res, 404, 'Game not found');
    const token = bearerToken(req);
    if (!token || token !== council.hostToken) {
      return error(res, 401, 'Unauthorized');
    }

    if (council.status !== 'setup') {
      return error(res, 409, 'Game cannot be started in current state');
    }

    const updated = await updateCouncilStatus(council.id, 'assignment');
    wsHub?.broadcast('lobby', council.id, {
      type: 'game_state_changed',
      status: updated?.status ?? 'assignment'
    });
    res.json({ status: updated?.status ?? 'assignment' });
  });

  router.post('/api/games/:id/join', async (req, res) => {
    const parsed = joinGameSchema.safeParse(req.body);
    if (!parsed.success) {
      return error(res, 400, 'Invalid payload', parsed.error.message);
    }

    const council = await getCouncil(req.params.id);
    if (!council) return error(res, 404, 'Game not found');

    return handleJoin(req, res, council, parsed.data);
  });

  router.post('/api/games/invite/:code/join', async (req, res) => {
    const parsed = joinGameSchema.safeParse(req.body);
    if (!parsed.success) {
      return error(res, 400, 'Invalid payload', parsed.error.message);
    }

    const council = await getCouncilByInvite(req.params.code);
    if (!council) return error(res, 404, 'Invite not found');

    return handleJoin(req, res, council, parsed.data);
  });

  router.get('/api/games/:id/available-lenses', async (req, res) => {
    const council = await getCouncil(req.params.id);
    if (!council) return error(res, 404, 'Game not found');

    const players = await getPlayersByCouncil(council.id);
    const assignedIds = players.map((p) => p.avatarId);
    const lenses = availableLenses(lensPack, assignedIds).map((lens) => ({
      id: lens.id,
      avatarName: lens.avatar_name,
      epistemology: lens.epistemology,
      signatureColor: lens.signature_color
    }));

    res.json({ lenses });
  });

  router.post('/api/games/:id/swap', async (req, res) => {
    const parsed = swapSchema.safeParse(req.body);
    if (!parsed.success) {
      return error(res, 400, 'Invalid payload', parsed.error.message);
    }

    const council = await getCouncil(req.params.id);
    if (!council) return error(res, 404, 'Game not found');

    const players = await getPlayersByCouncil(council.id);
    const player = players.find((p) => p.id === parsed.data.playerId);
    if (!player) return error(res, 404, 'Player not found');

    const token = bearerToken(req);
    if (!token || token !== player.playerToken) {
      return error(res, 401, 'Unauthorized');
    }

    const responses = await getResponsesByCouncil(council.id);
    if (responses.length > 0) {
      return error(res, 409, 'Swap window closed');
    }

    if (!env.SWAP_WINDOW_ENABLED) {
      return error(res, 409, 'Swap disabled');
    }

    if (player.swapped) {
      return error(res, 409, 'Swap already used');
    }

    const assignedIds = players.map((p) => p.avatarId);
    if (assignedIds.includes(parsed.data.targetLensId)) {
      return error(res, 409, 'Lens already assigned');
    }

    const targetLensWithId = availableLenses(lensPack, assignedIds).find(
      (l) => l.id === parsed.data.targetLensId
    );

    if (!targetLensWithId) {
      return error(res, 404, 'Lens not found');
    }

    let swapHint = '';
    try {
      swapHint = await generateHint({
        lens: targetLensWithId,
        question: council.question,
        provider: (council.llmProvider ?? env.LLM_PROVIDER_DEFAULT) as 'morpheus' | 'groq' | 'auto'
      });
    } catch {
      swapHint = '';
    }

    const updated = await updatePlayer(player.id, {
      avatarId: targetLensWithId.id,
      avatarName: targetLensWithId.avatar_name,
      epistemology: targetLensWithId.epistemology,
      swapped: true,
      hintText: swapHint
    });

    wsHub?.broadcast('lobby', council.id, {
      type: 'player_swapped',
      player: {
        seatNumber: player.seatNumber,
        oldAvatar: player.avatarName,
        newAvatar: targetLensWithId.avatar_name
      }
    });

    res.json({
      newAvatar: {
        id: updated?.avatarId,
        name: updated?.avatarName,
        epistemology: updated?.epistemology
      },
      newHint: updated?.hintText ?? ''
    });
  });

  router.get('/api/games/:id/lobby', async (req, res) => {
    const council = await getCouncil(req.params.id);
    if (!council) return error(res, 404, 'Game not found');

    const players = await getPlayersByCouncil(council.id);
    const responses = await getResponsesByCouncil(council.id);
    const submittedIds = new Set(responses.map((r) => r.playerId));

    const publicPlayers = players.map((player) => ({
      id: player.id,
      name: player.name,
      seatNumber: player.seatNumber,
      avatarName: player.avatarName,
      epistemology: player.epistemology
    }));

    res.json({
      players: publicPlayers,
      submitted: Array.from(submittedIds)
    });
  });

  router.post('/api/games/:id/respond', async (req, res) => {
    const parsed = respondSchema.safeParse(req.body);
    if (!parsed.success) {
      return error(res, 400, 'Invalid payload', parsed.error.message);
    }

    const council = await getCouncil(req.params.id);
    if (!council) return error(res, 404, 'Game not found');

    const players = await getPlayersByCouncil(council.id);
    const player = players.find((p) => p.id === parsed.data.playerId);
    if (!player) return error(res, 404, 'Player not found');

    const token = bearerToken(req);
    if (!token || token !== player.playerToken) {
      return error(res, 401, 'Unauthorized');
    }

    const wc = wordCount(parsed.data.content);
    const response = await createResponse({
      playerId: player.id,
      councilId: council.id,
      content: parsed.data.content,
      wordCount: wc
    });

    if (council.status === 'assignment') {
      await updateCouncilStatus(council.id, 'response');
      wsHub?.broadcast('lobby', council.id, { type: 'swap_window_closed' });
    }

    wsHub?.broadcast('lobby', council.id, {
      type: 'response_submitted',
      seatNumber: player.seatNumber
    });

    res.json({ responseId: response.id, submittedAt: response.submittedAt });
  });

  router.get('/api/games/:id/synthesis', async (req, res) => {
    const council = await getCouncil(req.params.id);
    if (!council) return error(res, 404, 'Game not found');

    const artifacts = await getSynthesisByCouncil(council.id);
    res.json({ artifacts });
  });

  router.get('/api/games/:id/archive', async (req, res) => {
    const council = await getCouncil(req.params.id);
    if (!council) return error(res, 404, 'Game not found');

    const players = await getPlayersByCouncil(council.id);
    const responses = await getResponsesByCouncil(council.id);
    const artifacts = await getSynthesisByCouncil(council.id);

    const publicPlayers = players.map((player) => ({
      id: player.id,
      name: player.name,
      seatNumber: player.seatNumber,
      avatarName: player.avatarName,
      epistemology: player.epistemology
    }));

    res.json({ council, players: publicPlayers, responses, artifacts });
  });

  router.post('/api/games/:id/deliberate', async (req, res) => {
    const council = await getCouncil(req.params.id);
    if (!council) return error(res, 404, 'Game not found');
    return handleDeliberation(req, res, council);
  });

  router.post('/api/games/:id/start-deliberation', async (req, res) => {
    const council = await getCouncil(req.params.id);
    if (!council) return error(res, 404, 'Game not found');
    return handleDeliberation(req, res, council);
  });


  router.post('/api/seasons', async (req, res) => {
    const parsed = createSeasonSchema.safeParse(req.body);
    if (!parsed.success) {
      return error(res, 400, 'Invalid payload', parsed.error.message);
    }

    const hostToken = randomToken(24);
    const hostId = randomToken(12);

    const season = await createSeason({
      name: parsed.data.name,
      hostId,
      hostToken,
      durationWeeks: parsed.data.durationWeeks,
      lensRotation: parsed.data.lensRotation,
      cronTimeMonday: parsed.data.cronTime,
      llmProvider: parsed.data.provider ?? env.LLM_PROVIDER_DEFAULT
    });

    const base = inviteBase(req.headers.origin);
    const inviteLink = `${base}/season/${season.id}`;
    res.json({ id: season.id, hostToken, hostId, inviteLink });
  });

  router.get('/api/seasons/:id', async (req, res) => {
    const season = await getSeason(req.params.id);
    if (!season) return error(res, 404, 'Season not found');

    const roster = await getSeasonPlayers(season.id);
    res.json({ season, roster });
  });

  router.post('/api/seasons/:id/players', async (req, res) => {
    const parsed = seasonJoinSchema.safeParse(req.body);
    if (!parsed.success) {
      return error(res, 400, 'Invalid payload', parsed.error.message);
    }

    const season = await getSeason(req.params.id);
    if (!season) return error(res, 404, 'Season not found');

    const existing = await getSeasonPlayerByEmail(season.id, parsed.data.email);
    if (existing) {
      return res.json({ id: existing.id });
    }

    let ghlContactId: string | undefined;
    if (emailProvider.ensureContact) {
      const contact = await emailProvider.ensureContact(parsed.data.email, parsed.data.name);
      ghlContactId = contact.contactId;
    }

    const rosterEntry = await createSeasonPlayer({
      seasonId: season.id,
      name: parsed.data.name,
      email: parsed.data.email,
      ghlContactId
    });

    res.json({ id: rosterEntry.id });
  });

  router.get('/api/seasons/:id/questions', async (req, res) => {
    const season = await getSeason(req.params.id);
    if (!season) return error(res, 404, 'Season not found');
    const questions = await listSeasonQuestions(season.id);
    res.json({ questions });
  });

  router.post('/api/seasons/:id/questions', async (req, res) => {
    const season = await getSeason(req.params.id);
    if (!season) return error(res, 404, 'Season not found');

    const token = bearerToken(req);
    if (!token || token !== season.hostToken) {
      return error(res, 401, 'Unauthorized');
    }

    const parsed = seasonQuestionSchema.safeParse(req.body);
    if (!parsed.success) {
      return error(res, 400, 'Invalid payload', parsed.error.message);
    }

    const row = await upsertSeasonQuestion({
      seasonId: season.id,
      weekNumber: parsed.data.weekNumber,
      question: parsed.data.question
    });

    res.json({ id: row.id });
  });

  return router;
}
