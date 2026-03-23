# Council Engine

Monorepo for the Council Engine (engine + skins + config).

## Structure

- `engine/` — Headless game server (REST + WebSocket + LLM orchestration)
- `skins/council-nebula/` — Default skin (React + Vite)
- `config/` — Lens packs and prompt templates
- `FACILITATOR_RUNBOOK.md` — Step-by-step guide for running a live council

## Setup (local)

1. Copy `/Users/paulcooper/Documents/Codex Master Folder/council-engine/engine/.env.example` to `/Users/paulcooper/Documents/Codex Master Folder/council-engine/engine/.env`
2. Fill in the missing values (DB, LLM keys, GHL config)
3. Install dependencies in `engine/` and `skins/council-nebula/`
4. Run `npm run dev` in each package

## API Notes

- `POST /api/games` body: `{ question, groupSize, mode?, provider?, positionRevealSeconds? }` where `mode` defaults to `instant`
- `POST /api/games/:id/join` body: `{ name, email? }`
- `POST /api/games/invite/:code/join` body: `{ name, email? }`
- `POST /api/games/:id/respond` body: `{ playerId, content }` and header `Authorization: Bearer <playerToken>`
- `POST /api/games/:id/start` advances the game to `assignment` and requires `Authorization: Bearer <hostToken>`
- `POST /api/games/:id/deliberate` or `POST /api/games/:id/start-deliberation` runs deliberation and requires `Authorization: Bearer <hostToken>`
- `GET /api/admin/councils` returns a list of councils (requires `Authorization: Bearer <ADMIN_TOKEN>` if set)
- `GET /api/admin/councils/:id` returns council, players, responses, synthesis, engine state
- `POST /api/admin/councils/:id/control` body: `{ action: 'force_start' | 'force_advance' }` and header `Authorization: Bearer <hostToken>` (or admin token if configured)
- Legacy aliases: `GET /api/council/:councilId/state`, `POST /api/council/:councilId/control`

## LensForge C2 (v1)

- `POST /api/v1/c2/missions` dispatches a mission and records Sphere Thread log entries.
- `GET /api/v1/c2/threads/:threadId` returns thread state and append-only log.
- `GET /api/v1/c2/threads/:threadId/replay?from_sequence=N` replays log entries from sequence `N`.
- `GET /api/v1/c2/threads/:threadId/stream` opens an SSE stream for live thread observability.
- `POST /api/v1/threads/halt-all` executes break-glass halt behavior across all active threads.
- `GET /health` returns `{ status: "ok" }` for operational checks.

Governance policies are loaded from `governance/` (or `GOVERNANCE_DIR`), including:
- `governance/contact_lens_schema.json`
- `governance/contact_lenses/*.json`
- `governance/high_risk_intent_registry.json`

## E2E Tests (Playwright)

1. Ensure Postgres is running (`docker compose up -d db`) and migrations are applied (`npm run db:migrate -w engine`)
2. Install Playwright (first time only): `npx playwright install`
3. Run tests: `npm run test:e2e`
