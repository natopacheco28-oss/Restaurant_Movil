import { useState } from "react";
import { Layout } from "../components/Layout";
import type { User } from "../lib/auth";
import { useLan } from "../context/LanContext";
import type { LanOrder } from "../types/lanSync";
import type { CartItem } from "../types/cart";
import { PastaDialog } from "../components/PastaDialog";
import { PASTA_PRODUCT_NAME } from "../lib/pastaService";
import type { PastaResult } from "../lib/pastaService";
import { statusLabel } from "../lib/orderStatus";
import { orderSubtotal, serviceLabel } from "../lib/checkout";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Button } from "@astryxdesign/core/Button";
import { Text } from "@astryxdesign/core/Text";
import { Card } from "@astryxdesign/core/Card";
import { Badge } from "@astryxdesign/core/Badge";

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
      <VStack gap={2}>
        <Text type="body" weight="semibold">Toma de comanda</Text>
        <Text type="supporting" color="secondary">Selecciona la mesa y envía productos a cocina. Los pedidos quedan en una cuenta abierta por mesa.</Text>
      </VStack>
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
        <Card padding={3} style={{ position: "sticky", top: 80, alignSelf: "start" }}>
          <VStack gap={2}>
            <Text type="body" weight="semibold">Comanda</Text>
            <Text type="supporting" color="secondary">{cart.length} productos</Text>
            <VStack gap={1}>
              <Text type="label" weight="medium">Mesa</Text>
              <select className="select" value={selectedTableId} onChange={e => setSelectedTableId(e.target.value)}>
                <option value="">{tables.length ? "Selecciona la mesa" : "Sin mesas configuradas"}</option>
                {tables.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
              {tables.length === 0 && (
                <Text type="supporting" color="secondary" size="sm">Pide al encargado que agregue mesas en Principal → Ajustes.</Text>
              )}
            </VStack>
            {cart.length === 0 ? (
              <div className="empty"><div className="empty-icon">📝</div>Sin productos</div>
            ) : (
              <VStack gap={2} style={{ maxHeight: 320, overflow: "auto" }}>
                {cart.map((c, i) => (
                  <div key={i} style={{ padding: "8px 10px", background: "var(--color-surface-2)", borderRadius: "var(--radius-sm)" }}>
                    <HStack hAlign="between" vAlign="center">
                      <Text type="body" size="sm">{c.name}</Text>
                      <HStack gap={2} vAlign="center">
                        <Text type="body" size="sm" weight="semibold">${(c.price * c.qty).toFixed(2)}</Text>
                        <Button label="✕" icon={<span>✕</span>} variant="ghost" size="sm" isIconOnly onClick={() => remove(i)} />
                      </HStack>
                    </HStack>
                    {c.modifiers && c.modifiers.length > 0 && (
                      <Text type="supporting" color="secondary" size="sm">{c.modifiers.map(m => `${m.group}: ${m.option}`).join(" · ")}</Text>
                    )}
                    {c.note && <Text type="supporting" color="secondary" size="sm">Nota: {c.note}</Text>}
                  </div>
                ))}
              </VStack>
            )}
            <div style={{ marginTop: 16, paddingTop: 16, borderTop: "1px solid var(--color-border)" }}>
              <HStack hAlign="between" vAlign="center" style={{ marginBottom: 12 }}>
                <Text type="body" weight="semibold">Total</Text>
                <Text type="body" weight="bold" style={{ fontSize: "1.3rem", color: "var(--color-primary)" }}>${total.toFixed(2)}</Text>
              </HStack>
              <HStack gap={2}>
                <Button label="Enviar a cocina" variant="primary" style={{ flex: 1 }} isDisabled={cart.length === 0} onClick={() => {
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
                    createdByName: config.deviceName || user.username,
                    items: cart.map((c, i) => ({ itemId: String(i), productId: c.name, name: c.name, qty: c.qty, unitPrice: c.price, station: "cocina", notes: c.note, modifiers: c.modifiers ? c.modifiers.reduce((acc, m) => { (acc[m.group] = acc[m.group] || []).push(m.option); return acc; }, {} as Record<string, string[]>) : undefined })),
                    status: "PENDIENTE",
                    createdAt: Date.now(),
                    updatedAt: Date.now(),
                  };
                  createOrder(o);
                  alert(status === "CONNECTED" ? `Comanda enviada a cocina · ${selectedTable.name}` : `Sin conexión con CAJA. La comanda para ${selectedTable.name} se enviará al reconectar.`);
                  setCart([]);
                }} />
                <Button label="Limpiar" variant="secondary" onClick={() => setCart([])} />
              </HStack>
            </div>
          </VStack>
        </Card>
      </div>

      <VStack gap={2} style={{ marginTop: 24 }}>
        <Text type="body" weight="semibold">Cuentas por mesa</Text>
        <Text type="supporting" color="secondary">Sigue agregando pedidos a la mesa mientras la cuenta esté abierta. Cuando el cliente pida su cuenta, ciérrala y envíala a caja para el cobro y el ticket impreso.</Text>
      </VStack>
      <div className="grid grid-2" style={{ marginBottom: 24 }}>
        {tableAccounts.map(({ table, orders: list, closed }) => (
          <Card key={table.id} padding={3}>
            <HStack hAlign="between" vAlign="center" style={{ marginBottom: 6 }}>
              <Text type="body" weight="semibold">{table.name}</Text>
              <Badge label={closed ? "Enviada a caja" : "Cuenta abierta"} variant={closed ? "success" : "neutral"} />
            </HStack>
            <Text type="supporting" color="secondary" size="sm" style={{ marginBottom: 6 }}>{list.flatMap(o => o.items).map(i => `${i.name} x${i.qty}`).join(", ")}</Text>
            <HStack hAlign="between" vAlign="center" style={{ marginBottom: 10 }}>
              <Text type="supporting" color="secondary">Total de la mesa</Text>
              <Text type="body" weight="bold">${orderSubtotal(list).toFixed(2)}</Text>
            </HStack>
            {!closed && (
              <Button label="Cerrar cuenta y enviar a caja" variant="primary" size="sm" onClick={() => handleCloseAccount(table.id, table.name)} />
            )}
            {closed && <Text type="supporting" color="secondary" size="sm">Cuenta enviada a caja. Caja cobrará e imprimirá el ticket.</Text>}
          </Card>
        ))}
        {tableAccounts.length === 0 && <div className="empty" style={{ gridColumn: "1 / -1" }}><div className="empty-icon">🍽️</div>No hay cuentas abiertas</div>}
      </div>

      <VStack gap={2} style={{ marginTop: 24 }}>
        <Text type="body" weight="semibold">Estado de pedidos</Text>
        <Text type="supporting" color="secondary">Se actualiza según lo que marca cocina.</Text>
      </VStack>
      <VStack gap={2}>
        {sortedOrders.map(o => (
          <Card key={o.orderId} padding={3}>
            <HStack hAlign="between" vAlign="start" style={{ flexWrap: "wrap" }}>
              <VStack gap={0}>
                <Text type="body" weight="semibold">{o.createdByName || "Sin nombre"} · {serviceLabel(o.serviceType || "MESA")} · {o.tableName}</Text>
                {o.accountClosed && <Badge label="En caja" variant="success" />}
                <Text type="supporting" color="secondary" size="sm">{o.items.map(i => `${i.name} x${i.qty}`).join(", ")}</Text>
                {o.createdByName && <Text type="supporting" color="secondary" size="sm">Enviado por: {o.createdByName}</Text>}
              </VStack>
              <HStack gap={2} vAlign="center" style={{ flexWrap: "wrap", justifyContent: "flex-end" }}>
                <Badge label={statusLabel(o.status)} variant="neutral" />
                {o.status === "LISTO" && (
                  <Button label="Entregado" variant="primary" size="sm" onClick={() => updateStatus(o.orderId, "ENTREGADO")} />
                )}
              </HStack>
            </HStack>
          </Card>
        ))}
        {sortedOrders.length === 0 && <div className="empty"><div className="empty-icon">🍽️</div>Sin pedidos aún</div>}
      </VStack>
      <PastaDialog open={pastaOpen} onClose={() => setPastaOpen(false)} onConfirm={addPasta} cfg={pastaConfig} />
    </Layout>
  );
}