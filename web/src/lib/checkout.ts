import type { LanOrder, Sale, ServiceType } from "../types/lanSync";

export type DiscountType = "PERCENT" | "AMOUNT" | "";

export interface ChargeOptions {
  discountType: DiscountType;
  discountValue: number;
  includeTip: boolean;
  tipPercent: number;
  paymentMethod: string;
  paymentReference?: string;
  receivedAmount?: number;
}

export interface ChargeTotals {
  subtotal: number;
  discountAmount: number;
  tipAmount: number;
  total: number;
}

export function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

export function calcCharge(subtotal: number, opts: Pick<ChargeOptions, "discountType" | "discountValue" | "includeTip" | "tipPercent">): ChargeTotals {
  const sub = Math.max(0, round2(subtotal));
  let discountAmount = 0;
  if (opts.discountType === "PERCENT") {
    const p = Math.max(0, Math.min(100, Number(opts.discountValue) || 0));
    discountAmount = round2(sub * p / 100);
  } else if (opts.discountType === "AMOUNT") {
    discountAmount = round2(Math.max(0, Math.min(sub, Number(opts.discountValue) || 0)));
  }
  const after = round2(sub - discountAmount);
  const tipPct = Math.max(0, Math.min(100, Number(opts.tipPercent) || 0));
  const tipAmount = opts.includeTip && tipPct > 0 ? round2(after * tipPct / 100) : 0;
  return { subtotal: sub, discountAmount, tipAmount, total: round2(after + tipAmount) };
}

export function orderSubtotal(orders: LanOrder[]): number {
  return round2(orders.reduce((sum, o) => sum + o.items.reduce((s, it) => s + it.unitPrice * it.qty, 0), 0));
}

export function serviceLabel(t?: ServiceType | string): string {
  switch (t) {
    case "MESA": return "En mesa";
    case "LLEVAR": return "Para llevar";
    case "DOMICILIO": return "A domicilio";
    case "MOSTRADOR": return "Mostrador";
    default: return "Mostrador";
  }
}

/** Creates a sale from one or more orders for the same account. */
export function buildSale(
  orders: LanOrder[],
  opts: ChargeOptions & { tipEnabled: boolean },
  createdByName: string,
): Sale {
  const first = orders[0];
  const serviceType: ServiceType = first.serviceType || (first.tableId ? "MESA" : "MOSTRADOR");
  const subtotal = orderSubtotal(orders);
  const tipPercent = opts.tipEnabled ? Math.max(0, Math.min(100, opts.tipPercent || 0)) : 0;
  const t = calcCharge(subtotal, {
    discountType: opts.discountType,
    discountValue: opts.discountValue,
    includeTip: opts.includeTip && opts.tipEnabled,
    tipPercent,
  });
  return {
    saleId: crypto.randomUUID(),
    orderIds: orders.map(o => o.orderId),
    tableId: first.tableId || undefined,
    tableName: serviceType === "MESA" ? first.tableName : serviceLabel(serviceType),
    serviceType,
    customerName: first.customerName || undefined,
    items: orders.flatMap(o => o.items),
    subtotal: t.subtotal,
    discountType: opts.discountType || "",
    discountValue: opts.discountType ? Number(opts.discountValue) || 0 : 0,
    discountAmount: t.discountAmount,
    tipAmount: t.tipAmount,
    tipPercent: t.tipAmount > 0 ? tipPercent : 0,
    total: t.total,
    paymentMethod: opts.paymentMethod || "Efectivo",
    paymentReference: opts.paymentReference || undefined,
    createdAt: Date.now(),
    createdByName,
    receivedAmount: opts.receivedAmount && opts.receivedAmount > 0 ? round2(opts.receivedAmount) : undefined,
    changeAmount: opts.receivedAmount && opts.receivedAmount > 0 ? round2(Math.max(0, opts.receivedAmount - t.total)) : 0,
  };
}
