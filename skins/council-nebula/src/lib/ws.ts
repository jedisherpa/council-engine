export function connectWs(path: string, onMessage: (data: any) => void) {
  const base = (import.meta.env.VITE_ENGINE_WS_URL || 'wss://api.antechamber.art').replace(/\/$/, '');
  const ws = new WebSocket(`${base}${path}`);
  ws.onmessage = (event) => {
    try {
      onMessage(JSON.parse(event.data));
    } catch {
      // ignore
    }
  };
  return ws;
}
