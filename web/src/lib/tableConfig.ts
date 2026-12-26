import type { TableInfo } from "../types/lanSync";

const KEY = "rp_tables";

export const DEFAULT_TABLES: TableInfo[] = [{ id: "mesa-1", name: "Mesa 1" }];

export function normalizeTables(value: unknown): TableInfo[] {
  if (!Array.isArray(value)) return [];
  const out: TableInfo[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const rawId = (item as { id?: unknown }).id;
    const rawName = (item as { name?: unknown }).name;
    const id = typeof rawId === "string" ? rawId.trim() : "";
    const name = typeof rawName === "string" ? rawName.trim() : "";
    if (!id || !name) continue;
    if (out.some(t => t.id === id)) continue;
    out.push({ id, name });
  }
  return out;
}

export function loadTables(): TableInfo[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw === null) return DEFAULT_TABLES.map(t => ({ ...t }));
    return normalizeTables(JSON.parse(raw));
  } catch {
    return DEFAULT_TABLES.map(t => ({ ...t }));
  }
}

export function saveTables(tables: TableInfo[]) {
  localStorage.setItem(KEY, JSON.stringify(normalizeTables(tables)));
}

export interface AddTableResult {
  ok: boolean;
  tables?: TableInfo[];
  table?: TableInfo;
  error?: string;
}

export function addTable(tables: TableInfo[], input: string): AddTableResult {
  const raw = (input ?? "").trim().replace(/\s+/g, " ");
  if (!raw) return { ok: false, error: "Ingresa el número o nombre de la mesa." };
  if (raw.length > 30) return { ok: false, error: "El nombre de la mesa es demasiado largo." };
  const numeric = /^\d+$/.test(raw);
  if (numeric && (Number(raw) < 1 || Number(raw) > 9999)) {
    return { ok: false, error: "El número de mesa debe estar entre 1 y 9999." };
  }
  const name = numeric ? `Mesa ${Number(raw)}` : raw;
  const slug = numeric
    ? String(Number(raw))
    : raw.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  const id = `mesa-${slug || Math.random().toString(36).slice(2, 8)}`;
  const duplicate = tables.some(t =>
    t.id.toLowerCase() === id.toLowerCase() || t.name.trim().toLowerCase() === name.toLowerCase()
  );
  if (duplicate) return { ok: false, error: `La mesa "${name}" ya existe.` };
  const table: TableInfo = { id, name };
  return { ok: true, table, tables: [...tables, table] };
}
