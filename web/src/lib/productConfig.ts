export interface ProductRecipeItem { inventoryId: string; qty: number; }
export interface Product { name: string; price: number; icon: string; recipe?: ProductRecipeItem[]; }

const KEY = "rp_products";
const DEFAULT_PRODUCTS: Product[] = [
  { name: "Hamburguesa", price: 10.0, icon: "🍔" },
  { name: "Refresco", price: 3.5, icon: "🥤" },
  { name: "Pizza", price: 12.0, icon: "🍕" },
  { name: "Ensalada", price: 7.0, icon: "🥗" },
  { name: "Café", price: 2.5, icon: "☕" },
  { name: "Postre", price: 5.0, icon: "🍰" },
  { name: "Tacos", price: 8.0, icon: "🌮" },
  { name: "Sopa", price: 6.0, icon: "🍲" },
  { name: "Arma tu pasta", price: 95.0, icon: "🍝" },
];

export function loadProducts(): Product[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length) return parsed as Product[];
    }
  } catch { /* ignore */ }
  return DEFAULT_PRODUCTS.map(p => ({ ...p }));
}

export function saveProducts(p: Product[]) {
  localStorage.setItem(KEY, JSON.stringify(p));
}

export function resetProducts() {
  localStorage.removeItem(KEY);
}

export { DEFAULT_PRODUCTS };