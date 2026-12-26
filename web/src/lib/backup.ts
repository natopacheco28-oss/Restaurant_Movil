import { getUsers } from "./auth";
import { registerPlugin, Capacitor } from "@capacitor/core";

export { toBase64, fromBase64 } from "./auth";

interface FileSaverPlugin {
  saveText(options: { filename: string; data: string; mime?: string }): Promise<{ ok: boolean; canceled?: boolean; path?: string; error?: string }>;
}

const NativeFileSaver = registerPlugin<FileSaverPlugin>("FileSaver");

export interface BackupData {
  app: string;
  version: number;
  createdAt: string;
  users: ReturnType<typeof getUsers>;
  settings: Record<string, string>;
}

/** Builds a backup of EVERY rp_* key: users & passwords, products, tables, pasta, printer, logo, tip, inventory, customers, etc. */
export function buildBackup(): BackupData {
  const settings: Record<string, string> = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith("rp_")) settings[k] = localStorage.getItem(k) || "";
  }
  return { app: "Restaurant Movil", version: 2, createdAt: new Date().toISOString(), users: getUsers(), settings };
}

export function backupFileName(ext = "json"): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `restaurant-movil-respaldo-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.${ext}`;
}

function isNative(): boolean {
  try { return Capacitor.isNativePlatform(); } catch { return false; }
}

/** Exports everything. On Android it opens the system file picker so the user chooses where to save. Returns a status message. */
export async function exportBackup(): Promise<{ ok: boolean; canceled?: boolean; message: string }> {
  const data = buildBackup();
  const json = JSON.stringify(data, null, 2);
  const filename = backupFileName("json");
  if (isNative()) {
    try {
      const res = await NativeFileSaver.saveText({ filename, data: json, mime: "application/json" });
      if (res?.ok) return { ok: true, message: "Respaldo guardado en la ubicación elegida." };
      if (res?.canceled) return { ok: false, canceled: true, message: "Respaldo cancelado." };
      return { ok: false, message: res?.error || "No se pudo guardar el respaldo." };
    } catch (e: any) {
      return { ok: false, message: "No se pudo guardar el respaldo: " + (e?.message || e) };
    }
  }
  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
  return { ok: true, message: "Respaldo descargado." };
}

export async function importBackup(file: File): Promise<{ ok: boolean; message: string }> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(String(reader.result)) as BackupData;
        if (!data || !data.settings || typeof data.settings !== "object") {
          resolve({ ok: false, message: "Archivo de respaldo inválido." });
          return;
        }
        Object.entries(data.settings).forEach(([k, v]) => {
          if (k.startsWith("rp_") && typeof v === "string") localStorage.setItem(k, v);
        });
        if (Array.isArray(data.users) && data.users.length) {
          localStorage.setItem("rp_users", JSON.stringify(data.users));
        }
        resolve({ ok: true, message: "Respaldo restaurado. Los cambios se aplicarán al recargar." });
      } catch {
        resolve({ ok: false, message: "Archivo de respaldo inválido." });
      }
    };
    reader.onerror = () => resolve({ ok: false, message: "No se pudo leer el archivo." });
    reader.readAsText(file);
  });
}

export async function downloadBackup(_password?: string) {
  return exportBackup();
}

export async function importBackupWithPassword(file: File, _password?: string): Promise<boolean> {
  const r = await importBackup(file);
  return r.ok;
}
