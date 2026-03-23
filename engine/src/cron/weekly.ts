import cron from 'node-cron';
import { env } from '../config/env.js';
import type { LensPack } from '../config/lensPack.js';
import { assignLenses, withLensIds } from '../game/lensAssignment.js';
import { randomCode, randomToken } from '../lib/crypto.js';
import {
  createCouncil,
  createPlayer,
  getActiveSeasons,
  getCouncilBySeasonWeek,
  getPlayersByCouncil,
  getSeasonPlayers,
  getSeasonQuestion,
  updateSeasonPlayer,
  updateSeasonWeek,
  getResponsesByCouncil
} from '../db/queries.js';
import { generateHint } from '../llm/service.js';
import { getEmailProvider } from '../email/index.js';
import { renderAssignmentEmail, renderReminderEmail } from '../email/templates.js';

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function basePlayUrl() {
  const base = env.CORS_ORIGINS.split(',')[0]?.trim();
  return base || 'https://play.antechamber.art';
}

function submitUrl(councilId: string, playerId: string, token: string) {
  const base = basePlayUrl();
  return `${base}/game/${councilId}/respond?playerId=${playerId}&token=${token}`;
}

export function registerWeeklyJobs(lensPack: LensPack) {
  if (env.EMAIL_PROVIDER === 'none') {
    return;
  }

  cron.schedule('0 8 * * 1', async () => {
    await runMondayAssignments(lensPack);
  });

  cron.schedule('0 0 * * 3', async () => {
    await runWednesdayReminders(lensPack);
  });
}

async function runMondayAssignments(lensPack: LensPack) {
  const emailProvider = getEmailProvider();
  const seasons = await getActiveSeasons();

  for (const season of seasons) {
    const nextWeek = season.currentWeek + 1;
    if (nextWeek > season.durationWeeks) continue;

    const existingCouncil = await getCouncilBySeasonWeek(season.id, nextWeek);
    if (existingCouncil) continue;

    const questionRow = await getSeasonQuestion(season.id, nextWeek);
    if (!questionRow) {
      console.warn(`Season ${season.id} missing question for week ${nextWeek}`);
      continue;
    }

    const roster = await getSeasonPlayers(season.id);
    if (roster.length < 2) continue;

    const groupSize = Math.min(12, roster.length);
    const council = await createCouncil({
      mode: 'weekly',
      question: questionRow.question,
      groupSize,
      hostId: season.hostId,
      hostToken: season.hostToken,
      llmProvider: season.llmProvider,
      lensPackId: lensPack.pack_id,
      positionRevealSeconds: env.POSITION_REVEAL_SECONDS,
      inviteCode: randomCode(8),
      seasonId: season.id,
      weekNumber: nextWeek,
      status: 'assignment'
    });

    await updateSeasonWeek(season.id, nextWeek);

    const lensAssignments = assignLenses(lensPack, groupSize, true);
    const lensById = new Map(withLensIds(lensPack).map((lens) => [lens.id, lens]));

    let fixedAssignments: Map<string, string> | null = null;
    if (season.lensRotation === 'fixed' && season.currentWeek > 0) {
      const previous = await getCouncilBySeasonWeek(season.id, season.currentWeek);
      if (previous) {
        const prevPlayers = await getPlayersByCouncil(previous.id);
        fixedAssignments = new Map(
          prevPlayers
            .filter((p) => p.email)
            .map((p) => [p.email as string, p.avatarId])
        );
      }
    }

    const usedLensIds = new Set<string>();

    for (let i = 0; i < groupSize; i += 1) {
      const seasonPlayer = roster[i];
      let lens = lensAssignments[i];

      if (fixedAssignments) {
        const fixedId = fixedAssignments.get(seasonPlayer.email);
        if (fixedId && !usedLensIds.has(fixedId)) {
          const fixedLens = lensById.get(fixedId);
          if (fixedLens) {
            lens = fixedLens;
          }
        }
      }

      usedLensIds.add(lens.id);

      let ghlContactId = seasonPlayer.ghlContactId ?? undefined;
      if (!ghlContactId && emailProvider.ensureContact) {
        const contact = await emailProvider.ensureContact(seasonPlayer.email, seasonPlayer.name);
        ghlContactId = contact.contactId;
        await updateSeasonPlayer(seasonPlayer.id, { ghlContactId });
      }

      let hint = '';
      try {
        hint = await generateHint({
          lens,
          question: questionRow.question,
          provider: season.llmProvider as 'morpheus' | 'groq' | 'auto'
        });
      } catch {
        hint = '';
      }

      const playerToken = randomToken(24);
      const player = await createPlayer({
        name: seasonPlayer.name,
        email: seasonPlayer.email,
        playerToken,
        councilId: council.id,
        seatNumber: i + 1,
        avatarId: lens.id,
        avatarName: lens.avatar_name,
        epistemology: lens.epistemology,
        hintText: hint,
        originalAvatarId: lens.id,
        ghlContactId
      });

      const submitLink = submitUrl(council.id, player.id, playerToken);
      const email = renderAssignmentEmail({
        playerName: seasonPlayer.name,
        avatarName: lens.avatar_name,
        epistemology: lens.epistemology,
        hint,
        submitUrl: submitLink
      });

      await emailProvider.send({
        toEmail: seasonPlayer.email,
        toName: seasonPlayer.name,
        subject: email.subject,
        html: email.html
      });

      await delay(env.LLM_RETRY_DELAY_MS);
    }
  }
}

async function runWednesdayReminders(_lensPack: LensPack) {
  const emailProvider = getEmailProvider();
  const seasons = await getActiveSeasons();

  for (const season of seasons) {
    if (season.currentWeek === 0) continue;

    const council = await getCouncilBySeasonWeek(season.id, season.currentWeek);
    if (!council || council.status !== 'response') continue;

    const players = await getPlayersByCouncil(council.id);
    const responses = await getResponsesByCouncil(council.id);
    const submitted = new Set(responses.map((r) => r.playerId));

    for (const player of players) {
      if (submitted.has(player.id)) continue;
      if (!player.email) continue;

      let ghlContactId = player.ghlContactId ?? undefined;
      if (!ghlContactId && emailProvider.ensureContact) {
        const contact = await emailProvider.ensureContact(player.email, player.name);
        ghlContactId = contact.contactId;
      }

      const link = submitUrl(council.id, player.id, player.playerToken);
      const email = renderReminderEmail({
        playerName: player.name,
        submitUrl: link
      });

      await emailProvider.send({
        toEmail: player.email,
        toName: player.name,
        subject: email.subject,
        html: email.html
      });
    }
  }
}
