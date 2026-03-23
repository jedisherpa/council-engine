# Council Engine — Testing Guide

This guide is for business partners to run and test the system locally.

## Prerequisites

- macOS or Linux
- Node.js 20 (recommended via nvm)
- npm
- Docker + Docker Compose

## Setup

1. Unzip the repo and `cd` into it:
   ```bash
   cd council-engine
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Start Postgres:
   ```bash
   docker compose up -d db
   ```

4. Create a local env file:
   ```bash
   cp engine/.env.example engine/.env
   ```

5. Fill in any required values in `engine/.env`.
   - For local testing without real providers, set:
     - `EMAIL_PROVIDER=none`
     - Use placeholder keys for LLMs (responses/hints may be blank)

6. Apply migrations:
   ```bash
   npm run db:migrate -w engine
   ```

## Run the App

1. Start the engine (API):
   ```bash
   npm run dev -w engine
   ```

2. Start the skin (frontend):
   ```bash
   npm run dev -w skins/council-nebula
   ```

3. Open the UI:
   - http://localhost:5173

## Manual Test Flow

1. Create a game:
   - Click **Create Game**
   - Enter a question and group size
   - Copy the host token + invite links

2. Join as a player:
   - Open an invite link
   - Enter a name and join

3. Submit a response:
   - Click **Write Response**
   - Submit text

4. Use Admin controls:
   - Open **Admin** from the navbar
   - Click the council row
   - Paste host token
   - Use **Force Start Deliberation** / **Force Advance Act**

## Unit Tests

```bash
npm test -w engine
```

## E2E Tests (Playwright)

First-time setup:
```bash
npx playwright install
```

Run E2E:
```bash
npm run test:e2e
```

## Notes

- Default API port is `3101` (see `engine/.env`).
- If LLM keys are invalid, hints may be blank and some synthesis steps may error; the admin UI will show error state and allow dismiss via **Force Advance**.
- Admin access can be locked with `ADMIN_TOKEN` in `engine/.env`.

