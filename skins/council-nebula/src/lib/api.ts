const API_BASE = import.meta.env.VITE_ENGINE_URL || 'https://api.antechamber.art';

export type ApiError = { error: string; detail?: string };

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const resp = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    },
    ...options
  });

  if (!resp.ok) {
    const data = (await resp.json().catch(() => ({}))) as ApiError;
    throw new Error(data.detail || data.error || `Request failed (${resp.status})`);
  }

  return (await resp.json()) as T;
}

export function getStatus() {
  return request<{ providerDefault: string; lensPack: string; dbStatus: string }>('/api/config/status');
}

export function createGame(payload: {
  question: string;
  groupSize: number;
  mode: 'instant' | 'weekly';
  provider?: 'morpheus' | 'groq' | 'auto';
  positionRevealSeconds?: number;
}) {
  return request<{
    id: string;
    inviteCode: string;
    inviteLinks: Array<{ seatNumber: number; url: string }>;
    hostToken: string;
    hostId: string;
    provider: string;
  }>('/api/games', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export function getGame(id: string) {
  return request<{ council: any; players: any[]; submitted: string[] }>(`/api/games/${id}`);
}

export function getInvite(code: string) {
  return request<{ councilId: string }>(`/api/games/invite/${code}`);
}

export function joinGame(id: string, payload: { name: string; email?: string }) {
  return request<{
    playerId: string;
    playerToken: string;
    seatNumber: number;
    avatar: any;
    hint: string;
  }>(`/api/games/${id}/join`, {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export function getAvailableLenses(id: string) {
  return request<{ lenses: Array<{ id: string; avatarName: string; epistemology: string; signatureColor: any }> }>(
    `/api/games/${id}/available-lenses`
  );
}

export function swapLens(params: { gameId: string; playerId: string; targetLensId: string; playerToken: string }) {
  return request<{ newAvatar: any; newHint: string }>(`/api/games/${params.gameId}/swap`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.playerToken}`
    },
    body: JSON.stringify({ playerId: params.playerId, targetLensId: params.targetLensId })
  });
}

export function respondToGame(params: { gameId: string; playerId: string; content: string; playerToken: string }) {
  return request<{ responseId: string; submittedAt: string }>(`/api/games/${params.gameId}/respond`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.playerToken}`
    },
    body: JSON.stringify({ playerId: params.playerId, content: params.content })
  });
}

export function getLobby(id: string) {
  return request<{ players: any[]; submitted: string[] }>(`/api/games/${id}/lobby`);
}

export function deliberateGame(params: { gameId: string; hostToken: string }) {
  return request<{ status: string }>(`/api/games/${params.gameId}/deliberate`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.hostToken}`
    }
  });
}

export function getArchive(id: string) {
  return request<{ council: any; players: any[]; responses: any[]; artifacts: any[] }>(
    `/api/games/${id}/archive`
  );
}

function withAuth(token?: string) {
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export function listCouncils(adminToken?: string) {
  return request<{
    councils: Array<{
      id: string;
      question: string;
      status: string;
      mode: string;
      inviteCode: string;
      createdAt: string;
      playerCount: number;
      responseCount: number;
    }>;
  }>('/api/admin/councils', {
    headers: withAuth(adminToken)
  });
}

export function getAdminCouncil(id: string, token?: string) {
  return request<{ council: any; players: any[]; responses: any[]; synthesis: any[]; engineState: any }>(
    `/api/admin/councils/${id}`,
    {
      headers: withAuth(token)
    }
  );
}

export function sendAdminControlAction(params: {
  councilId: string;
  action: 'force_start' | 'force_advance';
  token?: string;
}) {
  return request<{ status: string }>(`/api/admin/councils/${params.councilId}/control`, {
    method: 'POST',
    headers: withAuth(params.token),
    body: JSON.stringify({ action: params.action })
  });
}

export function createSeason(payload: {
  name: string;
  durationWeeks: number;
  lensRotation: 'fixed' | 'rotating' | 'hybrid';
  cronTime: string;
  provider?: 'morpheus' | 'groq' | 'auto';
}) {
  return request<{
    id: string;
    hostToken: string;
    hostId: string;
    inviteLink: string;
  }>('/api/seasons', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export function getSeason(id: string) {
  return request<{ season: any; roster: any[] }>(`/api/seasons/${id}`);
}

export function getSeasonQuestions(id: string) {
  return request<{ questions: Array<{ weekNumber: number; question: string }> }>(
    `/api/seasons/${id}/questions`
  );
}

export function saveSeasonQuestion(params: {
  seasonId: string;
  weekNumber: number;
  question: string;
  hostToken: string;
}) {
  return request<{ id: string }>(`/api/seasons/${params.seasonId}/questions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.hostToken}`
    },
    body: JSON.stringify({ weekNumber: params.weekNumber, question: params.question })
  });
}
