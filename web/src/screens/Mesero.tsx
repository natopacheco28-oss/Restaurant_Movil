import { useState } from "react";
import { Layout } from "../components/Layout";
import type { User } from "../lib/auth";
import { useLan } from "../context/LanContext";
import type { LanOrder } from "../types/lanSync";
import type { CartItem } from "../types/cart";
import { PastaDialog } from "../components/PastaDialog";
import { PASTA_PRODUCT_NAME } from "../lib/pastaService";
import type { PastaResult } from "../lib/pastaService";
import { statusLabel, statusStyle } from "../lib/orderStatus";
import { orderSubtotal, serviceLabel } from "../lib/checkout";

export function Mesero({ user, onLogout, onPair, onResetRole }: { user: User; onLogout: () => void; onPair?: () => void; onResetRole?: () => void }) {
  const { createOrder, updateStatus, status, searching, products, pastaConfig, orders, tables, closeTableAccount, config } = useLan();
  const [cart, setCart] = useState<CartItem[]>([]);
  const [pastaOpen, setPastaOpen] = useState(false);
  const [selectedTableId, setSelectedTableId] = useState("");
  const selectedTable = tables.find(t => t.id === selectedTableId);
  const priceOf = (p: { name: string; price: number }) => p.name === PASTA_PRODUCT_NAME ? pastaConfig.basePrice : p.price;
  const add = (p: { name: string; price: number }) => {
    if (p.name === PASTA_PRODUCT_NAME) { setPastaOpen(true); return; }
    setCart(c => [...c, { name: p.name, price: priceOf(p), qty: 1 }]);
  };
  const addPasta = (r: PastaResult) => {
    setCart(c => [...c, { name: PASTA_PRODUCT_NAME, price: r.unitPrice, qty: 1, modifiers: r.modifiers.map(m => ({ group: m.group, option: m.option })), note: r.note }]);
  };
  const remove = (i: number) => setCart(c => c.filter((_, idx) => idx !== i));
  const total = cart.reduce((s, p) => s + p.price * p.qty, 0);
  const sortedOrders = [...orders].sort((a, b) => b.createdAt - a.createdAt);

  // Open accounts per table (orders grouped by tableId).
  const tableAccounts = tables
    .map(t => {
      const list = orders.filter(o => o.tableId === t.id);
      return { table: t, orders: list, closed: list.length > 0 && list.every(o => o.accountClosed) };
    })
    .filter(a => a.orders.length > 0);

  const handleCloseAccount = (tableId: string, tableName: string) => {
    if (!window.confirm(`¿Cerrar la cuenta de ${tableName} y enviarla a caja para cobro?`)) return;
    closeTableAccount(tableId);
    alert(status === "CONNECTED" ? `Cuenta de ${tableName} enviada a caja.` : `Sin conexión con CAJA. El cierre de ${tableName} se enviará al reconectar.`);
  };

  return (
    <Layout user={user} onLogout={onLogout} title="Mesero" lanStatus={status} lanTarget={config.hostIp ? `${config.hostIp}:${config.port}` : undefined} lanSearching={searching} onPair={onPair} onResetRole={onResetRole}>
      <h2 className="title">Toma de comanda</h2>
      <p className="subtitle">Selecciona la mesa y envía productos a cocina. Los pedidos quedan en una cuenta abierta por mesa.</p>
      <div className="pos-layout">
        <div className="grid grid-3">
          {products.map(p => (
            <div key={p.name} className="product-card" onClick={() => add(p)}>
              <div className="product-card-img">{p.icon}</div>
              <p className="product-card-name">{p.name}</p>
              <p className="product-card-price">${priceOf(p).toFixed(2)}</p>
            </div>
          ))}
        </div>
        <div className="card" style={{ position: "sticky", top: 80, alignSelf: "start" }}>
          <h3 className="title" style={{ fontSize: "1.1rem" }}>Comanda</h3>
          <p className="subtitle">{cart.length} productos</p>
          <div style={{ marginBottom: 12 }}>
            <label className="label">Mesa</label>
            <select className="select" value={selectedTableId} onChange={e => setSelectedTableId(e.target.value)}>
              <option value="">{tables.length ? "Selecciona la mesa" : "Sin mesas configuradas"}</option>
              {tables.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
            {tables.length === 0 && (
              <p className="muted" style={{ fontSize: "0.78rem", marginTop: 4 }}>Pide al encargado que agregue mesas en Principal → Ajustes.</p>
            )}
          </div>
          {cart.length === 0 ? (
            <div className="empty"><div className="empty-icon">📝</div>Sin productos</div>
          ) : (
            <div className="col" style={{ gap: 8, maxHeight: 320, overflow: "auto" }}>
              {cart.map((c, i) => (
                <div key={i} style={{ padding: "8px 10px", background: "var(--color-surface-2)", borderRadius: "var(--radius-sm)" }}>
                  <div className="row" style={{ justifyContent: "space-between" }}>
                    <span>{c.name}</span>
                    <span className="row" style={{ gap: 8 }}>
                      <span style={{ fontWeight: 600 }}>${(c.price * c.qty).toFixed(2)}</span>
                      <button className="btn btn-ghost btn-sm" onClick={() => remove(i)}>✕</button>
                    </span>
                  </div>
                  {c.modifiers && c.modifiers.length > 0 && (
                    <div className="muted" style={{ fontSize: "0.78rem", marginTop: 2 }}>
                      {c.modifiers.map(m => `${m.group}: ${m.option}`).join(" · ")}
                    </div>
                  )}
                  {c.note && <div className="muted" style={{ fontSize: "0.78rem", marginTop: 2 }}>Nota: {c.note}</div>}
                </div>
              ))}
            </div>
          )}
          <div style={{ marginTop: 16, paddingTop: 16, borderTop: "1px solid var(--color-border)" }}>
            <div className="row" style={{ justifyContent: "space-between", marginBottom: 12 }}>
              <span style={{ fontWeight: 600 }}>Total</span>
              <span style={{ fontWeight: 700, fontSize: "1.3rem", color: "var(--color-primary)" }}>${total.toFixed(2)}</span>
            </div>
            <div className="row">
              <button className="btn btn-primary" style={{ flex: 1 }} disabled={cart.length === 0} onClick={() => {
                if (!selectedTable) {
                  alert(tables.length ? "Selecciona la mesa antes de enviar la comanda" : "No hay mesas configuradas. Pide al encargado que agregue mesas en Principal → Ajustes.");
                  return;
                }
                if (orders.some(o => o.tableId === selectedTable.id && o.accountClosed)) {
                  alert(`La cuenta de ${selectedTable.name} ya se envió a caja. Caja debe cobrarla antes de agregar más pedidos.`);
                  return;
                }
                const o: LanOrder = {
                  orderId: crypto.randomUUID(),
                  tableId: selectedTable.id,
                  tableName: selectedTable.name,
                  serviceType: "MESA",
                  createdByDeviceId: "mesero",
                  createdByName: user.username,
                  items: cart.map((c, i) => ({ itemId: String(i), productId: c.name, name: c.name, qty: c.qty, unitPrice: c.price, station: "cocina", notes: c.note, modifiers: c.modifiers ? c.modifiers.reduce((acc, m) => { (acc[m.group] = acc[m.group] || []).push(m.option); return acc; }, {} as Record<string, string[]>) : undefined })),
                  status: "PENDIENTE",
                  createdAt: Date.now(),
                  updatedAt: Date.now(),
                };
                createOrder(o);
                alert(status === "CONNECTED" ? `Comanda enviada a cocina · ${selectedTable.name}` : `Sin conexión con CAJA. La comanda para ${selectedTable.name} se enviará al reconectar.`);
                setCart([]);
              }}>Enviar a cocina</button>
              <button className="btn" onClick={() => setCart([])}>Limpiar</button>
            </div>
          </div>
        </div>
      </div>

      <h2 className="title" style={{ marginTop: 24 }}>Cuentas por mesa</h2>
      <p className="subtitle">Sigue agregando pedidos a la mesa mientras la cuenta esté abierta. Cuando el cliente pida su cuenta, ciérrala y envíala a caja para el cobro y el ticket impreso.</p>
      <div className="grid grid-2" style={{ marginBottom: 24 }}>
        {tableAccounts.map(({ table, orders: list, closed }) => (
          <div key={table.id} className="card-flat">
            <div className="row" style={{ justifyContent: "space-between", marginBottom: 6 }}>
              <strong>{table.name}</strong>
              <span className="badge" style={closed ? { background: "var(--color-success-soft)", color: "var(--color-success)" } : undefined}>
                {closed ? "Enviada a caja" : "Cuenta abierta"}
              </span>
            </div>
            <div className="muted" style={{ fontSize: "0.82rem", marginBottom: 6 }}>
              {list.flatMap(o => o.items).map(i => `${i.name} x${i.qty}`).join(", ")}
            </div>
            <div className="row" style={{ justifyContent: "space-between", marginBottom: 10 }}>
              <span className="muted">Total de la mesa</span>
              <strong>${orderSubtotal(list).toFixed(2)}</strong>
            </div>
            {!closed && (
              <button className="btn btn-primary btn-sm" onClick={() => handleCloseAccount(table.id, table.name)}>
                Cerrar cuenta y enviar a caja
              </button>
            )}
            {closed && <p className="muted" style={{ margin: 0, fontSize: "0.8rem" }}>Cuenta enviada a caja. Caja cobrará e imprimirá el ticket.</p>}
          </div>
        ))}
        {tableAccounts.length === 0 && <div className="empty" style={{ gridColumn: "1 / -1" }}><div className="empty-icon">🍽️</div>No hay cuentas abiertas</div>}
      </div>

      <h2 className="title" style={{ marginTop: 24 }}>Estado de pedidos</h2>
      <p className="subtitle">Se actualiza según lo que marca cocina.</p>
      <div className="col" style={{ gap: 10 }}>
        {sortedOrders.map(o => (
          <div key={o.orderId} className="card-flat">
            <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
              <div>
                <strong>#{o.orderId.slice(0, 6)}</strong> · {serviceLabel(o.serviceType || "MESA")} · {o.tableName}
                {o.accountClosed && <span className="badge" style={{ marginLeft: 8, background: "var(--color-success-soft)", color: "var(--color-success)" }}>En caja</span>}
                <div className="muted" style={{ fontSize: "0.82rem" }}>
                  {o.items.map(i => `${i.name} x${i.qty}`).join(", ")}
                </div>
                {o.createdByName && (
                  <div className="muted" style={{ fontSize: "0.75rem" }}>Enviado por: {o.createdByName}</div>
                )}
              </div>
              <div className="row" style={{ gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}>
                <span className="badge" style={statusStyle(o.status)}>{statusLabel(o.status)}</span>
                {o.status === "LISTO" && (
                  <button className="btn btn-primary btn-sm" onClick={() => updateStatus(o.orderId, "ENTREGADO")}>Entregado</button>
                )}
              </div>
            </div>
          </div>
        ))}
        {sortedOrders.length === 0 && <div className="empty"><div className="empty-icon">🍽️</div>Sin pedidos aún</div>}
      </div>
      <PastaDialog open={pastaOpen} onClose={() => setPastaOpen(false)} onConfirm={addPasta} cfg={pastaConfig} />
    </Layout>
  );
}
