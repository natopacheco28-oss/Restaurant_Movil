import { useState, useEffect } from "react";
import { buildPastaResult } from "../lib/pastaService";
import type { PastaResult } from "../lib/pastaService";
import { loadPastaConfig } from "../lib/pastaConfig";
import type { PastaConfig } from "../lib/pastaConfig";

export function PastaDialog({ open, onClose, onConfirm, cfg: cfgProp }: { open: boolean; onClose: () => void; onConfirm: (r: PastaResult) => void; cfg?: PastaConfig }) {
  const [cfg, setCfg] = useState<PastaConfig>(() => cfgProp || loadPastaConfig());
  useEffect(() => { if (cfgProp) setCfg(cfgProp); else if (open) setCfg(loadPastaConfig()); }, [cfgProp, open]);
  const PASTA_CATEGORIES = cfg.categories;
  const PASTA_EXTRAS = cfg.extras;
  const PASTA_BASE_PRICE = cfg.basePrice;
  const [selected, setSelected] = useState<Record<string, string[]>>({});
  const [extraIds, setExtraIds] = useState<string[]>([]);
  const [customExtras, setCustomExtras] = useState<{ name: string; price: number }[]>([]);
  const [customName, setCustomName] = useState("");
  const [customPrice, setCustomPrice] = useState("");
  const [note, setNote] = useState("");

  if (!open) return null;

  const toggle = (catId: string, optId: string, multi: boolean, max: number) => {
    setSelected(prev => {
      const cur = prev[catId] || [];
      if (multi) {
        if (cur.includes(optId)) return { ...prev, [catId]: cur.filter(x => x !== optId) };
        if (max > 0 && cur.length >= max) return prev;
        return { ...prev, [catId]: [...cur, optId] };
      }
      return { ...prev, [catId]: cur.includes(optId) ? [] : [optId] };
    });
  };

  const toggleExtra = (id: string) => {
    setExtraIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  };

  const addCustomExtra = () => {
    const name = customName.trim();
    const price = parseFloat(customPrice) || 0;
    if (!name) return;
    setCustomExtras(prev => [...prev, { name, price }]);
    setCustomName(""); setCustomPrice("");
  };

  const removeCustomExtra = (i: number) => setCustomExtras(prev => prev.filter((_, idx) => idx !== i));

  const handleConfirm = () => {
    const r = buildPastaResult(selected, extraIds, customExtras, note, cfg);
    onConfirm(r);
    // reset
    setSelected({}); setExtraIds([]); setCustomExtras([]); setNote("");
    onClose();
  };

  const handleCancel = () => {
    setSelected({}); setExtraIds([]); setCustomExtras([]); setNote("");
    onClose();
  };

  const extraTotal = extraIds.reduce((s, id) => s + (PASTA_EXTRAS.find(e => e.id === id)?.price || 0), 0)
    + customExtras.reduce((s, e) => s + e.price, 0);
  const unitPrice = PASTA_BASE_PRICE + extraTotal;

  return (
    <div className="modal-overlay" onClick={handleCancel}>
      <div className="modal-card" onClick={e => e.stopPropagation()} style={{ maxWidth: 720, maxHeight: "90vh", overflow: "auto" }}>
        <div className="row" style={{ justifyContent: "space-between", marginBottom: 12 }}>
          <h2 className="title" style={{ margin: 0 }}>Arma tu pasta</h2>
          <button className="btn btn-ghost btn-sm" onClick={handleCancel}>✕</button>
        </div>
        <p className="muted" style={{ marginBottom: 16 }}>Precio base ${PASTA_BASE_PRICE.toFixed(2)}. Los ingredientes no tienen costo adicional; los opcionales sí.</p>

        <div className="grid grid-2" style={{ gap: 12 }}>
          {PASTA_CATEGORIES.map(cat => (
            <div key={cat.id} className="card-flat" style={{ padding: 12 }}>
              <div className="row" style={{ justifyContent: "space-between", marginBottom: 8 }}>
                <strong>{cat.label}</strong>
                <span className="muted" style={{ fontSize: "0.75rem" }}>{cat.multi ? "Varios" : "Uno"}</span>
              </div>
              <div className="col" style={{ gap: 6 }}>
                {cat.options.map(opt => {
                  const isSel = (selected[cat.id] || []).includes(opt.id);
                  return (
                    <label key={opt.id} className="row" style={{ gap: 8, cursor: "pointer", padding: "4px 0" }}>
                      <input type={cat.multi ? "checkbox" : "radio"} name={cat.id} checked={isSel}
                        onChange={() => toggle(cat.id, opt.id, cat.multi, cat.max)} />
                      <span>{opt.label}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        <div className="card-flat" style={{ padding: 12, marginTop: 12 }}>
          <strong>Opcional con costo adicional</strong>
          <div className="grid grid-3" style={{ gap: 8, marginTop: 8 }}>
            {PASTA_EXTRAS.map(e => (
              <label key={e.id} className="row" style={{ gap: 8, cursor: "pointer" }}>
                <input type="checkbox" checked={extraIds.includes(e.id)} onChange={() => toggleExtra(e.id)} />
                <span>{e.label} <span className="muted">(+${e.price})</span></span>
              </label>
            ))}
          </div>
          <div className="row" style={{ gap: 8, marginTop: 10, flexWrap: "wrap" }}>
            <input className="input" style={{ flex: 1, minWidth: 120 }} placeholder="Extra personalizado" value={customName} onChange={e => setCustomName(e.target.value)} />
            <input className="input" style={{ width: 90 }} type="number" placeholder="Precio" value={customPrice} onChange={e => setCustomPrice(e.target.value)} />
            <button className="btn btn-sm" onClick={addCustomExtra}>Agregar</button>
          </div>
          {customExtras.length > 0 && (
            <div className="col" style={{ gap: 4, marginTop: 8 }}>
              {customExtras.map((c, i) => (
                <div key={i} className="row" style={{ justifyContent: "space-between" }}>
                  <span>{c.name} (+${c.price})</span>
                  <button className="btn btn-ghost btn-sm" onClick={() => removeCustomExtra(i)}>✕</button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div style={{ marginTop: 12 }}>
          <label className="label">Nota para cocina</label>
          <textarea className="input" rows={2} value={note} onChange={e => setNote(e.target.value)} placeholder="Instrucciones especiales..." />
        </div>

        <div className="row" style={{ justifyContent: "space-between", marginTop: 16, alignItems: "center" }}>
          <strong>Total: ${unitPrice.toFixed(2)}</strong>
          <div className="row" style={{ gap: 8 }}>
            <button className="btn" onClick={handleCancel}>Cancelar</button>
            <button className="btn btn-primary" onClick={handleConfirm}>Agregar al carrito</button>
          </div>
        </div>
      </div>
    </div>
  );
}