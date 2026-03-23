# Facilitator Runbook

This guide explains how a facilitator can run a live Council session using the engine + skin.

## Pre-flight Checklist

1. Engine is running (`npm run dev -w engine`) and reachable.
2. Skin is running (`npm run dev -w skins/council-nebula`).
3. Postgres is up and migrations are applied (`npm run db:migrate -w engine`).
4. You have the host token for the council you created.

## Create a Council

1. Open the skin at `http://localhost:5173` (or your deployed URL).
2. Click **Create Game**.
3. Enter the question, group size, and provider.
4. Click **Create Game**.
5. Copy the **Host Token** and save it securely.
6. Share the invite links with players.

## Player Flow (for reference)

1. Players open their invite link.
2. They enter their name and join the council.
3. They review their lens and submit a response.

## Facilitator Controls

Open **Admin** from the navbar or go directly to `/admin`.

### List View

- The list shows recent councils, their status, and player/response counts.
- Click a council row to open the detail view.

### Detail View

1. Paste the **Host Token** (or an admin token if configured).
2. Click **Refresh State** to see the live council state.
3. Use the control buttons:
   - **Force Start Deliberation**: starts deliberation even if not all responses are in.
   - **Force Advance Act**: skips to the next act in the deliberation.

## Troubleshooting

- **Unauthorized errors**: Check that the host token is correct. If `ADMIN_TOKEN` is set, you can use it for admin routes.
- **Deliberation won’t start**: Ensure there is at least one response submitted.
- **No WebSocket updates**: Confirm the engine process is running and that `/ws/*` connections are reachable.

