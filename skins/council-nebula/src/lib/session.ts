export type PlayerSession = {
  playerId: string;
  playerToken: string;
  seatNumber?: number;
  avatarName?: string;
  epistemology?: string;
  hint?: string;
};

export function savePlayerSession(gameId: string, session: PlayerSession) {
  localStorage.setItem(`playerSession:${gameId}`, JSON.stringify(session));
}

export function loadPlayerSession(gameId: string): PlayerSession | null {
  const raw = localStorage.getItem(`playerSession:${gameId}`);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as PlayerSession;
  } catch {
    return null;
  }
}

export function updatePlayerSession(gameId: string, patch: Partial<PlayerSession>) {
  const current = loadPlayerSession(gameId) || {};
  savePlayerSession(gameId, { ...current, ...patch } as PlayerSession);
}

export function saveHostToken(gameId: string, hostToken: string) {
  localStorage.setItem(`hostToken:${gameId}`, hostToken);
}

export function loadHostToken(gameId: string): string {
  return localStorage.getItem(`hostToken:${gameId}`) || '';
}
