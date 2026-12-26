import { useState, useEffect } from "react";
import { login, resetPassword, ensureDefaultUser, getRemembered, setRemembered, clearRemembered } from "../lib/auth";
import { useToast } from "../components/ui/Toast";
import type { User } from "../lib/auth";

export function Login({ onLogin }: { onLogin: (u: User) => void }) {
  const { show } = useToast();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [remember, setRemember] = useState(false);
  const [role, setRole] = useState<"principal" | "mesero" | "cocina">("principal");
  const [busy, setBusy] = useState(false);

  const [recoverUser, setRecoverUser] = useState("");
  const [newPass, setNewPass] = useState("");
  const [master, setMaster] = useState("");

  const [mode, setMode] = useState<"login" | "recover">("login");

  useEffect(() => {
    ensureDefaultUser().catch(() => {});
    getRemembered().then(r => {
      if (r) { setUsername(r.username); setPassword(r.password); setRemember(true); }
    }).catch(() => {});
  }, []);

  const handleLogin = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (busy) return;
    // Mesero/Cocina do not need credentials; they link via QR to CAJA.
    if (role !== "principal") {
      try {
        const sessionUser = { username: role === "mesero" ? "Mesero" : "Cocina", passwordHash: "", role, active: true } as User;
        localStorage.setItem("rp_session", JSON.stringify(sessionUser));
        show("Bienvenido, " + sessionUser.username);
        onLogin(sessionUser);
      } catch (err: any) {
        show("No se pudo iniciar: " + (err?.message || err));
      }
      return;
    }
    setBusy(true);
    try {
      const u = await login(username.trim(), password);
      if (u) {
        const sessionUser = { ...u, role: "principal" as const };
        try { localStorage.setItem("rp_session", JSON.stringify(sessionUser)); } catch { /* ignore */ }
        try {
          if (remember) await setRemembered(username.trim(), password); else await clearRemembered();
        } catch { /* remember is optional: never block login */ }
        show("Bienvenido, " + u.username);
        onLogin(sessionUser);
      } else {
        show("Usuario o contraseña incorrectos");
      }
    } catch (err: any) {
      console.error("login error", err);
      show("No se pudo iniciar sesión. Intenta de nuevo.");
    } finally {
      setBusy(false);
    }
  };

  const handleRecover = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPass.length < 4) { show("La contraseña debe tener al menos 4 caracteres"); return; }
    try {
      const ok = await resetPassword(recoverUser.trim(), newPass, master);
      setMaster("");
      if (ok) { setNewPass(""); show("Contraseña restablecida"); setMode("login"); }
      else show("Clave maestra o usuario incorrecto");
    } catch {
      setMaster("");
      show("No se pudo restablecer la contraseña");
    }
  };

  return (
    <div className="auth-shell">
      <div className="auth-bg-orb o1" />
      <div className="auth-bg-orb o2" />
      <div className="auth-bg-orb o3" />
      <div className="auth-card">
        <div className="auth-logo-wrap">
          <div className="auth-logo">RM</div>
        </div>
        <h1 className="auth-title">Restaurant Movil</h1>
        <p className="auth-sub">Móvil · Acceso al sistema</p>

        {mode === "login" && (
          <form onSubmit={handleLogin} className="col" style={{ gap: 16 }}>
            {role === "principal" && (
              <>
                <div>
                  <label className="label">Usuario</label>
                  <input className="input" value={username} onChange={e => setUsername(e.target.value)} autoFocus placeholder="Usuario" autoComplete="username" />
                </div>
                <div>
                  <label className="label">Contraseña</label>
                  <div className="row">
                    <input className="input" type={showPass ? "text" : "password"} value={password} onChange={e => setPassword(e.target.value)} placeholder="Contraseña" autoComplete="current-password" />
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowPass(s => !s)}>{showPass ? "Ocultar" : "Mostrar"}</button>
                  </div>
                </div>
                <label className="row" style={{ gap: 8, cursor: "pointer", userSelect: "none" }}>
                  <input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} />
                  <span className="muted">Recordar usuario y contraseña</span>
                </label>
              </>
            )}
            {role !== "principal" && (
              <p className="muted">No necesita usuario ni contraseña. Al continuar, vincule este dispositivo a CAJA escaneando su código QR.</p>
            )}
            <div>
              <label className="label">Rol de acceso</label>
              <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                {(["principal", "mesero", "cocina"] as const).map(r => (
                  <button key={r} type="button" className={"nav-pill" + (role === r ? " active" : "")} onClick={() => setRole(r)} style={{ textTransform: "capitalize" }}>
                    {r}
                  </button>
                ))}
              </div>
            </div>
            <button className="btn btn-primary btn-lg" type="submit" disabled={busy}>{role === "principal" ? (busy ? "Entrando..." : "Entrar") : "Continuar"}</button>
            <button type="button" className="btn btn-ghost" onClick={() => { setMaster(""); setNewPass(""); setMode("recover"); }}>¿Olvidaste la contraseña? (clave maestra)</button>
          </form>
        )}

        {mode === "recover" && (
          <form onSubmit={handleRecover} className="col" style={{ gap: 16 }}>
            <div>
              <label className="label">Usuario a recuperar</label>
              <input className="input" value={recoverUser} onChange={e => setRecoverUser(e.target.value)} />
            </div>
            <div>
              <label className="label">Nueva contraseña</label>
              <input className="input" type="password" value={newPass} onChange={e => setNewPass(e.target.value)} />
            </div>
            <div>
              <label className="label">Clave maestra</label>
              <input
                className="input"
                type="password"
                inputMode="numeric"
                pattern="[0-9]*"
                value={master}
                onChange={e => setMaster(e.target.value.replace(/[^0-9]/g, ""))}
                placeholder="Clave maestra"
                autoComplete="off"
              />
            </div>
            <div className="row">
              <button className="btn btn-primary" type="submit">Restablecer</button>
              <button type="button" className="btn" onClick={() => { setMaster(""); setNewPass(""); setMode("login"); }}>Volver</button>
            </div>
          </form>
        )}

        <div className="auth-footer">
          <span className="muted" style={{ fontSize: "0.8rem" }}>Sistema de gestión para restaurantes</span>
        </div>
      </div>
    </div>
  );
}
