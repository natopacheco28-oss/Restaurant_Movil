import { createContext, useContext, useState, useCallback, useRef, useEffect } from "react";
import type { ReactNode } from "react";
import type { LanConfig, LanOrder, LanEvent, KdsStatus, CatalogPayload, TableInfo, Sale } from "../types/lanSync";
import { LanClient } from "../services/lanClient";
import { LanServer } from "../services/lanServerBridge";
import { loadProducts, saveProducts } from "../lib/productConfig";
import type { Product } from "../lib/productConfig";
import { loadInventory, saveInventory } from "../lib/inventoryConfig";
import { loadPastaConfig, savePastaConfig } from "../lib/pastaConfig";
import type { PastaConfig } from "../lib/pastaConfig";
import { loadTables, saveTables, normalizeTables } from "../lib/tableConfig";

interface Ctx {
  config: LanConfig;
  status: string;
  searching: boolean;
  orders: LanOrder[];
  sales: Sale[];
  products: Product[];
  pastaConfig: PastaConfig;
  tables: TableInfo[];
  publishCatalog: () => void;
  updateTables: (tables: TableInfo[]) => void;
  createOrder: (o: LanOrder) => void;
  updateStatus: (orderId: string, status: KdsStatus) => void;
  closeTable: (tableId: string) => void;
  closeTableAccount: (tableId: string) => void;
  payOrders: (sale: Sale) => void;
  resetRole: () => void;
}

const LanCtx = createContext<Ctx | null>(null);

export function LanProvider({ config, onResetRole, onConfigUpdate, children }: { config: LanConfig; onResetRole: () => void; onConfigUpdate?: (c: LanConfig) => void; children: ReactNode }) {
  const [status, setStatus] = useState("");
  const [searching, setSearching] = useState(false);
  const [orders, setOrders] = useState<LanOrder[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [products, setProducts] = useState<Product[]>(() => loadProducts());
  const [pastaConfig, setPastaConfig] = useState<PastaConfig>(() => loadPastaConfig());
  const [tables, setTables] = useState<TableInfo[]>(() => loadTables());
  const clientRef = useRef<LanClient | null>(null);

  const applyCatalog = useCallback((cat: CatalogPayload | undefined | null) => {
    if (!cat) return;
    if (Array.isArray(cat.products) && cat.products.length) {
      const prods = cat.products.filter(p => p && typeof p.name === "string").map(p => ({ name: p.name, price: Number(p.price) || 0, icon: p.icon || "🍽️" }));
      if (prods.length) { saveProducts(prods); setProducts(prods); }
    }
    const pc = cat.pastaConfig as PastaConfig | undefined;
    if (pc && typeof pc.basePrice === "number" && Array.isArray(pc.categories) && Array.isArray(pc.extras)) {
      savePastaConfig(pc); setPastaConfig(pc);
    }
    if (Array.isArray(cat.tables)) {
      const ts = normalizeTables(cat.tables);
      saveTables(ts);
      setTables(ts);
    }
  }, []);

  const applySnapshot = useCallback((payload: { orders?: LanOrder[]; sales?: Sale[]; catalog?: CatalogPayload }) => {
    if (!payload) return;
    setOrders(payload.orders || []);
    setSales(payload.sales || []);
    applyCatalog(payload.catalog as CatalogPayload | undefined);
  }, [applyCatalog]);

  const applyEvent = useCallback((ev: LanEvent) => {
    if (ev.type === "SNAPSHOT") {
      applySnapshot(ev.payload);
    } else if (ev.type === "CATALOG_UPDATED") {
      applyCatalog(ev.payload as CatalogPayload);
    } else if (ev.type === "ORDER_CREATED") {
      setOrders(prev => prev.some(o => o.orderId === ev.payload.orderId) ? prev : [...prev, ev.payload]);
    } else if (ev.type === "KDS_STATUS_CHANGED") {
      setOrders(prev => prev.map(o => o.orderId === ev.payload.orderId ? { ...o, status: ev.payload.status, updatedAt: ev.payload.updatedAt } : o));
    } else if (ev.type === "TABLE_ACCOUNT_CLOSED") {
      const ids = new Set(ev.payload.orderIds || []);
      const removed = new Set(ev.payload.removedOrderIds || []);
      const merged = ev.payload.mergedOrder;
      setOrders(prev => {
        let next = prev.filter(o => !removed.has(o.orderId));
        if (merged) {
          const idx = next.findIndex(o => o.orderId === merged.orderId);
          if (idx >= 0) next[idx] = { ...next[idx], ...merged };
          else next = [...next, merged];
        }
        return next.map(o => (ids.has(o.orderId) || o.tableId === ev.payload.tableId) ? { ...o, accountClosed: true, accountClosedAt: ev.payload.closedAt } : o);
      });
    } else if (ev.type === "SALE_CREATED") {
      const ids = new Set(ev.payload.orderIds || []);
      const chargedAt = ev.payload.sale?.createdAt || Date.now();
      setOrders(prev => prev.map(o => ids.has(o.orderId) ? { ...o, charged: true, chargedAt } : o));
      setSales(prev => prev.some(s => s.saleId === ev.payload.sale.saleId) ? prev : [ev.payload.sale, ...prev]);
    } else if (ev.type === "TABLE_CLOSED") {
      setOrders(prev => prev.filter(o => o.tableId !== ev.payload.tableId));
    }
  }, [applyCatalog, applySnapshot]);

  const isCaja = config.role === "CAJA";

  const publishCatalog = useCallback(() => {
    if (!isCaja) return;
    const payload: CatalogPayload = { products: loadProducts(), pastaConfig: loadPastaConfig(), tables: loadTables() };
    const post = async (): Promise<boolean> => {
      try {
        const res = await fetch(`http://127.0.0.1:${config.port}/catalog`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        return res.ok;
      } catch { return false; }
    };
    post().then(ok => {
      if (ok) return;
      // The service may still be starting; retry shortly.
      window.setTimeout(() => {
        post().then(ok2 => {
          if (!ok2) window.setTimeout(() => { post().catch(() => {}); }, 1200);
        });
      }, 400);
    });
  }, [isCaja, config.port]);

  useEffect(() => {
    let cancelled = false;
    const subs: { remove: () => Promise<void> }[] = [];
    let onVisibility: (() => void) | null = null;
    let onOnline: (() => void) | null = null;

    const addSub = async (eventName: any, fn: (data: any) => void) => {
      const sub = await LanServer.addListener(eventName, (data) => { if (!cancelled) fn(data); });
      if (cancelled) sub.remove().catch(() => {});
      else subs.push(sub);
    };

    if (isCaja) {
      setStatus("RECONNECTING");
      LanServer.startServer({ port: config.port, pairingToken: config.pairingToken }).then(async (r) => {
        if (cancelled) return;
        if (r?.ok) {
          const updated = { ...config, hostIp: r.ip || config.hostIp, port: r.port || config.port };
          onConfigUpdate?.(updated);
          setStatus("CONNECTED");
          publishCatalog();
          // Load current state from the server (orders, sales, catalog).
          try {
            const snap = await fetch(`http://127.0.0.1:${config.port}/snapshot`);
            if (snap.ok && !cancelled) applySnapshot(await snap.json());
          } catch { /* ignore */ }
          await addSub("orderReceived", (o: LanOrder) => {
            setOrders(prev => prev.some(x => x.orderId === o.orderId) ? prev : [...prev, o]);
            // Descontar insumos del inventario de caja según la receta de cada producto.
            try {
              const prods = loadProducts();
              const current = loadInventory();
              let next = [...current];
              let changed = false;
              for (const it of o.items || []) {
                const prod = prods.find(p => p.name === it.name);
                if (!prod?.recipe) continue;
                for (const r of prod.recipe) {
                  const idx = next.findIndex(i => i.id === r.inventoryId);
                  if (idx >= 0) {
                    next[idx] = { ...next[idx], qty: Math.max(0, Math.round((next[idx].qty - r.qty * it.qty) * 100) / 100) };
                    changed = true;
                  }
                }
              }
              if (changed) saveInventory(next);
            } catch { /* ignore */ }
          });
          await addSub("kdsStatusUpdated", (data: { orderId: string; status: KdsStatus; updatedAt: number }) => {
            setOrders(prev => prev.map(o => o.orderId === data.orderId ? { ...o, status: data.status, updatedAt: data.updatedAt } : o));
          });
          await addSub("snapshotReceived", (payload: any) => applySnapshot(payload));
          await addSub("tableAccountClosed", (data: { tableId: string; orderIds: string[]; closedAt: number; removedOrderIds?: string[]; mergedOrder?: LanOrder }) => {
            const ids = new Set(data.orderIds || []);
            const removed = new Set(data.removedOrderIds || []);
            const merged = data.mergedOrder;
            setOrders(prev => {
              let next = prev.filter(o => !removed.has(o.orderId));
              if (merged) {
                const idx = next.findIndex(o => o.orderId === merged.orderId);
                if (idx >= 0) next[idx] = { ...next[idx], ...merged };
                else next = [...next, merged];
              }
              return next.map(o => (ids.has(o.orderId) || o.tableId === data.tableId) ? { ...o, accountClosed: true, accountClosedAt: data.closedAt } : o);
            });
          });
          await addSub("saleCreated", (data: { sale: Sale; orderIds: string[] }) => {
            const ids = new Set(data.orderIds || []);
            const chargedAt = data.sale?.createdAt || Date.now();
            setOrders(prev => prev.map(o => ids.has(o.orderId) ? { ...o, charged: true, chargedAt } : o));
            setSales(prev => prev.some(s => s.saleId === data.sale.saleId) ? prev : [data.sale, ...prev]);
          });
        } else {
          setStatus("DISCONNECTED");
        }
      }).catch(() => {
        if (!cancelled) setStatus("DISCONNECTED");
      });
    } else if (config.hostIp) {
      const discover = async (): Promise<{ hostIp: string; port: number } | null> => {
        try {
          const res = await LanServer.discoverServer({ timeoutMs: 3000 });
          if (res?.ok && res.ip) return { hostIp: res.ip, port: res.port || config.port };
        } catch { /* ignore */ }
        return null;
      };
      const c = new LanClient(config, applyEvent, setStatus, {
        discover,
        onAddressChange: (hostIp, port) => onConfigUpdate?.({ ...config, hostIp, port }),
        onDiscovering: setSearching,
      });
      clientRef.current = c;
      c.connect();
      onVisibility = () => { if (!document.hidden) c.ensureConnected(); };
      onOnline = () => c.ensureConnected();
      document.addEventListener("visibilitychange", onVisibility);
      window.addEventListener("online", onOnline);
    } else {
      setStatus("DISCONNECTED");
    }

    return () => {
      cancelled = true;
      subs.forEach(s => s.remove().catch(() => {}));
      if (onVisibility) document.removeEventListener("visibilitychange", onVisibility);
      if (onOnline) window.removeEventListener("online", onOnline);
      clientRef.current?.disconnect();
      clientRef.current = null;
      if (isCaja) LanServer.stopServer().catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const updateTables = useCallback((next: TableInfo[]) => {
    const clean = normalizeTables(next);
    saveTables(clean);
    setTables(clean);
    if (isCaja) publishCatalog();
  }, [isCaja, publishCatalog]);

  const createOrder = useCallback((o: LanOrder) => {
    setOrders(prev => prev.some(x => x.orderId === o.orderId) ? prev : [...prev, o]);
    if (isCaja) {
      fetch(`http://127.0.0.1:${config.port}/orders`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Event-Id': crypto.randomUUID() }, body: JSON.stringify(o) }).catch(() => {});
    } else {
      clientRef.current?.sendOrQueue({ eventId: crypto.randomUUID(), endpoint: "/orders", method: "POST", body: o });
    }
  }, [isCaja, config.port]);

  const updateStatus = useCallback((orderId: string, status: KdsStatus) => {
    const updatedAt = Date.now();
    setOrders(prev => prev.map(o => o.orderId === orderId ? { ...o, status, updatedAt } : o));
    if (isCaja) {
      fetch(`http://127.0.0.1:${config.port}/kds/${orderId}/status`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status, updatedAt }) }).catch(() => {});
    } else {
      clientRef.current?.sendOrQueue({ eventId: crypto.randomUUID(), endpoint: `/kds/${orderId}/status`, method: "PATCH", body: { status, updatedAt } });
    }
  }, [isCaja, config.port]);

  const closeTable = useCallback((tableId: string) => {
    const closedAt = Date.now();
    setOrders(prev => prev.filter(o => o.tableId !== tableId));
    if (isCaja) {
      fetch(`http://127.0.0.1:${config.port}/tables/${tableId}/checkout`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ closedAt }) }).catch(() => {});
    } else {
      clientRef.current?.sendOrQueue({ eventId: crypto.randomUUID(), endpoint: `/tables/${tableId}/checkout`, method: "POST", body: { closedAt } });
    }
  }, [isCaja, config.port]);

  // Waiter sends a table account to the cashier for payment (orders stay open until paid).
  // At close time all comandas of the table are merged into a single comanda.
  const closeTableAccount = useCallback((tableId: string) => {
    const closedAt = Date.now();
    const tableOrders = orders.filter(o => o.tableId === tableId);
    const orderIds = tableOrders.map(o => o.orderId);
    setOrders(prev => {
      const tos = prev.filter(o => o.tableId === tableId);
      if (tos.length <= 1) {
        return prev.map(o => o.tableId === tableId ? { ...o, accountClosed: true, accountClosedAt: closedAt } : o);
      }
      const sorted = [...tos].sort((a, b) => a.createdAt - b.createdAt);
      const rep = sorted[0];
      const merged: LanOrder = {
        ...rep,
        items: tos.flatMap(o => o.items),
        accountClosed: true,
        accountClosedAt: closedAt,
        status: sorted[sorted.length - 1].status,
        updatedAt: closedAt,
      };
      const removedIds = new Set(tos.slice(1).map(o => o.orderId));
      return prev.filter(o => !removedIds.has(o.orderId)).map(o => o.orderId === rep.orderId ? merged : o);
    });
    if (isCaja) {
      fetch(`http://127.0.0.1:${config.port}/tables/${tableId}/close-account`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ closedAt, orderIds }) }).catch(() => {});
    } else {
      clientRef.current?.sendOrQueue({ eventId: crypto.randomUUID(), endpoint: `/tables/${tableId}/close-account`, method: "POST", body: { closedAt, orderIds } });
    }
  }, [isCaja, config.port, orders]);

  const payOrders = useCallback((sale: Sale) => {
    const ids = new Set(sale.orderIds);
    const chargedAt = Date.now();
    setOrders(prev => prev.map(o => ids.has(o.orderId) ? { ...o, charged: true, chargedAt } : o));
    setSales(prev => prev.some(s => s.saleId === sale.saleId) ? prev : [sale, ...prev]);
    const body = { sale, orderIds: sale.orderIds };
    if (isCaja) {
      fetch(`http://127.0.0.1:${config.port}/pay`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => {});
    } else {
      clientRef.current?.sendOrQueue({ eventId: crypto.randomUUID(), endpoint: "/pay", method: "POST", body });
    }
  }, [isCaja, config.port]);

  const resetRole = useCallback(() => {
    clientRef.current?.disconnect();
    clientRef.current = null;
    if (isCaja) LanServer.stopServer().catch(() => {});
    onResetRole();
  }, [isCaja, onResetRole]);

  const value: Ctx = { config, status, searching, orders, sales, products, pastaConfig, tables, publishCatalog, updateTables, createOrder, updateStatus, closeTable, closeTableAccount, payOrders, resetRole };

  return <LanCtx.Provider value={value}>{children}</LanCtx.Provider>;
}

export function useLan() {
  const c = useContext(LanCtx);
  if (!c) throw new Error("useLan must be used within LanProvider");
  return c;
}
