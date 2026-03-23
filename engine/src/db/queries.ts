import { and, desc, eq, lt } from 'drizzle-orm';
import { db } from './client.js';
import { councils, players, responses, seasons, seasonPlayers, seasonQuestions, synthesis } from './schema.js';

export type CreateCouncilInput = {
  mode: 'instant' | 'weekly';
  question: string;
  groupSize: number;
  hostId: string;
  hostToken: string;
  llmProvider: string;
  lensPackId: string;
  positionRevealSeconds: number;
  inviteCode: string;
  seasonId?: string;
  weekNumber?: number;
  status?: string;
};

export async function createCouncil(input: CreateCouncilInput) {
  const [row] = await db
    .insert(councils)
    .values({
      mode: input.mode,
      question: input.question,
      groupSize: input.groupSize,
      hostId: input.hostId,
      hostToken: input.hostToken,
      llmProvider: input.llmProvider,
      lensPackId: input.lensPackId,
      positionRevealSeconds: input.positionRevealSeconds,
      inviteCode: input.inviteCode,
      seasonId: input.seasonId,
      weekNumber: input.weekNumber,
      status: input.status ?? 'setup'
    })
    .returning();

  return row;
}

export async function getCouncil(id: string) {
  const [row] = await db.select().from(councils).where(eq(councils.id, id));
  return row ?? null;
}

export async function listCouncils(limit = 50) {
  return db.select().from(councils).orderBy(desc(councils.createdAt)).limit(limit);
}

export async function getCouncilByInvite(inviteCode: string) {
  const [row] = await db.select().from(councils).where(eq(councils.inviteCode, inviteCode));
  return row ?? null;
}

export async function getCouncilBySeasonWeek(seasonId: string, weekNumber: number) {
  const [row] = await db
    .select()
    .from(councils)
    .where(and(eq(councils.seasonId, seasonId), eq(councils.weekNumber, weekNumber)));
  return row ?? null;
}

export async function updateCouncilStatus(id: string, status: string) {
  const [row] = await db
    .update(councils)
    .set({ status })
    .where(eq(councils.id, id))
    .returning();
  return row ?? null;
}

export async function createPlayer(input: {
  name: string;
  email?: string;
  playerToken: string;
  councilId: string;
  seatNumber: number;
  avatarId: string;
  avatarName: string;
  epistemology: string;
  hintText?: string;
  originalAvatarId?: string;
  ghlContactId?: string;
}) {
  const [row] = await db
    .insert(players)
    .values({
      name: input.name,
      email: input.email,
      playerToken: input.playerToken,
      councilId: input.councilId,
      seatNumber: input.seatNumber,
      avatarId: input.avatarId,
      avatarName: input.avatarName,
      epistemology: input.epistemology,
      hintText: input.hintText,
      originalAvatarId: input.originalAvatarId ?? input.avatarId,
      ghlContactId: input.ghlContactId
    })
    .returning();
  return row;
}

export async function updatePlayer(id: string, data: Partial<typeof players.$inferInsert>) {
  const [row] = await db.update(players).set(data).where(eq(players.id, id)).returning();
  return row ?? null;
}

export async function getPlayer(id: string) {
  const [row] = await db.select().from(players).where(eq(players.id, id));
  return row ?? null;
}

export async function getPlayersByCouncil(councilId: string) {
  return db.select().from(players).where(eq(players.councilId, councilId));
}

export async function createResponse(input: {
  playerId: string;
  councilId: string;
  content: string;
  wordCount: number;
}) {
  const [row] = await db.insert(responses).values(input).returning();
  return row;
}

export async function getResponsesByCouncil(councilId: string) {
  return db
    .select()
    .from(responses)
    .where(eq(responses.councilId, councilId))
    .orderBy(desc(responses.submittedAt));
}

export async function createSynthesisArtifact(input: {
  councilId: string;
  artifactType: string;
  content: string;
  tokenCount?: number;
}) {
  const [row] = await db.insert(synthesis).values(input).returning();
  return row;
}

export async function getSynthesisByCouncil(councilId: string) {
  return db.select().from(synthesis).where(eq(synthesis.councilId, councilId));
}

export async function createSeason(input: {
  name: string;
  hostId: string;
  hostToken: string;
  durationWeeks: number;
  lensRotation: string;
  cronTimeMonday: string;
  llmProvider: string;
}) {
  const [row] = await db
    .insert(seasons)
    .values({
      name: input.name,
      hostId: input.hostId,
      hostToken: input.hostToken,
      durationWeeks: input.durationWeeks,
      lensRotation: input.lensRotation,
      cronTimeMonday: input.cronTimeMonday,
      llmProvider: input.llmProvider
    })
    .returning();
  return row;
}

export async function getSeason(id: string) {
  const [row] = await db.select().from(seasons).where(eq(seasons.id, id));
  return row ?? null;
}

export async function getActiveSeasons() {
  return db
    .select()
    .from(seasons)
    .where(and(eq(seasons.status, 'active'), lt(seasons.currentWeek, seasons.durationWeeks)));
}

export async function updateSeasonWeek(seasonId: string, currentWeek: number) {
  const [row] = await db
    .update(seasons)
    .set({ currentWeek })
    .where(eq(seasons.id, seasonId))
    .returning();
  return row ?? null;
}

export async function createSeasonPlayer(input: {
  seasonId: string;
  name: string;
  email: string;
  ghlContactId?: string;
}) {
  const [row] = await db
    .insert(seasonPlayers)
    .values({
      seasonId: input.seasonId,
      name: input.name,
      email: input.email,
      ghlContactId: input.ghlContactId
    })
    .returning();
  return row;
}

export async function getSeasonPlayers(seasonId: string) {
  return db.select().from(seasonPlayers).where(eq(seasonPlayers.seasonId, seasonId));
}

export async function getSeasonPlayerByEmail(seasonId: string, email: string) {
  const [row] = await db
    .select()
    .from(seasonPlayers)
    .where(and(eq(seasonPlayers.seasonId, seasonId), eq(seasonPlayers.email, email)));
  return row ?? null;
}

export async function updateSeasonPlayer(id: string, data: Partial<typeof seasonPlayers.$inferInsert>) {
  const [row] = await db.update(seasonPlayers).set(data).where(eq(seasonPlayers.id, id)).returning();
  return row ?? null;
}

export async function upsertSeasonQuestion(input: {
  seasonId: string;
  weekNumber: number;
  question: string;
}) {
  const existing = await getSeasonQuestion(input.seasonId, input.weekNumber);
  if (existing) {
    const [row] = await db
      .update(seasonQuestions)
      .set({ question: input.question })
      .where(eq(seasonQuestions.id, existing.id))
      .returning();
    return row;
  }

  const [row] = await db
    .insert(seasonQuestions)
    .values({
      seasonId: input.seasonId,
      weekNumber: input.weekNumber,
      question: input.question
    })
    .returning();
  return row;
}

export async function getSeasonQuestion(seasonId: string, weekNumber: number) {
  const [row] = await db
    .select()
    .from(seasonQuestions)
    .where(and(eq(seasonQuestions.seasonId, seasonId), eq(seasonQuestions.weekNumber, weekNumber)));
  return row ?? null;
}

export async function listSeasonQuestions(seasonId: string) {
  return db.select().from(seasonQuestions).where(eq(seasonQuestions.seasonId, seasonId));
}
