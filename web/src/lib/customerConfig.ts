export interface Customer {
  id: string;
  name: string;
  phone: string;
  address?: string;
  notes?: string;
}

const KEY = "rp_customers";

export function loadCustomers(): Customer[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.filter(c => c && typeof c.name === "string");
    }
  } catch { /* ignore */ }
  return [];
}

export function saveCustomers(list: Customer[]) {
  localStorage.setItem(KEY, JSON.stringify(list));
}

export function newCustomer(name: string, phone: string, address = "", notes = ""): Customer {
  return {
    id: "cli-" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36),
    name: name.trim(),
    phone: phone.trim(),
    address: address.trim(),
    notes: notes.trim(),
  };
}

export const DEMO_CUSTOMERS: Customer[] = [
  { id: "cli-demo-1", name: "María López", phone: "986 110 7921", address: "Av. Principal 123", notes: "Cliente frecuente" },
  { id: "cli-demo-2", name: "Juan Pérez", phone: "986 000 1122", address: "Calle Los Olivos 45" },
  { id: "cli-demo-3", name: "Ana Torres", phone: "986 555 7788", address: "", notes: "Recoge en mostrador" },
];
