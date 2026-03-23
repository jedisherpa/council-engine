import { WebSocketServer, WebSocket } from 'ws';
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { parse } from 'node:url';

export type Channel = 'lobby' | 'deliberation' | 'admin';

export class WebSocketHub {
  private wss: WebSocketServer;
  private rooms: Map<string, Set<WebSocket>>;

  constructor() {
    this.wss = new WebSocketServer({ noServer: true });
    this.rooms = new Map();

    this.wss.on('connection', (socket: WebSocket, req: IncomingMessage) => {
      const roomKey = this.getRoomKey(req);
      if (!roomKey) {
        socket.close();
        return;
      }

      const room = this.rooms.get(roomKey) ?? new Set();
      room.add(socket);
      this.rooms.set(roomKey, room);

      socket.on('close', () => {
        room.delete(socket);
        if (room.size === 0) {
          this.rooms.delete(roomKey);
        }
      });

      socket.send(JSON.stringify({ type: 'connected', room: roomKey }));
    });
  }

  handleUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer) {
    this.wss.handleUpgrade(req, socket, head, (ws: WebSocket) => {
      this.wss.emit('connection', ws, req);
    });
  }

  broadcast(channel: Channel, id: string, payload: unknown) {
    const roomKey = `${channel}:${id}`;
    const room = this.rooms.get(roomKey);
    if (!room) return;
    const message = JSON.stringify(payload);
    room.forEach((client) => {
      if (client.readyState === client.OPEN) {
        client.send(message);
      }
    });
  }

  private getRoomKey(req: IncomingMessage): string | null {
    const url = parse(req.url ?? '', true);
    const path = url.pathname ?? '';
    const parts = path.split('/').filter(Boolean);
    if (parts.length !== 3 || parts[0] !== 'ws') return null;
    const channel = parts[1];
    const id = parts[2];
    if (!['lobby', 'deliberation', 'admin'].includes(channel)) return null;
    return `${channel}:${id}`;
  }
}
