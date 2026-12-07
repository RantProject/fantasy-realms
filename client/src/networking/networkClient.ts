import { io, type Socket } from 'socket.io-client';
import type {
  ClientToServerEvents,
  PlayerAppearance,
  ServerToClientEvents,
} from '@fantasy-realms/shared';

export function resolveServerUrl(): string {
  const envUrl = (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_SERVER_URL;
  if (envUrl) return envUrl;
  const host = window.location.hostname || 'localhost';
  const proto = window.location.protocol === 'https:' ? 'https:' : 'http:';
  return `${proto}//${host}:3001`;
}

export class NetworkClient {
  public readonly baseUrl: string;
  public socket: Socket<ServerToClientEvents, ClientToServerEvents> | null = null;
  private token: string | null = localStorage.getItem('fro_token');
  private pingInterval: number | null = null;
  public currentPingMs = 0;

  constructor() {
    this.baseUrl = resolveServerUrl();
  }

  getToken(): string | null {
    return this.token;
  }

  setToken(token: string | null): void {
    this.token = token;
    if (token) {
      localStorage.setItem('fro_token', token);
    } else {
      localStorage.removeItem('fro_token');
    }
  }

  async enterWorld(username: string, appearance: PlayerAppearance) {
    const res = await fetch(`${this.baseUrl}/api/auth/enter`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, appearance }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to enter world');
    this.setToken(data.token);
    return data;
  }

  connectSocket(onPingUpdate: (ms: number) => void, onStatusChange: (online: boolean) => void) {
    if (!this.token) throw new Error('Missing auth token.');
    if (this.socket) {
      this.socket.disconnect();
    }

    const socket: Socket<ServerToClientEvents, ClientToServerEvents> = io(this.baseUrl, {
      auth: { token: this.token },
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
    });

    socket.on('connect', () => {
      onStatusChange(true);
      socket.emit('ping:measure', { clientSentAt: Date.now() });
    });

    socket.on('disconnect', () => {
      onStatusChange(false);
    });

    socket.on('pong:measure', ({ clientSentAt }) => {
      this.currentPingMs = Math.max(1, Date.now() - clientSentAt);
      onPingUpdate(this.currentPingMs);
    });

    if (this.pingInterval) clearInterval(this.pingInterval);
    this.pingInterval = window.setInterval(() => {
      if (socket.connected) {
        socket.emit('ping:measure', { clientSentAt: Date.now() });
      }
    }, 3000);

    this.socket = socket;
    return socket;
  }
}
