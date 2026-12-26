import type { DeviceRole, LanConfig } from '../types/lanSync';

const KEY = 'rp_lan_config';

export function loadLanConfig(): LanConfig | null {
  try { const raw = localStorage.getItem(KEY); return raw ? JSON.parse(raw) as LanConfig : null; } catch { return null; }
}

export function saveLanConfig(cfg: LanConfig) { localStorage.setItem(KEY, JSON.stringify(cfg)); }

export function clearLanConfig() { localStorage.removeItem(KEY); }

export function newDeviceId(): string {
  return 'dev-' + Math.random().toString(36).slice(2, 10) + '-' + Date.now().toString(36);
}

export const DEFAULT_PORT = 8099;

export function defaultConfig(role: DeviceRole): LanConfig {
  return {
    role,
    deviceId: newDeviceId(),
    deviceName: role === 'CAJA' ? 'Caja principal' : role === 'MESERO' ? 'Mesero' : 'Cocina',
    hostIp: '',
    port: DEFAULT_PORT,
  };
}