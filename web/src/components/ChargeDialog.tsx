import { useEffect, useMemo, useState } from "react";
import type { LanOrder, Sale } from "../types/lanSync";
import { buildSale, calcCharge, orderSubtotal, serviceLabel, type DiscountType } from "../lib/checkout";

/**
 * Checkout dialog: shows subtotal, discount by % or amount, optional service tip
 * (managed in Settings) and payment method. Returns a Sale.
 */
export function ChargeDialog({
  open,
  orders,
  title = "Cobrar",
  tipEnabled,
  tipPercent,
  cashierName,
  onClose,
  onConfirm,
}: {
  open: boolean;
  orders: LanOrder[];
  title?: string;
  tipEnabled: boolean;
  tipPercent: number;
  cashierName: string;
  onClose: () => void;
  onConfirm: (sale: Sale) => void | Promise<void>;
}) {
  const [discountType, setDiscountType] = useState<DiscountType>("");
  const [discountValue, setDiscountValue] = useState("");
  const [includeTip, setIncludeTip] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState("Efectivo");
  const [paymentReference, setPaymentReference] = useState("");
  const [received, setReceived] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setDiscountType("");
      setDiscountValue("");
      setIncludeTip(tipEnabled);
      setPaymentMethod("Efectivo");
      setPaymentReference("");
      setReceived("");
      setBusy(false);
    }
  }, [open, tipEnabled]);

  const subtotal = useMemo(() => orderSubtotal(orders), [orders]);
  const parsedValue = Number(discountValue.replace(",", ".")) || 0;
  const totals = useMemo(
    () => calcCharge(subtotal, { discountType, discountValue: parsedValue, includeTip, tipPercent }),
    [subtotal, discountType, parsedValue, includeTip, tipPercent],
  );
  const first = orders[0];
  const svc = first ? (first.serviceType || (first.tableId ? "MESA" : "MOSTRADOR")) : "MOSTRADOR";
  const destination = svc === "MESA" ? (first?.tableName || "Mesa") : serviceLabel(svc);

  const receivedNum = Number(received.replace(",", ".")) || 0;
  const isCash = paymentMethod === "Efectivo";
  const needsReference = paymentMethod !== "Efectivo";
  const referenceMissing = needsReference && !paymentReference.trim();
  const missing = Math.max(0, totals.total - receivedNum);
  const change = Math.max(0, receivedNum - totals.total);
  const discountInvalid =
    (discountType === "AMOUNT" && parsedValue > subtotal) ||
    (discountType === "PERCENT" && parsedValue > 100);
  // El efectivo recibido debe cubrir el total para poder cobrar.
  const canConfirm = !busy && !discountInvalid && !referenceMissing && (!isCash || receivedNum >= totals.total);

  if (!open || orders.length === 0) return null;

  const confirm = async () => {
    if (!canConfirm) return;
    setBusy(true);
    try {
      const sale = buildSale(
        orders,
        {
          discountType,
          discountValue: parsedValue,
          includeTip,
          tipPercent,
          paymentMethod,
          paymentReference: paymentReference.trim() || undefined,
          tipEnabled,
          receivedAmount: isCash ? receivedNum : 0,
        },
        cashierName,
      );
      await onConfirm(sale);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop show" onClick={onClose}>
      <div className="modal" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()}>
        <div className="row" style={{ justifyContent: "space-between", marginBottom: 6 }}>
          <h2 className="title" style={{ fontSize: "1.15rem", margin: 0 }}>{title}</h2>
          <button className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Cerrar">✕</button>
        </div>
        <p className="subtitle" style={{ marginBottom: 12 }}>
          {destination} · {orders.length} pedido(s) · {orders.flatMap(o => o.items).reduce((s, i) => s + i.qty, 0)} productos
        </p>
        {first?.customerName && (
          <p className="muted" style={{ marginTop: -6, marginBottom: 10 }}>
            Cliente: {first.customerName}{first.customerPhone ? ` · ${first.customerPhone}` : ""}
            {first.customerAddress ? ` · ${first.customerAddress}` : ""}
          </p>
        )}

        <div className="card-flat" style={{ marginBottom: 14 }}>
          <div className="row" style={{ justifyContent: "space-between" }}>
            <span>Subtotal</span>
            <strong>${totals.subtotal.toFixed(2)}</strong>
          </div>
        </div>

        <label className="label">Descuento</label>
        <div className="row" style={{ gap: 8, marginBottom: 8 }}>
          {([["", "Sin descuento"], ["PERCENT", "%"], ["AMOUNT", "$"]] as [DiscountType, string][]).map(([t, label]) => (
            <button
              key={t || "none"}
              type="button"
              className={"nav-pill" + (discountType === t ? " active" : "")}
              onClick={() => { setDiscountType(t); setDiscountValue(""); }}
            >
              {label}
            </button>
          ))}
        </div>
        {discountType !== "" && (
          <div className="row" style={{ gap: 8, marginBottom: 12 }}>
            <input
              className="input"
              style={{ flex: 1 }}
              inputMode="decimal"
              placeholder={discountType === "PERCENT" ? "Porcentaje (0-100)" : "Monto en pesos"}
              value={discountValue}
              onChange={(e) => setDiscountValue(e.target.value.replace(/[^0-9.,]/g, ""))}
            />
            <span className="muted">-${totals.discountAmount.toFixed(2)}</span>
          </div>
        )}

        {tipEnabled && (
          <label className="row" style={{ gap: 8, cursor: "pointer", userSelect: "none", marginBottom: 12 }}>
            <input type="checkbox" checked={includeTip} onChange={(e) => setIncludeTip(e.target.checked)} />
            <span>Incluir propina por servicio ({tipPercent}%) · +${totals.tipAmount.toFixed(2)}</span>
          </label>
        )}

        <label className="label">Método de pago</label>
        <div className="row" style={{ gap: 8, marginBottom: 14 }}>
          {["Efectivo", "Tarjeta", "Transferencia"].map((m) => (
            <button
              key={m}
              type="button"
              className={"nav-pill" + (paymentMethod === m ? " active" : "")}
              onClick={() => setPaymentMethod(m)}
            >
              {m}
            </button>
          ))}
        </div>

        {needsReference && (
          <div style={{ marginBottom: 12 }}>
            <label className="label">Folio del movimiento ({paymentMethod.toLowerCase()})</label>
            <input
              className="input"
              placeholder="Ej. 123456 o referencia de la terminal"
              value={paymentReference}
              onChange={(e) => setPaymentReference(e.target.value)}
            />
            {referenceMissing && (
              <p className="muted" style={{ margin: "6px 0 0", fontSize: "0.78rem" }}>
                Ingresa el folio del movimiento para habilitar Cobrar.
              </p>
            )}
          </div>
        )}

        <div style={{ borderTop: "1px solid var(--color-border)", paddingTop: 12 }}>
          <div className="row" style={{ justifyContent: "space-between" }}>
            <span>Descuento</span>
            <span>-${totals.discountAmount.toFixed(2)}</span>
          </div>
          {totals.tipAmount > 0 && (
            <div className="row" style={{ justifyContent: "space-between" }}>
              <span>Propina</span>
              <span>${totals.tipAmount.toFixed(2)}</span>
            </div>
          )}
          <div className="row" style={{ justifyContent: "space-between", marginTop: 6 }}>
            <span style={{ fontWeight: 700 }}>Total a cobrar</span>
            <span style={{ fontWeight: 800, fontSize: "1.35rem", color: "var(--color-primary)" }}>${totals.total.toFixed(2)}</span>
          </div>
        </div>

        <div style={{ marginTop: 12 }}>
          <label className="label">Total recibido (efectivo)</label>
          <div className="row" style={{ gap: 8 }}>
            <input
              className="input"
              style={{ flex: 1 }}
              inputMode="decimal"
              placeholder="0.00"
              value={received}
              onChange={(e) => setReceived(e.target.value.replace(/[^0-9.,]/g, ""))}
            />
            <span
              className="muted"
              style={{ alignSelf: "center", color: isCash && missing > 0 ? "var(--color-danger)" : undefined, fontWeight: 600 }}
            >
              {isCash && missing > 0 ? `Falta: $${missing.toFixed(2)}` : `Cambio: $${change.toFixed(2)}`}
            </span>
          </div>
          {isCash && missing > 0 && (
            <p className="muted" style={{ margin: "6px 0 0", fontSize: "0.78rem" }}>
              Ingresa al menos ${totals.total.toFixed(2)} para habilitar Cobrar.
            </p>
          )}
        </div>

        <div className="row" style={{ marginTop: 18, justifyContent: "flex-end" }}>
          <button className="btn" onClick={onClose} disabled={busy}>Cancelar</button>
          <button className="btn btn-primary" onClick={confirm} disabled={!canConfirm}>
            {busy ? "Cobrando..." : "Cobrar"}
          </button>
        </div>
      </div>
    </div>
  );
}
