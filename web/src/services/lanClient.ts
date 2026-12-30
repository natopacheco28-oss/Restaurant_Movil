import type { LanConfig, LanEvent, OutboxEntry } from '../types/lanSync';

const OUTBOX_KEY = 'restaurant_pro_lan_outbox';

export interface LanClientOptions {
  // Finds the tablet again when its IP changed. Returns null when nothing is found.
  discover?: () => Promise<{ hostIp: string; port: number } | null>;
  onAddressChange?: (hostIp: string, port: number) => void;
  onDiscovering?: (searching: boolean) => void;
}

export class LanClient {
  private ws: WebSocket | null = null;
  private retryTimer: number | null = null;
  private retryDelay = 1500;
  private manuallyClosed = false;
  private discovering = false;
  private config: LanConfig;
  private onEvent: (event: LanEvent) => void;
  private onStatus: (status: 'CONNECTED' | 'RECONNECTING' | 'DISCONNECTED') => void;
  private opts: LanClientOptions;

  constructor(
    config: LanConfig,
    onEvent: (event: LanEvent) => void,
    onStatus: (status: 'CONNECTED' | 'RECONNECTING' | 'DISCONNECTED') => void,
    opts: LanClientOptions = {},
  ) {
    this.config = { ...config, hostIp: config.hostIp.trim() };
    this.onEvent = onEvent;
    this.onStatus = onStatus;
    this.opts = opts;
  }

  private get baseUrl() { return `http://${this.config.hostIp}:${this.config.port}`; }
  private get wsUrl() { return `ws://${this.config.hostIp}:${this.config.port}/ws?deviceId=${encodeURIComponent(this.config.deviceId)}&role=${this.config.role}&deviceName=${encodeURIComponent(this.config.deviceName || '')}`; }

  connect() {
    if (this.manuallyClosed) return;
    this.onStatus('RECONNECTING');
    let ws: WebSocket;
    try {
      ws = new WebSocket(this.wsUrl);
      this.ws = ws;
    } catch {
      this.onStatus('DISCONNECTED');
      this.scheduleReconnect();
      return;
    }
    ws.onopen = async () => {
      if (this.ws !== ws) return;
      this.retryDelay = 1500;
      this.onStatus('CONNECTED');
      await this.flushOutbox();
      await this.fetchSnapshot();
    };
    ws.onmessage = (msg) => { try { this.onEvent(JSON.parse(msg.data) as LanEvent); } catch (e) { console.error('Evento LAN inválido', e); } };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      if (this.manuallyClosed) return;
      this.onStatus('RECONNECTING');
      this.scheduleReconnect();
    };
    ws.onerror = () => { try { ws.close(); } catch { /* ignore */ } };
  }

  disconnect() {
    this.manuallyClosed = true;
    if (this.retryTimer) window.clearTimeout(this.retryTimer);
    this.retryTimer = null;
    try { this.ws?.close(); } catch { /* ignore */ }
    this.ws = null;
  }

  // Reconnect immediately when the app becomes visible again or the network changes.
  ensureConnected() {
    if (this.manuallyClosed) return;
    const state = this.ws?.readyState;
    if (state === WebSocket.OPEN || state === WebSocket.CONNECTING) return;
    if (this.retryTimer) window.clearTimeout(this.retryTimer);
    this.retryTimer = null;
    this.retryDelay = 1500;
    void this.reconnect();
  }

  private scheduleReconnect() {
    if (this.manuallyClosed) return;
    if (this.retryTimer) window.clearTimeout(this.retryTimer);
    this.retryTimer = window.setTimeout(() => {
      this.retryTimer = null;
      void this.reconnect();
    }, this.retryDelay);
    this.retryDelay = Math.min(Math.round(this.retryDelay * 1.5), 10000);
  }

  private async reconnect() {
    if (this.manuallyClosed) return;
    await this.tryDiscover();
    if (this.manuallyClosed) return;
    this.connect();
  }

  private async tryDiscover() {
    if (!this.opts.discover || this.discovering || this.manuallyClosed) return;
    this.discovering = true;
    this.opts.onDiscovering?.(true);
    try {
      const found = await this.opts.discover();
      if (found && (found.hostIp !== this.config.hostIp || found.port !== this.config.port)) {
        this.config = { ...this.config, hostIp: found.hostIp, port: found.port };
        this.opts.onAddressChange?.(found.hostIp, found.port);
        this.retryDelay = 1500;
      }
    } catch { /* keep retrying with the saved address */ }
    finally {
      this.discovering = false;
      this.opts.onDiscovering?.(false);
    }
  }

  async fetchSnapshot() {
    try {
      const res = await fetch(`${this.baseUrl}/snapshot`);
      if (res.ok) this.onEvent({ eventId: crypto.randomUUID(), type: 'SNAPSHOT', payload: await res.json() });
    } catch (e) { console.error('fetchSnapshot', e); }
  }

  async sendOrQueue(entry: Omit<OutboxEntry, 'createdAt'>) {
    try {
      const res = await fetch(`${this.baseUrl}${entry.endpoint}`, { method: entry.method, headers: { 'Content-Type': 'application/json', 'X-Event-Id': entry.eventId }, body: JSON.stringify(entry.body) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
    } catch { this.pushOutbox({ ...entry, createdAt: Date.now() }); }
  }

  private readOutbox(): OutboxEntry[] { try { return JSON.parse(localStorage.getItem(OUTBOX_KEY) || '[]'); } catch { return []; } }
  private pushOutbox(item: OutboxEntry) {
    const q = this.readOutbox();
    if (!q.some((x) => x.eventId === item.eventId)) { q.push(item); localStorage.setItem(OUTBOX_KEY, JSON.stringify(q)); }
  }
  async flushOutbox() {
    const q = this.readOutbox(); if (!q.length) return;
    const rem: OutboxEntry[] = [];
    for (const item of q) {
      try { const res = await fetch(`${this.baseUrl}${item.endpoint}`, { method: item.method, headers: { 'Content-Type': 'application/json', 'X-Event-Id': item.eventId }, body: JSON.stringify(item.body) }); if (!res.ok) rem.push(item); }
      catch { rem.push(item); }
    }
    localStorage.setItem(OUTBOX_KEY, JSON.stringify(rem));
  }
}
