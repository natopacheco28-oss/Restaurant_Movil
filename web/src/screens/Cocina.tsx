import { Layout } from "../components/Layout";
import type { User } from "../lib/auth";
import { useLan } from "../context/LanContext";
import type { KdsStatus } from "../types/lanSync";
import { statusLabel, statusStyle } from "../lib/orderStatus";
import { serviceLabel } from "../lib/checkout";

const COLS: { key: KdsStatus; label: string; next?: KdsStatus; action?: string }[] = [
  { key: "PENDIENTE", label: "Nuevos", next: "RECIBIDO", action: "Marcar recibido" },
  { key: "RECIBIDO", label: "Recibidos", next: "PREPARANDO", action: "En preparación" },
  { key: "PREPARANDO", label: "En preparación", next: "LISTO", action: "Listo para entregar" },
  { key: "LISTO", label: "Listos para entregar", next: "ENTREGADO", action: "Entregado" },
];

export function Cocina({ user, onLogout, onPair, onResetRole }: { user: User; onLogout: () => void; onPair?: () => void; onResetRole?: () => void }) {
  const { orders, updateStatus, status, searching, config } = useLan();

  return (
    <Layout user={user} onLogout={onLogout} title="Cocina" lanStatus={status} lanTarget={config.hostIp ? `${config.hostIp}:${config.port}` : undefined} lanSearching={searching} onPair={onPair} onResetRole={onResetRole}>
      <h2 className="title">Comandas</h2>
      <p className="subtitle">Gestiona el estado de cada pedido.</p>
      <div className="grid grid-4">
        {COLS.map(col => (
          <div key={col.key} className="card" style={{ background: "var(--color-surface-2)" }}>
            <div className="row" style={{ justifyContent: "space-between", marginBottom: 12 }}>
              <h3 className="title" style={{ fontSize: "1.05rem", margin: 0 }}>{col.label}</h3>
              <span className="badge" style={statusStyle(col.key)}>
                {orders.filter(o => o.status === col.key).length}
              </span>
            </div>
            <div className="col" style={{ gap: 10 }}>
              {orders.filter(o => o.status === col.key).map(o => (
                <div key={o.orderId} className="card" style={{ padding: 14 }}>
                  <div className="row" style={{ justifyContent: "space-between", marginBottom: 6 }}>
                    <strong>#{o.orderId.slice(0, 6)}</strong>
                    <span className="badge badge-accent">{serviceLabel(o.serviceType || (o.tableId ? "MESA" : "MOSTRADOR"))}</span>
                  </div>
                  <div className="muted" style={{ fontSize: "0.85rem", marginBottom: 4, fontWeight: 600 }}>
                    {o.serviceType === "MESA" || o.tableId ? o.tableName : (o.customerName || o.tableName)}
                  </div>
                  {o.customerName && o.serviceType !== "MESA" && (
                    <div className="muted" style={{ fontSize: "0.78rem" }}>
                      {o.customerName}{o.customerPhone ? ` · ${o.customerPhone}` : ""}
                    </div>
                  )}
                  {o.customerAddress && <div className="muted" style={{ fontSize: "0.78rem" }}>{o.customerAddress}</div>}
                  {o.createdByName && (
                    <div className="muted" style={{ fontSize: "0.78rem", marginBottom: 4 }}>Enviado por: {o.createdByName}</div>
                  )}
                  <ul style={{ margin: "4px 0 10px", paddingLeft: 18, fontSize: "0.9rem" }}>
                    {o.items.map((it, i) => (
                      <li key={i}>
                        {it.name} x{it.qty}
                        {it.modifiers && Object.keys(it.modifiers).length > 0 && (
                          <div className="muted" style={{ fontSize: "0.78rem" }}>
                            {Object.entries(it.modifiers).map(([g, v]) => `${g}: ${Array.isArray(v) ? v.join(", ") : v}`).join(" · ")}
                          </div>
                        )}
                        {it.notes && <div className="muted" style={{ fontSize: "0.78rem" }}>Nota: {it.notes}</div>}
                      </li>
                    ))}
                  </ul>
                  <div className="badge" style={{ ...statusStyle(o.status), marginBottom: 8 }}>{statusLabel(o.status)}</div>
                  {col.next && col.action && (
                    <button className="btn btn-primary btn-sm" style={{ width: "100%" }} onClick={() => updateStatus(o.orderId, col.next!)}>
                      {col.action}
                    </button>
                  )}
                </div>
              ))}
              {orders.filter(o => o.status === col.key).length === 0 && (
                <p className="empty" style={{ padding: 16 }}>Sin comandas</p>
              )}
            </div>
          </div>
        ))}
      </div>
    </Layout>
  );
}
