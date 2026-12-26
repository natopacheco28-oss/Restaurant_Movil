export interface InventoryItem {
  id: string;
  name: string;
  qty: number;
  unit: string;
  minStock: number;
}

const KEY = "rp_inventory";

export function loadInventory(): InventoryItem[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.filter(i => i && typeof i.name === "string");
    }
  } catch { /* ignore */ }
  return [];
}

export function saveInventory(items: InventoryItem[]) {
  localStorage.setItem(KEY, JSON.stringify(items));
}

export function newInventoryItem(name: string, qty: number, unit: string, minStock: number): InventoryItem {
  return {
    id: "inv-" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36),
    name: name.trim(),
    qty: Number.isFinite(qty) ? qty : 0,
    unit: unit.trim() || "pza",
    minStock: Number.isFinite(minStock) ? minStock : 0,
  };
}

export const DEMO_INVENTORY: InventoryItem[] = [
  { id: "inv-demo-1", name: "Carne de res (kg)", qty: 12, unit: "kg", minStock: 3 },
  { id: "inv-demo-2", name: "Pasta seca (kg)", qty: 8, unit: "kg", minStock: 2 },
  { id: "inv-demo-3", name: "Queso mozzarella (kg)", qty: 5, unit: "kg", minStock: 1 },
  { id: "inv-demo-4", name: "Refresco lata", qty: 48, unit: "pza", minStock: 12 },
  { id: "inv-demo-5", name: "Pan para hamburguesa", qty: 30, unit: "pza", minStock: 10 },
];
