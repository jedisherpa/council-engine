import { boolean, integer, pgTable, text, timestamp, uuid, varchar, uniqueIndex } from 'drizzle-orm/pg-core';

export const councils = pgTable('councils', {
  id: uuid('id').defaultRandom().primaryKey(),
  mode: varchar('mode', { length: 10 }).notNull(),
  question: text('question').notNull(),
  hostId: varchar('host_id', { length: 255 }).notNull(),
  hostToken: varchar('host_token', { length: 255 }).notNull(),
  status: varchar('status', { length: 20 }).notNull().default('setup'),
  groupSize: integer('group_size').notNull(),
  llmProvider: varchar('llm_provider', { length: 10 }).notNull().default('morpheus'),
  lensPackId: varchar('lens_pack_id', { length: 50 }).notNull(),
  positionRevealSeconds: integer('position_reveal_seconds').notNull().default(15),
  inviteCode: varchar('invite_code', { length: 20 }).notNull().unique(),
  seasonId: uuid('season_id'),
  weekNumber: integer('week_number'),
  createdAt: timestamp('created_at', { withTimezone: false }).notNull().defaultNow(),
  startedAt: timestamp('started_at', { withTimezone: false }),
  deliberationStartedAt: timestamp('deliberation_started_at', { withTimezone: false }),
  archivedAt: timestamp('archived_at', { withTimezone: false })
});

export const seasons = pgTable('seasons', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: varchar('name', { length: 255 }).notNull(),
  hostId: varchar('host_id', { length: 255 }).notNull(),
  hostToken: varchar('host_token', { length: 255 }).notNull(),
  llmProvider: varchar('llm_provider', { length: 10 }).notNull().default('morpheus'),
  durationWeeks: integer('duration_weeks').notNull(),
  currentWeek: integer('current_week').notNull().default(0),
  lensRotation: varchar('lens_rotation', { length: 10 }).notNull().default('fixed'),
  seasonMemory: boolean('season_memory').notNull().default(true),
  memorySummary: text('memory_summary').notNull().default(''),
  status: varchar('status', { length: 20 }).notNull().default('active'),
  cronTimeMonday: varchar('cron_time_monday', { length: 10 }).notNull().default('08:00'),
  createdAt: timestamp('created_at', { withTimezone: false }).notNull().defaultNow()
});

export const players = pgTable('players', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: varchar('name', { length: 255 }).notNull(),
  email: varchar('email', { length: 255 }),
  playerToken: varchar('player_token', { length: 255 }).notNull(),
  ghlContactId: varchar('ghl_contact_id', { length: 255 }),
  councilId: uuid('council_id'),
  seasonId: uuid('season_id'),
  seatNumber: integer('seat_number').notNull(),
  avatarId: varchar('avatar_id', { length: 50 }).notNull(),
  avatarName: varchar('avatar_name', { length: 100 }).notNull(),
  epistemology: varchar('epistemology', { length: 100 }).notNull(),
  originalAvatarId: varchar('original_avatar_id', { length: 50 }),
  swapped: boolean('swapped').notNull().default(false),
  hintText: text('hint_text'),
  joinedAt: timestamp('joined_at', { withTimezone: false }).notNull().defaultNow()
});

export const responses = pgTable('responses', {
  id: uuid('id').defaultRandom().primaryKey(),
  playerId: uuid('player_id').notNull(),
  councilId: uuid('council_id').notNull(),
  content: text('content').notNull(),
  wordCount: integer('word_count').notNull(),
  submittedAt: timestamp('submitted_at', { withTimezone: false }).notNull().defaultNow()
});

export const synthesis = pgTable('synthesis', {
  id: uuid('id').defaultRandom().primaryKey(),
  councilId: uuid('council_id').notNull(),
  artifactType: varchar('artifact_type', { length: 20 }).notNull(),
  content: text('content').notNull(),
  tokenCount: integer('token_count'),
  generatedAt: timestamp('generated_at', { withTimezone: false }).notNull().defaultNow()
});

export const seasonPlayers = pgTable('season_players', {
  id: uuid('id').defaultRandom().primaryKey(),
  seasonId: uuid('season_id').notNull(),
  name: varchar('name', { length: 255 }).notNull(),
  email: varchar('email', { length: 255 }).notNull(),
  ghlContactId: varchar('ghl_contact_id', { length: 255 }),
  createdAt: timestamp('created_at', { withTimezone: false }).notNull().defaultNow()
});

export const seasonQuestions = pgTable(
  'season_questions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    seasonId: uuid('season_id').notNull(),
    weekNumber: integer('week_number').notNull(),
    question: text('question').notNull(),
    createdAt: timestamp('created_at', { withTimezone: false }).notNull().defaultNow()
  },
  (table) => ({
    seasonWeekUnique: uniqueIndex('season_questions_unique').on(table.seasonId, table.weekNumber)
  })
);

export type Council = typeof councils.$inferSelect;
export type Season = typeof seasons.$inferSelect;
export type Player = typeof players.$inferSelect;
export type Response = typeof responses.$inferSelect;
export type Synthesis = typeof synthesis.$inferSelect;
export type SeasonPlayer = typeof seasonPlayers.$inferSelect;
export type SeasonQuestion = typeof seasonQuestions.$inferSelect;
