import { Layout } from "../components/Layout";
import type { User } from "../lib/auth";
import { useLan } from "../context/LanContext";
import type { KdsStatus } from "../types/lanSync";
import { statusLabel } from "../lib/orderStatus";
import { serviceLabel } from "../lib/checkout";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Button } from "@astryxdesign/core/Button";
import { Text } from "@astryxdesign/core/Text";
import { Card } from "@astryxdesign/core/Card";
import { Badge } from "@astryxdesign/core/Badge";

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
      <VStack gap={2}>
        <Text type="body" weight="semibold">Comandas</Text>
        <Text type="supporting" color="secondary">Gestiona el estado de cada pedido.</Text>
      </VStack>
      <HStack gap={3} wrap="wrap" style={{ alignItems: "stretch" }}>
        {COLS.map(col => (
          <Card key={col.key} padding={3} style={{ flex: 1, minWidth: 240, background: "var(--color-surface-2)" }}>
            <HStack gap={2} hAlign="between" vAlign="center" style={{ marginBottom: 12 }}>
              <Text type="body" weight="semibold" size="sm">{col.label}</Text>
              <Badge label={orders.filter(o => o.status === col.key).length} variant="neutral" />
            </HStack>
            <VStack gap={2}>
              {orders.filter(o => o.status === col.key).map(o => (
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
                  {col.next && col.action && (
                    <Button label={col.action} variant="primary" size="sm" style={{ width: "100%", marginTop: 8 }} onClick={() => updateStatus(o.orderId, col.next!)} />
                  )}
                </Card>
              ))}
              {orders.filter(o => o.status === col.key).length === 0 && (
                <Text type="supporting" color="secondary" justify="center" style={{ padding: 16 }}>Sin comandas</Text>
              )}
            </VStack>
          </Card>
        ))}
      </HStack>
    </Layout>
  );
}
