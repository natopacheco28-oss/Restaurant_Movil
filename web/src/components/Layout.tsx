import type { ReactNode } from "react";
import type { User } from "../lib/auth";
import { logout } from "../lib/auth";

const LAN_STATUS_META: Record<string, { label: string; bg: string; color: string }> = {
  CONNECTED: { label: "CONECTADO", bg: "var(--color-success-soft)", color: "var(--color-success)" },
  RECONNECTING: { label: "RECONECTANDO", bg: "var(--color-accent-soft)", color: "#92400e" },
  DISCONNECTED: { label: "SIN CONEXIÓN", bg: "var(--color-danger-soft)", color: "var(--color-danger)" },
};

export function Layout({ user, onLogout, children, title, lanStatus, lanTarget, lanSearching, onPair, onResetRole, bottomNav }: { user: User; onLogout: () => void; children: ReactNode; title: string; lanStatus?: string; lanTarget?: string; lanSearching?: boolean; onPair?: () => void; onResetRole?: () => void; bottomNav?: ReactNode }) {
  const meta = lanStatus ? (LAN_STATUS_META[lanStatus] || { label: lanStatus, bg: "var(--color-primary-soft)", color: "var(--color-primary)" }) : null;
  return (
    <div className={"app-shell" + (bottomNav ? " has-bottom-nav" : "")}>
      <header className="topbar">
        <div className="topbar-brand">
          <div className="topbar-logo">RM</div>
          <div className="topbar-text">
            <p className="topbar-title">Restaurant Movil</p>
            <p className="topbar-sub">{title} · {user.username} ({user.role})</p>
          </div>
        </div>
        <div className="topbar-actions">
          {meta && (
            <span className="badge" style={{ background: meta.bg, color: meta.color }}>● {meta.label}</span>
          )}
          {onPair && <button className="btn btn-sm btn-ghost" onClick={onPair}>Emparejar</button>}
          {onResetRole && lanStatus !== "CONNECTED" && (
            <button className="btn btn-sm btn-primary" onClick={onResetRole}>Emparejar de nuevo</button>
          )}
          {onResetRole && lanStatus === "CONNECTED" && (
            <button className="btn btn-sm btn-ghost" onClick={onResetRole}>Rol</button>
          )}
          <button className="btn btn-sm" onClick={() => { logout(); onLogout(); }}>Salir</button>
        </div>
      </header>
      {lanStatus === "RECONNECTING" && lanTarget && (
        <div className="lan-banner" role="status">
          Reconectando con CAJA en <strong>{lanTarget}</strong>
          {lanSearching ? " · Buscando la tablet en la red..." : ""}
        </div>
      )}
      <main className="container">{children}</main>
      {bottomNav}
    </div>
  );
}
