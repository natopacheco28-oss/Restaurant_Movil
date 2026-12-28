import { useState } from "react";
import type { ReactNode } from "react";
import type { User } from "../lib/auth";
import { logout } from "../lib/auth";

const LAN_STATUS_META: Record<string, { label: string; bg: string; color: string }> = {
  CONNECTED: { label: "CONECTADO", bg: "var(--color-success-soft)", color: "var(--color-success)" },
  RECONNECTING: { label: "RECONECTANDO", bg: "var(--color-accent-soft)", color: "#92400e" },
  DISCONNECTED: { label: "SIN CONEXIÓN", bg: "var(--color-danger-soft)", color: "var(--color-danger)" },
};

export interface LayoutNotification { id: string; title: string; message?: string; onClick?: () => void; }
export interface ConnectedClient { deviceId: string; role: string; }

export function Layout({ user, onLogout, children, title, lanStatus, lanTarget, lanSearching, onPair, onResetRole, bottomNav, notifications = [], connectedClients = [] }: { user: User; onLogout: () => void; children: ReactNode; title: string; lanStatus?: string; lanTarget?: string; lanSearching?: boolean; onPair?: () => void; onResetRole?: () => void; bottomNav?: ReactNode; notifications?: LayoutNotification[]; connectedClients?: ConnectedClient[] }) {
  const [notifOpen, setNotifOpen] = useState(false);
  const [connOpen, setConnOpen] = useState(false);
  const connected = lanStatus === "CONNECTED";
  const hasClients = connectedClients.length > 0;
  const statusColor = !connected ? "var(--color-danger)" : (hasClients ? "var(--color-success)" : "#f59e0b");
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
        <div className="topbar-actions" style={{ position: "relative" }}>
          <button
            className="btn btn-sm btn-ghost"
            onClick={() => setNotifOpen(o => !o)}
            aria-label="Notificaciones"
            title="Notificaciones"
            style={{ position: "relative" }}
          >
            🔔
            {notifications.length > 0 && (
              <span style={{ position: "absolute", top: -4, right: -4, background: "var(--color-danger)", color: "#fff", borderRadius: 999, fontSize: "0.65rem", padding: "0 5px", lineHeight: 1.6, minWidth: 16, textAlign: "center" }}>
                {notifications.length}
              </span>
            )}
          </button>
          {notifOpen && (
            <div className="card" style={{ position: "absolute", top: 40, right: 0, width: 280, zIndex: 50, padding: 10 }}>
              <p className="title" style={{ fontSize: "0.95rem", margin: "0 0 8px" }}>Notificaciones</p>
              {notifications.length === 0 ? (
                <p className="muted" style={{ margin: 0, fontSize: "0.85rem" }}>Sin notificaciones.</p>
              ) : (
                <div className="col" style={{ gap: 8 }}>
                  {notifications.map(n => (
                    <button key={n.id} onClick={() => { n.onClick?.(); setNotifOpen(false); }} style={{ textAlign: "left", padding: "6px 8px", background: "var(--color-surface-2)", borderRadius: "var(--radius-sm)", border: "none", width: "100%", cursor: "pointer" }}>
                      <strong style={{ fontSize: "0.85rem" }}>{n.title}</strong>
                      {n.message && <div className="muted" style={{ fontSize: "0.78rem" }}>{n.message}</div>}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          {meta && (
            <button
              className="btn btn-sm"
              title={meta.label}
              style={{ background: statusColor, color: "#fff", border: "none", minWidth: 34, padding: "4px 8px" }}
              onClick={() => setConnOpen(true)}
            >
              ●
            </button>
          )}
          {connOpen && (
            <div className="card" style={{ position: "absolute", top: 40, right: 0, width: 300, zIndex: 50, padding: 10 }}>
              <div className="row" style={{ justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                <p className="title" style={{ fontSize: "0.95rem", margin: 0 }}>Equipos conectados</p>
                <button className="btn btn-sm btn-ghost" onClick={() => setConnOpen(false)}>✕</button>
              </div>
              {connectedClients.length === 0 ? (
                <p className="muted" style={{ margin: 0, fontSize: "0.85rem" }}>Ningún equipo conectado.</p>
              ) : (
                <div className="col" style={{ gap: 8 }}>
                  {connectedClients.map((c, i) => (
                    <div key={`${c.deviceId}-${i}`} style={{ padding: "6px 8px", background: "var(--color-surface-2)", borderRadius: "var(--radius-sm)" }}>
                      <strong style={{ fontSize: "0.85rem" }}>{c.deviceId}</strong>
                      <div className="muted" style={{ fontSize: "0.78rem" }}>{c.role}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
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
