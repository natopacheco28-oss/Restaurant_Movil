import { useState } from "react";
import type { PastaConfig } from "../lib/pastaConfig";

export function PastaConfigDialog({ open, cfg, onClose, onSave }: {
  open: boolean;
  cfg: PastaConfig;
  onClose: () => void;
  onSave: (c: PastaConfig) => void;
}) {
  const [draft, setDraft] = useState<PastaConfig>(() => JSON.parse(JSON.stringify(cfg)));
  const [newCatLabel, setNewCatLabel] = useState("");
  const [newOpt, setNewOpt] = useState<Record<string, string>>({});
  const [newExtraName, setNewExtraName] = useState("");
  const [newExtraPrice, setNewExtraPrice] = useState("");

  if (!open) return null;

  const updateBase = (v: string) => setDraft(d => ({ ...d, basePrice: parseFloat(v) || 0 }));

  const addCategory = () => {
    const label = newCatLabel.trim();
    if (!label) return;
    const id = label.toLowerCase().replace(/[^a-z0-9]+/g, "_") + "_" + Date.now().toString(36);
    setDraft(d => ({ ...d, categories: [...d.categories, { id, label, multi: true, min: 0, max: 0, options: [] }] }));
    setNewCatLabel("");
  };

  const removeCategory = (id: string) => setDraft(d => ({ ...d, categories: d.categories.filter(c => c.id !== id) }));

  const toggleMulti = (id: string) => setDraft(d => ({ ...d, categories: d.categories.map(c => c.id === id ? { ...c, multi: !c.multi } : c) }));

  const addOption = (catId: string) => {
    const label = (newOpt[catId] || "").trim();
    if (!label) return;
    const id = label.toLowerCase().replace(/[^a-z0-9]+/g, "_") + "_" + Date.now().toString(36);
    setDraft(d => ({ ...d, categories: d.categories.map(c => c.id === catId ? { ...c, options: [...c.options, { id, label }] } : c) }));
    setNewOpt(prev => ({ ...prev, [catId]: "" }));
  };

  const removeOption = (catId: string, optId: string) => setDraft(d => ({ ...d, categories: d.categories.map(c => c.id === catId ? { ...c, options: c.options.filter(o => o.id !== optId) } : c) }));

  const addExtra = () => {
    const name = newExtraName.trim();
    const price = parseFloat(newExtraPrice) || 0;
    if (!name) return;
    const id = name.toLowerCase().replace(/[^a-z0-9]+/g, "_") + "_" + Date.now().toString(36);
    setDraft(d => ({ ...d, extras: [...d.extras, { id, label: name, price }] }));
    setNewExtraName(""); setNewExtraPrice("");
  };

  const removeExtra = (id: string) => setDraft(d => ({ ...d, extras: d.extras.filter(e => e.id !== id) }));

  const updateExtraPrice = (id: string, v: string) => setDraft(d => ({ ...d, extras: d.extras.map(e => e.id === id ? { ...e, price: parseFloat(v) || 0 } : e) }));

  const updateExtraLabel = (id: string, v: string) => setDraft(d => ({ ...d, extras: d.extras.map(e => e.id === id ? { ...e, label: v } : e) }));

  const updateCatLabel = (id: string, v: string) => setDraft(d => ({ ...d, categories: d.categories.map(c => c.id === id ? { ...c, label: v } : c) }));

  const updateOptLabel = (catId: string, optId: string, v: string) => setDraft(d => ({ ...d, categories: d.categories.map(c => c.id === catId ? { ...c, options: c.options.map(o => o.id === optId ? { ...o, label: v } : o) } : c) }));

  const handleSave = () => { onSave(draft); };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-card" onClick={e => e.stopPropagation()} style={{ maxWidth: 760, maxHeight: "90vh", overflow: "auto" }}>
        <div className="row" style={{ justifyContent: "space-between", marginBottom: 12 }}>
          <h2 className="title" style={{ margin: 0 }}>Configurar Arma tu pasta</h2>
          <button className="btn btn-ghost btn-sm" onClick={onClose}>✕</button>
        </div>

        <div className="card-flat" style={{ padding: 12, marginBottom: 12 }}>
          <label className="label">Precio base (pesos)</label>
          <input className="input" type="number" value={draft.basePrice} onChange={e => updateBase(e.target.value)} />
        </div>

        <h3 className="title" style={{ fontSize: "1.05rem" }}>Categorías e ingredientes</h3>
        {draft.categories.map(cat => (
          <div key={cat.id} className="card-flat" style={{ padding: 12, marginBottom: 10 }}>
            <div className="row" style={{ justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
              <input className="input" style={{ flex: 1, minWidth: 120 }} value={cat.label} onChange={e => updateCatLabel(cat.id, e.target.value)} />
              <label className="row" style={{ gap: 6, cursor: "pointer" }}>
                <input type="checkbox" checked={cat.multi} onChange={() => toggleMulti(cat.id)} />
                <span className="muted" style={{ fontSize: "0.8rem" }}>Multi</span>
              </label>
              <button className="btn btn-ghost btn-sm" onClick={() => removeCategory(cat.id)}>Eliminar categoría</button>
            </div>
            <div className="col" style={{ gap: 4, marginTop: 8 }}>
              {cat.options.map(opt => (
                <div key={opt.id} className="row" style={{ gap: 8 }}>
                  <input className="input" style={{ flex: 1 }} value={opt.label} onChange={e => updateOptLabel(cat.id, opt.id, e.target.value)} />
                  <button className="btn btn-ghost btn-sm" onClick={() => removeOption(cat.id, opt.id)}>✕</button>
                </div>
              ))}
              <div className="row" style={{ gap: 8, marginTop: 4 }}>
                <input className="input" style={{ flex: 1 }} placeholder="Nuevo ingrediente" value={newOpt[cat.id] || ""} onChange={e => setNewOpt(prev => ({ ...prev, [cat.id]: e.target.value }))} />
                <button className="btn btn-sm" onClick={() => addOption(cat.id)}>Agregar</button>
              </div>
            </div>
          </div>
        ))}
        <div className="row" style={{ gap: 8, marginBottom: 16 }}>
          <input className="input" style={{ flex: 1 }} placeholder="Nueva categoría" value={newCatLabel} onChange={e => setNewCatLabel(e.target.value)} />
          <button className="btn btn-sm" onClick={addCategory}>Agregar categoría</button>
        </div>

        <h3 className="title" style={{ fontSize: "1.05rem" }}>Opcionales con costo extra</h3>
        {draft.extras.map(e => (
          <div key={e.id} className="row" style={{ gap: 8, marginBottom: 6 }}>
            <input className="input" style={{ flex: 1 }} value={e.label} onChange={ev => updateExtraLabel(e.id, ev.target.value)} />
            <input className="input" style={{ width: 90 }} type="number" value={e.price} onChange={ev => updateExtraPrice(e.id, ev.target.value)} />
            <button className="btn btn-ghost btn-sm" onClick={() => removeExtra(e.id)}>✕</button>
          </div>
        ))}
        <div className="row" style={{ gap: 8, marginBottom: 16 }}>
          <input className="input" style={{ flex: 1 }} placeholder="Nombre del extra" value={newExtraName} onChange={e => setNewExtraName(e.target.value)} />
          <input className="input" style={{ width: 90 }} type="number" placeholder="Precio" value={newExtraPrice} onChange={e => setNewExtraPrice(e.target.value)} />
          <button className="btn btn-sm" onClick={addExtra}>Agregar</button>
        </div>

        <div className="row" style={{ justifyContent: "flex-end", gap: 8 }}>
          <button className="btn" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary" onClick={handleSave}>Guardar</button>
        </div>
      </div>
    </div>
  );
}