import { registerPlugin, Capacitor } from '@capacitor/core';
import type { LanOrder, KdsStatus, Sale } from '../types/lanSync';

export type LanServerEventName =
  | 'orderReceived'
  | 'kdsStatusUpdated'
  | 'snapshotReceived'
  | 'tableAccountClosed'
  | 'saleCreated';

export interface LanServerPlugin {
  startServer(options: { port: number; pairingToken?: string }): Promise<{ ok: boolean; ip: string; port: number }>;
  stopServer(): Promise<{ ok: boolean }>;
  getLocalIp(): Promise<{ ip: string }>;
  discoverServer(options?: { timeoutMs?: number }): Promise<{ ok: boolean; ip?: string; port?: number }>;
  requestCameraPermission(): Promise<{ granted: boolean }>;
  broadcastEvent(options: { type: string; payload: unknown }): Promise<void>;
  addListener(eventName: 'orderReceived', listenerFunc: (data: LanOrder) => void): Promise<{ remove: () => Promise<void> }>;
  addListener(eventName: 'kdsStatusUpdated', listenerFunc: (data: { orderId: string; status: KdsStatus; updatedAt: number }) => void): Promise<{ remove: () => Promise<void> }>;
  addListener(eventName: 'snapshotReceived', listenerFunc: (data: unknown) => void): Promise<{ remove: () => Promise<void> }>;
  addListener(eventName: 'tableAccountClosed', listenerFunc: (data: { tableId: string; orderIds: string[]; closedAt: number; removedOrderIds?: string[]; mergedOrder?: LanOrder }) => void): Promise<{ remove: () => Promise<void> }>;
  addListener(eventName: 'saleCreated', listenerFunc: (data: { sale: Sale; orderIds: string[] }) => void): Promise<{ remove: () => Promise<void> }>;
}

const nativeLanServer = registerPlugin<LanServerPlugin>('LanServer');

// Web preview (CAJA): talks to the local Node server started with `npm run lan-server`.
class WebLanServer implements LanServerPlugin {
  private ws: WebSocket | null = null;
  private listeners: Record<string, Set<(data: any) => void>> = {};
  private reconnectTimer: number | null = null;
  private wantConnected = false;
  private cachedIp = '';

  private emit(name: string, data: unknown) {
    const set = this.listeners[name];
    if (!set) return;
    set.forEach((fn) => { try { fn(data); } catch { /* ignore */ } });
  }

  private connect() {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) return;
    try {
      const ws = new WebSocket('ws://127.0.0.1:8099/ws?deviceId=web-caja&role=CAJA');
      this.ws = ws;
      ws.onmessage = (msg) => {
        try {
          const ev = JSON.parse(String(msg.data));
          if (ev.type === 'SNAPSHOT') this.emit('snapshotReceived', ev.payload);
          else if (ev.type === 'ORDER_CREATED') this.emit('orderReceived', ev.payload);
          else if (ev.type === 'KDS_STATUS_CHANGED') this.emit('kdsStatusUpdated', ev.payload);
          else if (ev.type === 'TABLE_ACCOUNT_CLOSED') this.emit('tableAccountClosed', ev.payload);
          else if (ev.type === 'SALE_CREATED') this.emit('saleCreated', ev.payload);
        } catch { /* ignore */ }
      };
      ws.onclose = () => {
        if (this.ws === ws) this.ws = null;
        if (this.wantConnected && this.reconnectTimer === null) {
          this.reconnectTimer = window.setTimeout(() => { this.reconnectTimer = null; this.connect(); }, 1500);
        }
      };
      ws.onerror = () => { try { ws.close(); } catch { /* ignore */ } };
    } catch { /* ignore */ }
  }

  async startServer(options: { port: number; pairingToken?: string }) {
    try {
      const res = await fetch('http://127.0.0.1:8099/health');
      if (!res.ok) throw new Error('health');
      const data = await res.json();
      this.cachedIp = data.ip || '127.0.0.1';
      this.wantConnected = true;
      this.connect();
      return { ok: true, ip: this.cachedIp, port: options.port || 8099 };
    } catch {
      return { ok: false, ip: '', port: options.port || 8099 };
    }
  }

  async stopServer() {
    this.wantConnected = false;
    if (this.reconnectTimer !== null) { window.clearTimeout(this.reconnectTimer); this.reconnectTimer = null; }
    try { this.ws?.close(); } catch { /* ignore */ }
    this.ws = null;
    return { ok: true };
  }

  async getLocalIp() {
    try {
      const res = await fetch('http://127.0.0.1:8099/health');
      if (res.ok) {
        const data = await res.json();
        this.cachedIp = data.ip || this.cachedIp;
      }
    } catch { /* ignore */ }
    return { ip: this.cachedIp };
  }

  async discoverServer() { return { ok: false }; }

  async requestCameraPermission() { return { granted: true }; }

  async broadcastEvent() { /* the Node server broadcasts internally */ }

  addListener(eventName: LanServerEventName, listenerFunc: (data: any) => void) {
    const set = (this.listeners[eventName] ||= new Set());
    set.add(listenerFunc);
    return Promise.resolve({
      remove: async () => { set.delete(listenerFunc); },
    });
  }
}

function isNativePlatformCheck(): boolean {
  try { return Capacitor.isNativePlatform(); } catch { return false; }
}

export const LanServer: LanServerPlugin = isNativePlatformCheck() ? nativeLanServer : (new WebLanServer() as unknown as LanServerPlugin);
