import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import type { User } from "../lib/auth";
import { logout } from "../lib/auth";
import { loadBusinessConfig, loadLogo } from "../lib/settingsConfig";
import { HStack } from "@astryxdesign/core/HStack";
import { VStack } from "@astryxdesign/core/VStack";
import { Button } from "@astryxdesign/core/Button";
import { Text } from "@astryxdesign/core/Text";
import { Badge } from "@astryxdesign/core/Badge";
import { Card } from "@astryxdesign/core/Card";

const LAN_STATUS_META: Record<string, { label: string; bg: string; color: string }> = {
  CONNECTED: { label: "CONECTADO", bg: "var(--color-success-soft)", color: "var(--color-success)" },
  RECONNECTING: { label: "RECONECTANDO", bg: "var(--color-accent-soft)", color: "#92400e" },
  DISCONNECTED: { label: "SIN CONEXIÓN", bg: "var(--color-danger-soft)", color: "var(--color-danger)" },
};

export interface LayoutNotification { id: string; title: string; message?: string; onClick?: () => void; }
export interface ConnectedClient { deviceId: string; role: string; deviceName?: string; }

export function Layout({ user, onLogout, children, title, lanStatus, lanTarget, lanSearching, onPair, onResetRole, bottomNav, notifications = [], connectedClients = [], onDismissNotification }: { user: User; onLogout: () => void; children: ReactNode; title: string; lanStatus?: string; lanTarget?: string; lanSearching?: boolean; onPair?: () => void; onResetRole?: () => void; bottomNav?: ReactNode; notifications?: LayoutNotification[]; connectedClients?: ConnectedClient[]; onDismissNotification?: (id: string) => void }) {
  const [notifOpen, setNotifOpen] = useState(false);
  const [connOpen, setConnOpen] = useState(false);
  const [business, setBusiness] = useState(() => loadBusinessConfig());
  const [logo, setLogo] = useState(() => loadLogo());
  useEffect(() => {
    const refresh = () => { setBusiness(loadBusinessConfig()); setLogo(loadLogo()); };
    window.addEventListener("rp:business-changed", refresh);
    window.addEventListener("storage", refresh);
    return () => { window.removeEventListener("rp:business-changed", refresh); window.removeEventListener("storage", refresh); };
  }, []);
  const businessName = business.name && business.name.trim() ? business.name.trim() : "Restaurant Movil";
  const connected = lanStatus === "CONNECTED";
  const hasClients = connectedClients.length > 0;
  const statusColor = !connected ? "var(--color-danger)" : (hasClients ? "var(--color-success)" : "#f59e0b");
  const meta = lanStatus ? (LAN_STATUS_META[lanStatus] || { label: lanStatus, bg: "var(--color-primary-soft)", color: "var(--color-primary)" }) : null;
  return (
    <VStack gap={0} style={{ minHeight: "100vh" }}>
      <HStack gap={1} padding={2} hAlign="between" vAlign="center" wrap="wrap" className="rp-topbar" style={{ borderBottom: "1px solid var(--color-border, #e5e7eb)" }}>
        <HStack gap={2} vAlign="center" className="rp-topbar-brand" wrap="wrap">
          {logo ? (
            <img src={logo} alt="Logo" style={{ width: 32, height: 32, borderRadius: "var(--radius-sm, 6px)", objectFit: "cover" }} />
          ) : (
            <VStack gap={0} padding={1} style={{ background: "var(--color-primary)", color: "#fff", borderRadius: "var(--radius-sm, 6px)", fontWeight: 700, width: 32, height: 32, alignItems: "center", justifyContent: "center" }}>
              <Text type="body" weight="bold" color="inherit">{businessName === "Restaurant Movil" ? "RM" : businessName.slice(0, 2).toUpperCase()}</Text>
            </VStack>
          )}
          <VStack gap={0} className="rp-topbar-brand-text">
            <Text type="body" weight="semibold" className="rp-business-name">{businessName}</Text>
            <Text type="supporting" color="secondary" className="rp-topbar-sub">{title} · {user.username} ({user.role})</Text>
          </VStack>
        </HStack>
        <HStack gap={1} vAlign="center" wrap="wrap" className="rp-topbar-actions" style={{ position: "relative" }}>
          {(notifOpen || connOpen) && (
            <div onClick={() => { setNotifOpen(false); setConnOpen(false); }} style={{ position: "fixed", inset: 0, zIndex: 40, background: "transparent" }} />
          )}
          <Button label="🔔" icon={<span>🔔</span>} variant="ghost" size="sm" isIconOnly onClick={() => setNotifOpen(o => !o)} />
          {notifications.length > 0 && (
            <Badge label={notifications.length} variant="error" style={{ position: "absolute", top: -4, right: -4 }} />
          )}
          {notifOpen && (
            <Card style={{ position: "absolute", top: 40, right: 0, width: 300, zIndex: 50, padding: 10 }}>
              <VStack gap={2}>
                <HStack gap={2} hAlign="between" vAlign="center">
                  <Text type="body" weight="semibold">Notificaciones</Text>
                  <Button label="✕" icon={<span>✕</span>} variant="secondary" size="sm" isIconOnly onClick={() => setNotifOpen(false)} />
                </HStack>
                {notifications.length === 0 ? (
                  <Text type="supporting" color="secondary">Sin notificaciones.</Text>
                ) : (
                  <VStack gap={1}>
                    {notifications.map(n => (
                      <HStack key={n.id} gap={1} vAlign="center" hAlign="between" style={{ width: "100%" }}>
                        <Button label={n.title} variant="ghost" size="sm" style={{ flex: 1, textAlign: "left" }} onClick={() => { n.onClick?.(); setNotifOpen(false); }} />
                        {onDismissNotification && (
                          <Button label="✕" icon={<span>✕</span>} variant="secondary" size="sm" isIconOnly onClick={() => onDismissNotification(n.id)} />
                        )}
                      </HStack>
                    ))}
                  </VStack>
                )}
              </VStack>
            </Card>
          )}
          {meta && (
            <Button label="●" size="sm" onClick={() => setConnOpen(true)} style={{ background: statusColor, color: "#fff", border: "none", minWidth: 34, padding: "4px 8px" }} />
          )}
          {connOpen && (
            <Card style={{ position: "absolute", top: 40, right: 0, width: 300, zIndex: 50, padding: 10 }}>
              <VStack gap={2}>
                <HStack gap={2} hAlign="between" vAlign="center">
                  <Text type="body" weight="semibold">Equipos conectados</Text>
                  <Button label="✕" icon={<span>✕</span>} variant="secondary" size="sm" isIconOnly onClick={() => setConnOpen(false)} />
                </HStack>
                {connectedClients.length === 0 ? (
                  <Text type="supporting" color="secondary">Ningún equipo conectado.</Text>
                ) : (
                  <VStack gap={1}>
                    {connectedClients.map((c, i) => (
                      <VStack key={`${c.deviceId}-${i}`} gap={0} padding={1} style={{ background: "var(--color-surface-2, #f3f4f6)", borderRadius: "var(--radius-sm, 6px)" }}>
                        <Text type="body" weight="semibold" size="sm">{c.deviceName && c.deviceName.trim() ? c.deviceName : c.deviceId}</Text>
                        <Text type="supporting" color="secondary" size="sm">{c.role}</Text>
                      </VStack>
                    ))}
                  </VStack>
                )}
              </VStack>
            </Card>
          )}
          {onPair && <Button label="Emparejar" variant="ghost" size="sm" onClick={onPair} />}
          {onResetRole && lanStatus !== "CONNECTED" && (
            <Button label="Emparejar de nuevo" variant="primary" size="sm" onClick={onResetRole} />
          )}
          {onResetRole && lanStatus === "CONNECTED" && (
            <Button label="Rol" variant="ghost" size="sm" onClick={onResetRole} />
          )}
          <Button label="Salir" size="sm" onClick={() => { logout(); onLogout(); }} />
        </HStack>
      </HStack>
      {lanStatus === "RECONNECTING" && lanTarget && (
        <HStack padding={2} style={{ background: "var(--color-accent-soft, #fef3c7)", color: "#92400e" }}>
          <Text type="supporting">Reconectando con CAJA en <strong>{lanTarget}</strong>{lanSearching ? " · Buscando la tablet en la red..." : ""}</Text>
        </HStack>
      )}
      <VStack gap={4} padding={4} style={{ flex: 1 }} isScrollable>
        {children}
      </VStack>
      {bottomNav}
    </VStack>
  );
}
