import { saveProducts, type Product } from "./productConfig";
import { saveTables, type AddTableResult } from "./tableConfig";
import { saveInventory, DEMO_INVENTORY } from "./inventoryConfig";
import { saveCustomers, DEMO_CUSTOMERS } from "./customerConfig";
import { defaultPastaConfig, savePastaConfig } from "./pastaConfig";
import type { TableInfo } from "../types/lanSync";

export const DEMO_PRODUCTS: Product[] = [
  { name: "Hamburguesa clásica", price: 10.0, icon: "🍔" },
  { name: "Hamburguesa doble", price: 13.5, icon: "🍔" },
  { name: "Pizza familiar", price: 18.0, icon: "🍕" },
  { name: "Pizza personal", price: 9.0, icon: "🍕" },
  { name: "Tacos al pastor (3)", price: 8.5, icon: "🌮" },
  { name: "Ensalada César", price: 7.5, icon: "🥗" },
  { name: "Arma tu pasta", price: 95.0, icon: "🍝" },
  { name: "Refresco", price: 3.5, icon: "🥤" },
  { name: "Café americano", price: 2.5, icon: "☕" },
  { name: "Postre de la casa", price: 5.0, icon: "🍰" },
  { name: "Alitas BBQ", price: 9.5, icon: "🍗" },
  { name: "Sopa del día", price: 6.0, icon: "🍲" },
];

export const DEMO_TABLES: TableInfo[] = [
  { id: "mesa-1", name: "Mesa 1" },
  { id: "mesa-2", name: "Mesa 2" },
  { id: "mesa-3", name: "Mesa 3" },
  { id: "mesa-4", name: "Mesa 4" },
  { id: "mesa-5", name: "Mesa 5" },
  { id: "mesa-6", name: "Mesa 6" },
  { id: "mesa-terraza", name: "Terraza" },
];

/** Seeds demo data (products, tables, inventory, customers, pasta config). */
export function applyDemoData() {
  saveProducts(DEMO_PRODUCTS.map(p => ({ ...p })));
  saveTables(DEMO_TABLES.map(t => ({ ...t })));
  saveInventory(DEMO_INVENTORY.map(i => ({ ...i })));
  saveCustomers(DEMO_CUSTOMERS.map(c => ({ ...c })));
  savePastaConfig(defaultPastaConfig());
}

export type { AddTableResult };
