import type { KdsStatus } from "../types/lanSync";

export const ORDER_STATUS_LABEL: Record<KdsStatus, string> = {
  PENDIENTE: "Nuevo",
  RECIBIDO: "Recibido",
  PREPARANDO: "En preparación",
  LISTO: "Listo para entregar",
  ENTREGADO: "Entregado",
  CANCELADO: "Cancelado",
};

export const ORDER_STATUS_COLOR: Record<KdsStatus, string> = {
  PENDIENTE: "#92400e",
  RECIBIDO: "#1d4ed8",
  PREPARANDO: "#6d28d9",
  LISTO: "#15803d",
  ENTREGADO: "#475569",
  CANCELADO: "#dc2626",
};

export const ORDER_STATUS_SOFT: Record<KdsStatus, string> = {
  PENDIENTE: "#fef3c7",
  RECIBIDO: "#dbeafe",
  PREPARANDO: "#ede9fe",
  LISTO: "#dcfce7",
  ENTREGADO: "#e2e8f0",
  CANCELADO: "#fee2e2",
};

export function statusLabel(status: KdsStatus | string): string {
  return ORDER_STATUS_LABEL[status as KdsStatus] || status;
}

export function statusStyle(status: KdsStatus | string) {
  const s = status as KdsStatus;
  return {
    background: ORDER_STATUS_SOFT[s] || "#e2e8f0",
    color: ORDER_STATUS_COLOR[s] || "#334155",
  };
}
