// "Arma tu pasta" configurator — mirrors Restaurant Pro (Windows) pasta flow.
export interface PastaOption { id: string; label: string; }
export interface PastaCategory {
  id: string;
  label: string;
  multi: boolean;
  min: number;
  max: number; // 0 = unlimited
  options: PastaOption[];
}
export interface PastaExtra { id: string; label: string; price: number; }

export const PASTA_BASE_PRICE = 95.0;
export const PASTA_PRODUCT_NAME = "Arma tu pasta";

export const PASTA_CATEGORIES: PastaCategory[] = [
  { id: "proteinas", label: "Proteínas", multi: true, min: 0, max: 0, options: [
    { id: "pollo", label: "Pollo" }, { id: "tocino", label: "Tocino" }, { id: "jamon", label: "Jamón" },
    { id: "salchicha", label: "Salchicha" }, { id: "camaron", label: "Camarón" },
  ]},
  { id: "vegetales", label: "Vegetales", multi: true, min: 0, max: 0, options: [
    { id: "cebolla", label: "Cebolla" }, { id: "pimiento", label: "Pimiento" }, { id: "champignon", label: "Champiñón" },
    { id: "tomate", label: "Tomate" }, { id: "brocoli", label: "Brócoli" },
  ]},
  { id: "salsas", label: "Salsas", multi: false, min: 0, max: 1, options: [
    { id: "alfredo", label: "Alfredo" }, { id: "marinara", label: "Marinara" }, { id: "pesto", label: "Pesto" },
    { id: "bolonesa", label: "Boloñesa" },
  ]},
  { id: "quesos", label: "Quesos", multi: true, min: 0, max: 0, options: [
    { id: "parmesano", label: "Parmesano" }, { id: "mozzarella", label: "Mozzarella" }, { id: "cheddar", label: "Cheddar" },
  ]},
  { id: "aderezos", label: "Aderezos", multi: true, min: 0, max: 0, options: [
    { id: "aceite", label: "Aceite de oliva" }, { id: "mantequilla", label: "Mantequilla" }, { id: "crema", label: "Crema" },
  ]},
  { id: "sazonadores", label: "Sazonadores", multi: true, min: 0, max: 0, options: [
    { id: "sal", label: "Sal" }, { id: "pimienta", label: "Pimienta" }, { id: "oregano", label: "Orégano" }, { id: "albahaca", label: "Albahaca" },
  ]},
];

export const PASTA_EXTRAS: PastaExtra[] = [
  { id: "camaron", label: "Camarones", price: 45 },
  { id: "queso_extra", label: "Extra de queso", price: 15 },
  { id: "tocino_extra", label: "Tocino extra", price: 12 },
];

export interface PastaSelection {
  categoryId: string;
  optionId: string;
  label: string;
}

export interface PastaResult {
  modifiers: { group: string; option: string }[];
  modifierRecord: Record<string, string | string[]>;
  extras: { label: string; price: number }[];
  note: string;
  unitPrice: number;
}

export function buildPastaResult(
  selected: Record<string, string[]>,
  extraIds: string[],
  customExtras: { name: string; price: number }[],
  note: string,
  cfg?: { basePrice: number; categories: PastaCategory[]; extras: PastaExtra[] }
): PastaResult {
  const CATS = cfg?.categories ?? PASTA_CATEGORIES;
  const EXTRAS = cfg?.extras ?? PASTA_EXTRAS;
  const BASE = cfg?.basePrice ?? PASTA_BASE_PRICE;
  const modifiers: { group: string; option: string }[] = [];
  const modifierRecord: Record<string, string | string[]> = {};
  for (const cat of CATS) {
    const ids = selected[cat.id] || [];
    const labels = ids.map(id => cat.options.find(o => o.id === id)?.label).filter(Boolean) as string[];
    if (labels.length === 0) continue;
    modifiers.push(...labels.map(l => ({ group: cat.label, option: l })));
    modifierRecord[cat.label] = cat.multi ? labels : labels[0];
  }
  const extras: { label: string; price: number }[] = [];
  for (const id of extraIds) {
    const e = EXTRAS.find(x => x.id === id);
    if (e) extras.push({ label: e.label, price: e.price });
  }
  for (const c of customExtras) {
    if (c.name.trim()) extras.push({ label: c.name.trim(), price: c.price || 0 });
  }
  const extraTotal = extras.reduce((s, e) => s + e.price, 0);
  if (extras.length) {
    modifiers.push(...extras.map(e => ({ group: "Opcionales", option: e.label + (e.price ? ` +$${e.price}` : "") })));
    modifierRecord["Opcionales"] = extras.map(e => e.label);
  }
  const unitPrice = Math.round((BASE + extraTotal) * 100) / 100;
  return { modifiers, modifierRecord, extras, note: note.trim(), unitPrice };
}