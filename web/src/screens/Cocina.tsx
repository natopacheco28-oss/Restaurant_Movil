import { useState } from "react";
import { Layout } from "../components/Layout";
import type { User } from "../lib/auth";
import { useLan } from "../context/LanContext";
import type { KdsStatus, LanOrder } from "../types/lanSync";
import { statusLabel } from "../lib/orderStatus";
import { serviceLabel } from "../lib/checkout";
import { useToast } from "../components/ui/Toast";
import { loadPrinterSettings, printOrderTicket } from "../lib/printer";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Button } from "@astryxdesign/core/Button";
import { Text } from "@astryxdesign/core/Text";
import { Card } from "@astryxdesign/core/Card";
import { Badge } from "@astryxdesign/core/Badge";

const COLS: { key: string; label: string; statuses: KdsStatus[] }[] = [
  { key: "RECIBIDOS", label: "Recibidos", statuses: ["PENDIENTE", "RECIBIDO"] },
  { key: "PREPARANDO", label: "En preparación", statuses: ["PREPARANDO"] },
  { key: "LISTO", label: "Listos para entregar", statuses: ["LISTO"] },
];

function nextAction(status: KdsStatus): { next: KdsStatus; label: string } | null {
  if (status === "PENDIENTE") return { next: "RECIBIDO", label: "Recibido" };
  if (status === "RECIBIDO") return { next: "PREPARANDO", label: "En preparación" };
  if (status === "PREPARANDO") return { next: "LISTO", label: "Listo para entregar" };
  return null;
}

export function Cocina({ user, onLogout, onPair, onResetRole }: { user: User; onLogout: () => void; onPair?: () => void; onResetRole?: () => void }) {
  const { orders, updateStatus, status, searching, config } = useLan();
  const { show } = useToast();
  const [selected, setSelected] = useState<LanOrder | null>(null);
  const [printing, setPrinting] = useState(false);

  const handlePrint = async (o: LanOrder) => {
    const printer = loadPrinterSettings();
    if (!printer.address) { show("Configura una impresora en Ajustes"); return; }
    setPrinting(true);
    try {
      const msg = await printOrderTicket(o, printer);
      show(msg);
    } finally {
      setPrinting(false);
    }
  };

  return (
    <Layout user={user} onLogout={onLogout} title="Cocina" lanStatus={status} lanTarget={config.hostIp ? `${config.hostIp}:${config.port}` : undefined} lanSearching={searching} onPair={onPair} onResetRole={onResetRole}>
      <VStack gap={2}>
        <Text type="body" weight="semibold">Comandas</Text>
        <Text type="supporting" color="secondary">Gestiona el estado de cada pedido. Caja cierra la comanda al entregar.</Text>
      </VStack>
      <HStack gap={3} wrap="wrap" style={{ alignItems: "stretch" }}>
        {COLS.map(col => (
          <Card key={col.key} padding={3} style={{ flex: 1, minWidth: 240, background: "var(--color-surface-2)" }}>
            <HStack gap={2} hAlign="between" vAlign="center" style={{ marginBottom: 12 }}>
              <Text type="body" weight="semibold" size="sm">{col.label}</Text>
              <Badge label={orders.filter(o => col.statuses.includes(o.status)).length} variant="neutral" />
            </HStack>
            <VStack gap={2}>
              {orders.filter(o => col.statuses.includes(o.status)).map(o => {
                const act = nextAction(o.status);
                return (
                  <Card key={o.orderId} padding={2}>
                    <HStack gap={2} hAlign="between" vAlign="center" style={{ marginBottom: 6 }}>
                      <Text type="body" weight="semibold" size="sm">{o.createdByName || "Sin nombre"}</Text>
                      <Badge label={serviceLabel(o.serviceType || (o.tableId ? "MESA" : "MOSTRADOR"))} variant="info" />
                    </HStack>
                    <Text type="supporting" weight="semibold" size="sm">{o.serviceType === "MESA" || o.tableId ? o.tableName : (o.customerName || o.tableName)}</Text>
                    {o.customerName && o.serviceType !== "MESA" && (
                      <Text type="supporting" color="secondary" size="sm">{o.customerName}{o.customerPhone ? ` · ${o.customerPhone}` : ""}</Text>
                    )}
                    {o.customerAddress && <Text type="supporting" color="secondary" size="sm">{o.customerAddress}</Text>}
                    {o.createdByName && (
                      <Text type="supporting" color="secondary" size="sm">Enviado por: {o.createdByName}</Text>
                    )}
                    <VStack gap={1} style={{ margin: "4px 0 10px", paddingLeft: 16, fontSize: "0.9rem" }}>
                      {o.items.map((it, i) => (
                        <VStack key={i} gap={0}>
                          <Text type="body" size="sm">{it.name} x{it.qty}</Text>
                          {it.modifiers && Object.keys(it.modifiers).length > 0 && (
                            <Text type="supporting" color="secondary" size="sm">{Object.entries(it.modifiers).map(([g, v]) => `${g}: ${Array.isArray(v) ? v.join(", ") : v}`).join(" · ")}</Text>
                          )}
                          {it.notes && <Text type="supporting" color="secondary" size="sm">Nota: {it.notes}</Text>}
                        </VStack>
                      ))}
                    </VStack>
                    <Badge label={statusLabel(o.status)} variant="neutral" />
                    <HStack gap={2} style={{ marginTop: 8, flexWrap: "wrap" }}>
                      <Button label="Abrir" variant="secondary" size="sm" onClick={() => setSelected(o)} />
                      <Button label="Imprimir" variant="secondary" size="sm" isDisabled={printing} onClick={() => handlePrint(o)} />
                      {act && (
                        <Button label={act.label} variant="primary" size="sm" onClick={() => updateStatus(o.orderId, act.next)} />
                      )}
                    </HStack>
                  </Card>
                );
              })}
              {orders.filter(o => col.statuses.includes(o.status)).length === 0 && (
                <Text type="supporting" color="secondary" justify="center" style={{ padding: 16 }}>Sin comandas</Text>
              )}
            </VStack>
          </Card>
        ))}
      </HStack>

      {selected && (
        <div className="modal-backdrop show" onClick={() => setSelected(null)}>
          <div className="modal" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()}>
            <HStack hAlign="between" vAlign="center" style={{ marginBottom: 12 }}>
              <Text type="body" weight="semibold">Comanda #{selected.orderId.slice(0, 6)}</Text>
              <Button label="✕" variant="secondary" size="sm" isIconOnly icon={<span>✕</span>} onClick={() => setSelected(null)} />
            </HStack>
            <VStack gap={2}>
              <Text type="supporting" size="sm"><strong>Enviado por:</strong> {selected.createdByName || "Sin nombre"}</Text>
              <Text type="supporting" size="sm"><strong>Servicio:</strong> {serviceLabel(selected.serviceType || (selected.tableId ? "MESA" : "MOSTRADOR"))}</Text>
              <Text type="supporting" size="sm"><strong>Mesa/Cliente:</strong> {selected.serviceType === "MESA" || selected.tableId ? selected.tableName : (selected.customerName || selected.tableName)}</Text>
              {selected.customerName && selected.serviceType !== "MESA" && (
                <Text type="supporting" size="sm"><strong>Cliente:</strong> {selected.customerName}{selected.customerPhone ? ` · ${selected.customerPhone}` : ""}</Text>
              )}
              {selected.customerAddress && <Text type="supporting" size="sm"><strong>Dirección:</strong> {selected.customerAddress}</Text>}
              <Text type="supporting" size="sm"><strong>Estado:</strong> {statusLabel(selected.status)}</Text>
              <div style={{ marginTop: 8 }}>
                <Text type="body" weight="semibold" size="sm">Productos</Text>
                <VStack gap={1} style={{ marginTop: 4 }}>
                  {selected.items.map((it, i) => (
                    <div key={i} className="card-flat" style={{ padding: 8 }}>
                      <Text type="body" size="sm">{it.name} x{it.qty} — ${(it.unitPrice * it.qty).toFixed(2)}</Text>
                      {it.modifiers && Object.keys(it.modifiers).length > 0 && (
                        <Text type="supporting" color="secondary" size="sm">{Object.entries(it.modifiers).map(([g, v]) => `${g}: ${Array.isArray(v) ? v.join(", ") : v}`).join(" · ")}</Text>
                      )}
                      {it.notes && <Text type="supporting" color="secondary" size="sm">Nota: {it.notes}</Text>}
                    </div>
                  ))}
                </VStack>
              </div>
              <HStack hAlign="end" style={{ marginTop: 12 }}>
                <Button label="Cerrar" variant="secondary" size="sm" onClick={() => setSelected(null)} />
              </HStack>
            </VStack>
          </div>
        </div>
      )}
    </Layout>
  );
}
