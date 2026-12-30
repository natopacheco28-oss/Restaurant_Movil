// Authentication with PBKDF2 password hashing (Web Crypto).
// Initial default credentials (the user can change them from Settings).
export type Role = "principal" | "mesero" | "cocina";

export interface User {
  username: string;
  passwordHash: string;
  role: Role;
  active: boolean;
}

// Built-in defaults (never shown in the UI).
const DEFAULT_USERS = ["nato"];
const DEFAULT_PASS = "1208";
const MASTER_KEY = "1208";

const USERS_KEY = "rp_users";
const SESSION_KEY = "rp_session";
const MASTER_KEY_HASH = "rp_master_hash";
const DEVICE_KEY = "rp_device_key";
const REMEMBER_KEY = "rp_remembered";

// ---------- Crypto helpers ----------

export function toBase64(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}

export function fromBase64(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt: salt as unknown as BufferSource, iterations: 100000, hash: "SHA-256" }, baseKey, 256);
  return toBase64(salt) + ":" + toBase64(bits);
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [saltB64, hashB64] = stored.split(":");
  if (!saltB64 || !hashB64) return false;
  const salt = fromBase64(saltB64) as unknown as Uint8Array<ArrayBuffer>;
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt: salt as unknown as BufferSource, iterations: 100000, hash: "SHA-256" }, baseKey, 256);
  return toBase64(bits) === hashB64;
}

// ---------- Master key (fixed) ----------

export async function ensureMasterKey() {
  if (!localStorage.getItem(MASTER_KEY_HASH)) {
    localStorage.setItem(MASTER_KEY_HASH, await hashPassword(MASTER_KEY));
  }
}

export async function verifyMasterKey(password: string): Promise<boolean> {
  await ensureMasterKey();
  const stored = localStorage.getItem(MASTER_KEY_HASH)!;
  return verifyPassword(password, stored);
}

// ---------- Users ----------

function loadUsers(): User[] {
  try {
    const raw = localStorage.getItem(USERS_KEY);
    if (raw) return JSON.parse(raw) as User[];
  } catch { /* ignore */ }
  return [];
}

function saveUsers(u: User[]) {
  localStorage.setItem(USERS_KEY, JSON.stringify(u));
}

export function getUsers(): User[] { return loadUsers(); }

export async function ensureDefaultUser() {
  // Remove the legacy built-in "admin" account if present.
  let list = loadUsers().filter(u => u.username.toLowerCase() !== "admin");
  // Only create the default account when there are no users yet,
  // so a username changed from Settings is not overwritten.
  if (list.length === 0) {
    const name = DEFAULT_USERS[0];
    const passwordHash = await hashPassword(DEFAULT_PASS);
    list.push({ username: name, passwordHash, role: "principal", active: true });
  }
  saveUsers(list);
  await ensureMasterKey();
}

export async function login(username: string, password: string): Promise<User | null> {
  await ensureDefaultUser();
  const u = loadUsers().find(x => x.username.toLowerCase() === username.trim().toLowerCase() && x.active);
  if (!u) return null;
  const ok = await verifyPassword(password, u.passwordHash);
  if (!ok) return null;
  const sessionUser = { username: u.username, passwordHash: "", role: u.role, active: u.active } as User;
  localStorage.setItem(SESSION_KEY, JSON.stringify(sessionUser));
  return sessionUser;
}

export function logout() { localStorage.removeItem(SESSION_KEY); }

export function getSession(): User | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const u = JSON.parse(raw) as User;
    if (u?.username?.toLowerCase() === "admin") { localStorage.removeItem(SESSION_KEY); return null; }
    return u;
  } catch { return null; }
}

export async function addUser(username: string, password: string, role: Role) {
  await ensureDefaultUser();
  const list = loadUsers();
  if (list.some(x => x.username.toLowerCase() === username.trim().toLowerCase())) throw new Error("Usuario ya existe");
  const passwordHash = await hashPassword(password);
  list.push({ username, passwordHash, role, active: true });
  saveUsers(list);
}

export async function resetPassword(username: string, newPassword: string, masterKey: string): Promise<boolean> {
  if (!(await verifyMasterKey(masterKey))) return false;
  const list = loadUsers();
  const idx = list.findIndex(x => x.username.toLowerCase() === username.trim().toLowerCase());
  if (idx < 0) return false;
  list[idx].passwordHash = await hashPassword(newPassword);
  saveUsers(list);
  return true;
}

export async function changePassword(username: string, oldPass: string, newPass: string): Promise<boolean> {
  const list = loadUsers();
  const idx = list.findIndex(x => x.username.toLowerCase() === username.trim().toLowerCase());
  if (idx < 0) return false;
  const ok = await verifyPassword(oldPass, list[idx].passwordHash);
  if (!ok) return false;
  list[idx].passwordHash = await hashPassword(newPass);
  saveUsers(list);
  return true;
}

export interface ChangeCredentialsResult {
  ok: boolean;
  username?: string;
  error?: string;
}

// Changes the principal user's username and password. Requires the master key.
export async function changeCredentials(currentUsername: string, newUsername: string, newPassword: string, masterKey: string): Promise<ChangeCredentialsResult> {
  if (!(await verifyMasterKey(masterKey))) return { ok: false, error: "Clave maestra incorrecta." };
  const name = newUsername.trim();
  if (name.length < 2) return { ok: false, error: "El usuario debe tener al menos 2 caracteres." };
  if (newPassword.length < 4) return { ok: false, error: "La contraseña debe tener al menos 4 caracteres." };
  const list = loadUsers();
  const idx = list.findIndex(x => x.username.toLowerCase() === currentUsername.trim().toLowerCase());
  if (idx < 0) return { ok: false, error: "No se encontró el usuario actual." };
  if (name.toLowerCase() !== currentUsername.trim().toLowerCase() && list.some(x => x.username.toLowerCase() === name.toLowerCase())) return { ok: false, error: "Ese usuario ya existe." };
  list[idx] = { ...list[idx], username: name, passwordHash: await hashPassword(newPassword), active: true };
  saveUsers(list);
  const sessionUser: User = { username: name, passwordHash: "", role: list[idx].role, active: true };
  localStorage.setItem(SESSION_KEY, JSON.stringify(sessionUser));
  const remembered = await getRemembered();
  if (remembered) await setRemembered(name, newPassword);
  return { ok: true, username: name };
}

// ---------- Remembered login (encrypted with device key) ----------

async function getDeviceKey(): Promise<CryptoKey> {
  let raw = localStorage.getItem(DEVICE_KEY);
  if (!raw) {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    raw = toBase64(bytes);
    localStorage.setItem(DEVICE_KEY, raw);
  }
  const bytes = fromBase64(raw);
  return crypto.subtle.importKey("raw", bytes as unknown as BufferSource, "AES-GCM", false, ["encrypt", "decrypt"]);
}

const REMEMBER_PLAIN_KEY = "rp_remembered_plain";

export async function setRemembered(username: string, password: string) {
  // Plain fallback first: "remember me" must never break login if WebCrypto fails.
  try { localStorage.setItem(REMEMBER_PLAIN_KEY, JSON.stringify({ username, password })); } catch { /* ignore */ }
  try {
    const key = await getDeviceKey();
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const enc = new TextEncoder();
    const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv as unknown as BufferSource }, key, enc.encode(JSON.stringify({ username, password })));
    const payload = toBase64(iv) + "." + toBase64(ct);
    localStorage.setItem(REMEMBER_KEY, payload);
  } catch { /* fallback plain stays */ }
}

export async function getRemembered(): Promise<{ username: string; password: string } | null> {
  try {
    const plain = localStorage.getItem(REMEMBER_PLAIN_KEY);
    if (plain) {
      const p = JSON.parse(plain);
      if (p && typeof p.username === "string" && typeof p.password === "string") return p;
    }
  } catch { /* ignore */ }
  const raw = localStorage.getItem(REMEMBER_KEY);
  if (!raw) return null;
  const [ivB64, ctB64] = raw.split(".");
  if (!ivB64 || !ctB64) return null;
  try {
    const key = await getDeviceKey();
    const iv = fromBase64(ivB64);
    const ct = fromBase64(ctB64);
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: iv as unknown as BufferSource }, key, ct as unknown as BufferSource);
    return JSON.parse(new TextDecoder().decode(pt));
  } catch { return null; }
}

export async function clearRemembered() {
  try { localStorage.removeItem(REMEMBER_KEY); } catch { /* ignore */ }
  try { localStorage.removeItem(REMEMBER_PLAIN_KEY); } catch { /* ignore */ }
}