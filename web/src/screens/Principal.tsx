import { useEffect, useMemo, useRef, useState } from "react";
import { Layout } from "../components/Layout";
import { changeCredentials } from "../lib/auth";
import type { User } from "../lib/auth";
import { useLan } from "../context/LanContext";
import type { LanOrder, KdsStatus, Sale, ServiceType, TableInfo } from "../types/lanSync";
import { statusLabel } from "../lib/orderStatus";
import type { CartItem } from "../types/cart";
import { PastaDialog } from "../components/PastaDialog";
import { PastaConfigDialog } from "../components/PastaConfigDialog";
import { PASTA_PRODUCT_NAME } from "../lib/pastaService";
import type { PastaResult } from "../lib/pastaService";
import { loadPastaConfig, savePastaConfig } from "../lib/pastaConfig";
import type { PastaConfig } from "../lib/pastaConfig";
import { exportBackup, importBackup } from "../lib/backup";
import {
  loadPrinterSettings, savePrinterSettings, listBluetoothPrinters, openBluetoothSettings,
  printTestTicket, printOrderTicket, printSaleTicket, type PrinterSettings, type PrinterDevice, type PaperWidth,
} from "../lib/printer";
import { useToast } from "../components/ui/Toast";
import { loadProducts, saveProducts } from "../lib/productConfig";
import type { Product, ProductRecipeItem } from "../lib/productConfig";
import { addTable } from "../lib/tableConfig";
import { loadTipConfig, saveTipConfig, loadLogo, saveLogo, readLogoFile, loadBusinessConfig, saveBusinessConfig, type BusinessConfig } from "../lib/settingsConfig";
import { loadInventory, saveInventory, newInventoryItem } from "../lib/inventoryConfig";
import type { InventoryItem } from "../lib/inventoryConfig";
import { loadCustomers, saveCustomers, newCustomer } from "../lib/customerConfig";
import type { Customer } from "../lib/customerConfig";
import { applyDemoData } from "../lib/demoData";
import { orderSubtotal, serviceLabel } from "../lib/checkout";
import { ChargeDialog } from "../components/ChargeDialog";
import { MasterKeyDialog } from "../components/MasterKeyDialog";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Button } from "@astryxdesign/core/Button";
import { Text } from "@astryxdesign/core/Text";
import { Card } from "@astryxdesign/core/Card";
import { Badge } from "@astryxdesign/core/Badge";

const STATUS_KEYS: KdsStatus[] = ["PENDIENTE", "RECIBIDO", "PREPARANDO", "LISTO"];

const TABS = [
  { id: "POS", label: "POS", icon: "🛒" },
  { id: "Domicilio", label: "A domicilio", icon: "🛵" },
  { id: "Comandas", label: "Comandas", icon: "🧾" },
  { id: "Cobros", label: "Cobros", icon: "💵" },
  { id: "Catalogo", label: "Catálogo", icon: "📋" },
  { id: "Inventario", label: "Inventario", icon: "📦" },
  { id: "Clientes", label: "Clientes", icon: "👥" },
  { id: "Ajustes", label: "Ajustes", icon: "⚙️" },
] as const;

type TabId = typeof TABS[number]["id"];
type SettingsTab = "principal" | "impresora" | "mesas" | "propina" | "respaldo" | "reportes" | "acerca";

const SETTINGS_TABS: { id: SettingsTab; label: string }[] = [
  { id: "principal", label: "Principal" },
  { id: "impresora", label: "Impresora" },
  { id: "mesas", label: "Mesas" },
  { id: "propina", label: "Propina" },
  { id: "respaldo", label: "Respaldo" },
  { id: "reportes", label: "Reportes" },
  { id: "acerca", label: "Acerca de" },
];

const fmtDate = (ts: number) => new Date(ts).toLocaleString("es-MX", { dateStyle: "short", timeStyle: "short" });
const isTableOrder = (o: LanOrder) => !!(o.tableId || o.serviceType === "MESA");

export function Principal({ user, onLogout, onPair, onResetRole, onUserUpdated }: { user: User; onLogout: () => void; onPair?: () => void; onResetRole?: () => void; onUserUpdated?: (u: User) => void }) {
  const { show } = useToast();
  const { orders, sales, createOrder, updateStatus, closeTable, payOrders, status, publishCatalog, tables, updateTables, config } = useLan();
  const [tab, setTab] = useState<TabId>("POS");
  const [settingsTab, setSettingsTab] = useState<SettingsTab>("principal");
  const [connectedClients, setConnectedClients] = useState<{ deviceId: string; role: string; deviceName?: string }[]>([]);
  const [dismissedNotifs, setDismissedNotifs] = useState<Set<string>>(() => {
    try {
      const raw = localStorage.getItem("rp_dismissed_notifs");
      if (raw) { const arr = JSON.parse(raw); if (Array.isArray(arr)) return new Set(arr); }
    } catch { /* ignore */ }
    return new Set();
  });
  const dismissNotif = (id: string) => {
    setDismissedNotifs(prev => {
      const next = new Set(prev);
      next.add(id);
      try { localStorage.setItem("rp_dismissed_notifs", JSON.stringify(Array.from(next))); } catch { /* ignore */ }
      return next;
    });
  };

  useEffect(() => {
    if (config.role !== "CAJA") return;
    let cancelled = false;
    const load = async () => {
      try {
        const res = await fetch(`http://127.0.0.1:${config.port}/clients`);
        if (res.ok && !cancelled) {
          const data = await res.json();
          setConnectedClients(Array.isArray(data.clients) ? data.clients : []);
        }
      } catch { /* ignore */ }
    };
    load();
    const timer = window.setInterval(load, 4000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [config.role, config.port]);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [destination, setDestination] = useState("mostrador");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerAddress, setCustomerAddress] = useState("");
  const selectedTable = useMemo(() => (destination.startsWith("mesa:") ? tables.find(t => t.id === destination.slice(5)) : undefined), [destination, tables]);
  const [pastaOpen, setPastaOpen] = useState(false);

  const [newTable, setNewTable] = useState("");
  const [masterOpen, setMasterOpen] = useState(false);
  const [masterPurpose, setMasterPurpose] = useState<"" | "creds" | "demo" | "reset">("");
  const [credOpen, setCredOpen] = useState(false);
  const [credKey, setCredKey] = useState("");
  const [credBusy, setCredBusy] = useState(false);
  const [newUsername, setNewUsername] = useState(user.username);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [printer, setPrinter] = useState<PrinterSettings>(() => loadPrinterSettings());
  const [printerDevices, setPrinterDevices] = useState<PrinterDevice[]>([]);
  const [printerBusy, setPrinterBusy] = useState(false);
  const [printerMsg, setPrinterMsg] = useState("");

  const [pastaCfg, setPastaCfg] = useState<PastaConfig>(() => loadPastaConfig());
  const [pastaEditorOpen, setPastaEditorOpen] = useState(false);
  const [logo, setLogo] = useState<string>(() => loadLogo());
  const bizInit = loadBusinessConfig();
  const [bizName, setBizName] = useState(bizInit.name);
  const [bizAddress, setBizAddress] = useState(bizInit.address);
  const [bizWhatsapp, setBizWhatsapp] = useState(bizInit.whatsapp);
  const [tipCfg, setTipCfg] = useState(() => loadTipConfig());
  const [tipPercentInput, setTipPercentInput] = useState(() => String(tipCfg.percent));
  const [backupMsg, setBackupMsg] = useState("");
  const backupFileRef = useRef<HTMLInputElement | null>(null);

  const [products, setProducts] = useState<Product[]>(() => loadProducts());
  const [prodName, setProdName] = useState("");
  const [prodRecipe, setProdRecipe] = useState<ProductRecipeItem[]>([]);
  const [recipeInvId, setRecipeInvId] = useState("");
  const [recipeQty, setRecipeQty] = useState("");
  const [prodPrice, setProdPrice] = useState("");
  const [prodIcon, setProdIcon] = useState("🍽️");
  const [editingProduct, setEditingProduct] = useState<string | null>(null);

  const [inventory, setInventory] = useState<InventoryItem[]>(() => loadInventory());
  const notifications = useMemo(() => inventory.filter(i => i.qty <= i.minStock).map(i => ({ id: i.id, title: "Stock bajo", message: `${i.name}: ${i.qty} ${i.unit} (mínimo ${i.minStock})`, onClick: () => setTab("Inventario") })).filter(n => !dismissedNotifs.has(n.id)), [inventory, dismissedNotifs]);
  const [invName, setInvName] = useState("");
  const [invQty, setInvQty] = useState("");
  const [invUnit, setInvUnit] = useState("pza");
  const [invMin, setInvMin] = useState("");

  const [customers, setCustomers] = useState<Customer[]>(() => loadCustomers());

  const [customerSuggestionsOpen, setCustomerSuggestionsOpen] = useState(false);
  const customerSuggestions = useMemo(() => {
    if (!customerName.trim()) return [];
    const q = customerName.trim().toLowerCase();
    return customers.filter(c => c.name.toLowerCase().includes(q) || (c.phone || "").toLowerCase().includes(q)).slice(0, 6);
  }, [customerName, customers]);

  // Estado para el gestor de pedidos a domicilio (pestaña "A domicilio")
  const [domCart, setDomCart] = useState<CartItem[]>([]);
  const [domCustomerName, setDomCustomerName] = useState("");
  const [domCustomerPhone, setDomCustomerPhone] = useState("");
  const [domCustomerAddress, setDomCustomerAddress] = useState("");
  const [domRepartidor, setDomRepartidor] = useState("");
  const [domCost, setDomCost] = useState("");
  const [domProduct, setDomProduct] = useState("");
  const [domQty, setDomQty] = useState("1");
  const [domSuggestionsOpen, setDomSuggestionsOpen] = useState(false);
  const domSuggestions = useMemo(() => {
    if (!domCustomerName.trim()) return [];
    const q = domCustomerName.trim().toLowerCase();
    return customers.filter(c => c.name.toLowerCase().includes(q) || (c.phone || "").toLowerCase().includes(q)).slice(0, 6);
  }, [domCustomerName, customers]);

  const [deliveryMeta, setDeliveryMeta] = useState<Record<string, { repartidor: string; cost: string }>>(() => {
    try {
      const raw = localStorage.getItem("rp_delivery_meta");
      if (raw) { const p = JSON.parse(raw); if (p && typeof p === "object") return p; }
    } catch { /* ignore */ }
    return {};
  });
  const saveDeliveryMeta = (m: Record<string, { repartidor: string; cost: string }>) => {
    try { localStorage.setItem("rp_delivery_meta", JSON.stringify(m)); } catch { /* ignore */ }
  };
  useEffect(() => { saveDeliveryMeta(deliveryMeta); }, [deliveryMeta]);
  const [cliName, setCliName] = useState("");
  const [cliPhone, setCliPhone] = useState("");
  const [cliAddress, setCliAddress] = useState("");
  const [cliNotes, setCliNotes] = useState("");

  const [reportRange, setReportRange] = useState<"today" | "all">("today");
  const [chargeTarget, setChargeTarget] = useState<{ orders: LanOrder[]; title: string } | null>(null);


  const priceOf = (p: Product) => p.name === PASTA_PRODUCT_NAME ? pastaCfg.basePrice : p.price;
  const add = (p: Product) => {
    if (p.name === PASTA_PRODUCT_NAME) { setPastaOpen(true); return; }
    setCart(c => [...c, { name: p.name, price: priceOf(p), qty: 1 }]);
  };
  const addPasta = (r: PastaResult) => {
    setCart(c => [...c, { name: PASTA_PRODUCT_NAME, price: r.unitPrice, qty: 1, modifiers: r.modifiers.map(m => ({ group: m.group, option: m.option })), note: r.note }]);
  };
  const remove = (i: number) => setCart(c => c.filter((_, idx) => idx !== i));
  const total = cart.reduce((s, p) => s + p.price * p.qty, 0);

  const sendOrder = () => {
    if (cart.length === 0) return;
    let serviceType: ServiceType = "MOSTRADOR";
    let tableId = "";
    let tableName = "";
    if (destination.startsWith("mesa:")) {
      if (!selectedTable) { show("Selecciona una mesa válida"); return; }
      serviceType = "MESA";
      tableId = selectedTable.id;
      tableName = selectedTable.name;
    } else if (destination === "llevar") {
      serviceType = "LLEVAR";
      tableName = "Para llevar";
    } else if (destination === "domicilio") {
      serviceType = "DOMICILIO";
      tableName = "A domicilio";
      if (!customerAddress.trim()) { show("Ingresa la dirección de entrega"); return; }
      if (!customerName.trim()) { show("Ingresa el nombre del cliente"); return; }
    } else {
      serviceType = "MOSTRADOR";
      tableName = customerName.trim() || "Mostrador";
    }
    const o: LanOrder = {
      orderId: crypto.randomUUID(),
      tableId,
      tableName,
      serviceType,
      customerName: (serviceType === "DOMICILIO" || serviceType === "LLEVAR" || serviceType === "MOSTRADOR") ? (customerName.trim() || undefined) : undefined,
      customerPhone: (serviceType === "DOMICILIO" || serviceType === "LLEVAR") ? (customerPhone.trim() || undefined) : undefined,
      customerAddress: serviceType === "DOMICILIO" ? customerAddress.trim() : undefined,
      createdByDeviceId: "caja",
      createdByName: user.username,
      items: cart.map((c, i) => ({
        itemId: String(i),
        productId: c.name,
        name: c.name,
        qty: c.qty,
        unitPrice: c.price,
        station: "cocina",
        notes: c.note,
        modifiers: c.modifiers ? c.modifiers.reduce((acc, m) => { (acc[m.group] = acc[m.group] || []).push(m.option); return acc; }, {} as Record<string, string[]>) : undefined,
      })),
      status: "PENDIENTE",
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    createOrder(o);
    {
      const currentInv = loadInventory();
      let nextInv = [...currentInv];
      let changed = false;
      for (const c of cart) {
        const prod = products.find(p => p.name === c.name);
        if (!prod?.recipe) continue;
        for (const r of prod.recipe) {
          const idx = nextInv.findIndex(i => i.id === r.inventoryId);
          if (idx >= 0) {
            nextInv[idx] = { ...nextInv[idx], qty: Math.max(0, Math.round((nextInv[idx].qty - r.qty * c.qty) * 100) / 100) };
            changed = true;
          }
        }
      }
      if (changed) {
        saveInventory(nextInv);
        setInventory(nextInv);
        const low = nextInv.filter(i => i.qty <= i.minStock);
        if (low.length) {
          show(`Stock bajo: ${low.map(i => i.name).join(", ")}`);
          try {
            if (config.role === "CAJA") {
              fetch(`http://127.0.0.1:${config.port}/notify`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ title: "Stock bajo", message: low.map(i => `${i.name}: ${i.qty} ${i.unit}`).join(", ") }),
              }).catch(() => {});
            }
          } catch { /* ignore */ }
        }
      }
    }
    const sentMsg = status === "CONNECTED" ? `Comanda enviada a cocina · ${tableName}` : `Sin conexión LAN. La comanda se enviará al reconectar.`;
    show(serviceType === "MESA" ? `${sentMsg}. El cobro se realiza al cerrar la cuenta.` : sentMsg);
    setCart([]);
    setCustomerName("");
    setCustomerPhone("");
    setCustomerAddress("");
    if (serviceType !== "MESA") setChargeTarget({ orders: [o], title: "Cobrar comanda" });
  };

  const addDomProduct = () => {
    const p = products.find(x => x.name === domProduct);
    if (!p) { show("Selecciona un producto"); return; }
    const qty = Math.max(1, Number(domQty.replace(",", ".")) || 1);
    setDomCart(c => [...c, { name: p.name, price: priceOf(p), qty }]);
    setDomProduct("");
    setDomQty("1");
  };
  const removeDom = (i: number) => setDomCart(c => c.filter((_, idx) => idx !== i));
  const domTotal = domCart.reduce((s, p) => s + p.price * p.qty, 0);

  const createDeliveryOrder = () => {
    if (domCart.length === 0) { show("Agrega productos al pedido"); return; }
    if (!domCustomerName.trim()) { show("Ingresa el nombre del cliente"); return; }
    if (!domCustomerAddress.trim()) { show("Ingresa la dirección de entrega"); return; }
    // Registrar cliente si no existe
    const exists = customers.find(c => c.name.toLowerCase() === domCustomerName.trim().toLowerCase() || (domCustomerPhone.trim() && c.phone === domCustomerPhone.trim()));
    if (!exists) {
      const next = [...customers, newCustomer(domCustomerName, domCustomerPhone, domCustomerAddress, "")];
      saveCustomers(next);
      setCustomers(next);
    }
    const o: LanOrder = {
      orderId: crypto.randomUUID(),
      tableId: "",
      tableName: "A domicilio",
      serviceType: "DOMICILIO",
      customerName: domCustomerName.trim(),
      customerPhone: domCustomerPhone.trim() || undefined,
      customerAddress: domCustomerAddress.trim(),
      createdByDeviceId: "caja",
      createdByName: user.username,
      items: domCart.map((c, i) => ({
        itemId: String(i),
        productId: c.name,
        name: c.name,
        qty: c.qty,
        unitPrice: c.price,
        station: "cocina",
        notes: c.note,
        modifiers: c.modifiers ? c.modifiers.reduce((acc, m) => { (acc[m.group] = acc[m.group] || []).push(m.option); return acc; }, {} as Record<string, string[]>) : undefined,
      })),
      status: "PENDIENTE",
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    createOrder(o);
    {
      const currentInv = loadInventory();
      let nextInv = [...currentInv];
      let changed = false;
      for (const c of domCart) {
        const prod = products.find(p => p.name === c.name);
        if (!prod?.recipe) continue;
        for (const r of prod.recipe) {
          const idx = nextInv.findIndex(i => i.id === r.inventoryId);
          if (idx >= 0) {
            nextInv[idx] = { ...nextInv[idx], qty: Math.max(0, Math.round((nextInv[idx].qty - r.qty * c.qty) * 100) / 100) };
            changed = true;
          }
        }
      }
      if (changed) {
        saveInventory(nextInv);
        setInventory(nextInv);
      }
    }
    setDeliveryMeta(prev => ({ ...prev, [o.orderId]: { repartidor: domRepartidor.trim(), cost: domCost.trim() } }));
    show("Pedido a domicilio creado");
    setDomCart([]);
    setDomCustomerName("");
    setDomCustomerPhone("");
    setDomCustomerAddress("");
    setDomRepartidor("");
    setDomCost("");
  };

  const askMaster = (purpose: "creds" | "demo" | "reset") => {
    setMasterPurpose(purpose);
    setMasterOpen(true);
  };

  const onMasterVerified = async (key: string) => {
    const purpose = masterPurpose;
    setMasterOpen(false);
    setMasterPurpose("");
    if (purpose === "creds") {
      setCredKey(key);
      setNewUsername(user.username);
      setNewPassword("");
      setConfirmPassword("");
      setCredOpen(true);
    } else if (purpose === "demo") {
      applyDemoData();
      setProducts(loadProducts());
      setInventory(loadInventory());
      setCustomers(loadCustomers());
      setPastaCfg(loadPastaConfig());
      try {
        const raw = localStorage.getItem("rp_tables");
        if (raw) {
          const parsed = JSON.parse(raw) as TableInfo[];
          updateTables(parsed);
        }
      } catch { /* ignore */ }
      publishCatalog();
      show("Datos demo agregados: menú, mesas, inventario y clientes");
    } else if (purpose === "reset") {
      if (!window.confirm("¿Restablecer absolutamente todos los datos? Se borrarán usuario, contraseña, menú, comandas, ajustes y todo el contenido de la aplicación. Esta acción no se puede deshacer.")) return;
      try {
        const lanCfg = JSON.parse(localStorage.getItem("rp_lan_config") || "null");
        if (lanCfg?.port) {
          await fetch(`http://127.0.0.1:${lanCfg.port}/reset`, { method: "POST" }).catch(() => {});
        } else {
          await fetch(`http://127.0.0.1:${8099}/reset`, { method: "POST" }).catch(() => {});
        }
      } catch { /* ignore */ }
      try { localStorage.clear(); } catch { /* ignore */ }
      show("Datos restablecidos. Reiniciando...");
      window.setTimeout(() => { window.location.reload(); }, 800);
    }
  };

  const handleChangeCredentials = async () => {
    const name = newUsername.trim();
    if (name.length < 2) { show("El usuario debe tener al menos 2 caracteres"); return; }
    if (newPassword.length < 4) { show("La contraseña debe tener al menos 4 caracteres"); return; }
    if (newPassword !== confirmPassword) { show("Las contraseñas no coinciden"); return; }
    if (!credKey) { show("Vuelve a abrir el cambio e ingresa la clave maestra"); return; }
    setCredBusy(true);
    try {
      const res = await changeCredentials(user.username, name, newPassword, credKey);
      if (!res.ok) { show(res.error || "No se pudo cambiar el usuario"); return; }
      const updated: User = { ...user, username: res.username || name };
      onUserUpdated?.(updated);
      setNewUsername(updated.username);
      setNewPassword("");
      setConfirmPassword("");
      setCredKey("");
      setCredOpen(false);
      show("Usuario y contraseña actualizados");
    } catch {
      show("No se pudo cambiar el usuario");
    } finally {
      setCredBusy(false);
    }
  };

  const refreshPrinters = async () => {
    setPrinterBusy(true);
    setPrinterMsg("Buscando impresoras Bluetooth...");
    const res = await listBluetoothPrinters();
    setPrinterBusy(false);
    if (!res.ok) {
      setPrinterDevices([]);
      setPrinterMsg(res.message || "No se pudieron buscar impresoras.");
      return;
    }
    setPrinterDevices(res.devices);
    setPrinterMsg(res.devices.length ? `Se encontraron ${res.devices.length} dispositivo(s) emparejado(s).` : "No hay impresoras emparejadas. Empareja tu impresora en Bluetooth.");
  };
  const selectPrinter = (address: string) => {
    const d = printerDevices.find(x => x.address === address);
    const updated: PrinterSettings = { ...printer, address, name: d ? d.name : (address ? (printer.name || "Impresora guardada") : "") };
    setPrinter(updated);
    savePrinterSettings({ address: updated.address, name: updated.name });
  };
  const selectWidth = (width: PaperWidth) => {
    const updated: PrinterSettings = { ...printer, width };
    setPrinter(updated);
    savePrinterSettings({ width });
  };
  const setPrinterOption = (key: "cut" | "logoEnabled", value: boolean) => {
    setPrinter(p => ({ ...p, [key]: value }));
    savePrinterSettings({ [key]: value });
  };
  const handleOpenBluetooth = async () => {
    setPrinterMsg("Empareja tu impresora en Bluetooth y vuelve a buscar.");
    await openBluetoothSettings();
  };
  const handleTestPrint = async () => {
    if (printerBusy) return;
    if (!printer.address) { show("Selecciona una impresora Bluetooth"); setPrinterMsg("Selecciona una impresora Bluetooth."); return; }
    setPrinterBusy(true);
    setPrinterMsg("Enviando ticket de prueba...");
    try {
      const msg = await printTestTicket(printer);
      setPrinterMsg(msg);
      show(msg);
    } finally {
      setPrinterBusy(false);
    }
  };
  const handlePrintOrders = async (list: LanOrder[]) => {
    if (printerBusy || !list.length) return;
    if (!printer.address) { show("Configura una impresora en Ajustes"); return; }
    setPrinterBusy(true);
    setPrinterMsg(list.length > 1 ? "Enviando comandas..." : "Enviando ticket...");
    try {
      let msg = "";
      for (const o of list) msg = await printOrderTicket(o, printer);
      const finalMsg = list.length > 1 ? `${list.length} comandas enviadas. ${msg}` : msg;
      setPrinterMsg(finalMsg);
      show(finalMsg);
    } finally {
      setPrinterBusy(false);
    }
  };
  const availablePrinters = useMemo<PrinterDevice[]>(() => {
    const list = [...printerDevices];
    if (printer.address && !list.some(d => d.address === printer.address)) {
      list.unshift({ name: printer.name || "Impresora guardada", address: printer.address });
    }
    return list;
  }, [printerDevices, printer.address, printer.name]);

  const openCharge = (list: LanOrder[], title: string) => {
    if (!list.length) return;
    if (list.some(o => isTableOrder(o) && !o.accountClosed)) {
      show("El cobro de mesa se realiza cuando el mesero cierra la cuenta.");
      return;
    }
    setChargeTarget({ orders: list, title });
  };
  const handleChargeConfirm = async (sale: Sale) => {
    const chargedOrders = orders.filter(o => (sale.orderIds || []).includes(o.orderId));
    const tableIds = [...new Set(chargedOrders.filter(isTableOrder).map(o => o.tableId).filter(Boolean))];
    payOrders(sale);
    setChargeTarget(null);
    const cfg = loadPrinterSettings();
    if (cfg.address) {
      try {
        const msg = await printSaleTicket(sale, cfg);
        show(`Cobrado $${sale.total.toFixed(2)} · ${msg}`);
      } catch {
        show(`Cobrado $${sale.total.toFixed(2)}. No se pudo imprimir el ticket.`);
      }
    } else {
      show(`Cobrado $${sale.total.toFixed(2)}. Configura la impresora en Ajustes para imprimir.`);
    }
    // Tras cobrar una cuenta de mesa, liberar la mesa (cerrarla) para que pueda reutilizarse.
    if (tableIds.length) {
      if (window.confirm("Cobro realizado. ¿Liberar la mesa y cerrar la cuenta ahora?")) {
        for (const tid of tableIds) closeTable(tid);
        show("Mesa liberada.");
      }
    }
  };

  const handleSavePastaConfig = (c: PastaConfig) => {
    savePastaConfig(c);
    setPastaCfg(c);
    setPastaEditorOpen(false);
    publishCatalog();
    show("Configuración de pasta guardada");
  };
  const handleAddTable = () => {
    const res = addTable(tables, newTable);
    if (!res.ok || !res.tables || !res.table) { show(res.error || "No se pudo agregar la mesa"); return; }
    updateTables(res.tables);
    setNewTable("");
    show(`Mesa agregada: ${res.table.name}`);
  };
  const handleRemoveTable = (t: TableInfo) => {
    if (!window.confirm(`¿Quitar ${t.name} de la lista de mesas?`)) return;
    updateTables(tables.filter(x => x.id !== t.id));
    show("Mesa quitada");
  };
  const handleSaveTip = () => {
    const pct = Math.max(0, Math.min(100, Number(tipPercentInput.replace(",", ".")) || 0));
    const next = { enabled: tipCfg.enabled, percent: pct };
    saveTipConfig(next);
    setTipCfg(next);
    setTipPercentInput(String(pct));
    show("Configuración de propina guardada");
  };
  const handleLogoFile = async (file: File | null) => {
    if (!file) return;
    try {
      const dataUrl = await readLogoFile(file);
      saveLogo(dataUrl);
      setLogo(dataUrl);
      show("Logo guardado. Se imprimirá en los tickets.");
    } catch {
      show("No se pudo cargar la imagen del logo");
    }
  };
  const handleRemoveLogo = () => {
    saveLogo("");
    setLogo("");
    show("Logo eliminado");
  };
  const handleSaveBusiness = () => {
    const cfg: BusinessConfig = { name: bizName, address: bizAddress, whatsapp: bizWhatsapp };
    saveBusinessConfig(cfg);
    show("Datos del negocio guardados");
  };
  const handleBackupExport = async () => {
    const res = await exportBackup();
    setBackupMsg(res.message);
    show(res.message);
  };
  const handleBackupImport = async (file: File | null) => {
    if (!file) return;
    const res = await importBackup(file);
    setBackupMsg(res.message);
    show(res.message);
    if (res.ok) window.setTimeout(() => { window.location.reload(); }, 900);
  };

  const resetProductForm = () => { setProdName(""); setProdPrice(""); setProdIcon("🍽️"); setEditingProduct(null); setProdRecipe([]); setRecipeInvId(""); setRecipeQty(""); };
  const addRecipeItem = () => {
    if (!recipeInvId) { show("Selecciona un insumo"); return; }
    const qty = Number(recipeQty.replace(",", "."));
    if (!Number.isFinite(qty) || qty <= 0) { show("Ingresa una cantidad válida"); return; }
    if (prodRecipe.some(r => r.inventoryId === recipeInvId)) { show("Ese insumo ya está en la receta"); return; }
    setProdRecipe(prev => [...prev, { inventoryId: recipeInvId, qty }]);
    setRecipeInvId(""); setRecipeQty("");
  };
  const handleSaveProduct = () => {
    const name = prodName.trim();
    const price = Number(prodPrice.replace(",", "."));
    if (name.length < 2) { show("Ingresa el nombre del producto"); return; }
    if (!Number.isFinite(price) || price < 0) { show("Ingresa un precio válido"); return; }
    const icon = prodIcon.trim() || "🍽️";
    const recipe = prodRecipe.length ? prodRecipe : undefined;
    let next: Product[];
    if (editingProduct) {
      next = products.map(p => p.name === editingProduct ? { name, price, icon, recipe } : p);
      if (name !== editingProduct && products.some(p => p.name === name)) { show("Ya existe un producto con ese nombre"); return; }
    } else {
      if (products.some(p => p.name.toLowerCase() === name.toLowerCase())) { show("Ya existe un producto con ese nombre"); return; }
      next = [...products, { name, price, icon, recipe }];
    }
    saveProducts(next);
    setProducts(next);
    publishCatalog();
    resetProductForm();
    show(editingProduct ? "Producto actualizado" : "Producto agregado");
  };
  const handleEditProduct = (p: Product) => {
    setEditingProduct(p.name);
    setProdName(p.name);
    setProdPrice(String(p.price));
    setProdIcon(p.icon || "🍽️");
    setProdRecipe(p.recipe || []);
  };
  const handleDeleteProduct = (p: Product) => {
    if (!window.confirm(`¿Eliminar "${p.name}" del catálogo?`)) return;
    const next = products.filter(x => x.name !== p.name);
    saveProducts(next);
    setProducts(next);
    publishCatalog();
    if (editingProduct === p.name) resetProductForm();
    show("Producto eliminado");
  };

  const handleAddInventory = () => {
    if (!invName.trim()) { show("Ingresa el nombre del insumo"); return; }
    const item = newInventoryItem(invName, Number(invQty.replace(",", ".")) || 0, invUnit, Number(invMin.replace(",", ".")) || 0);
    const next = [...inventory, item];
    saveInventory(next);
    setInventory(next);
    setInvName(""); setInvQty(""); setInvUnit("pza"); setInvMin("");
    show("Insumo agregado");
  };
  const adjustInventory = (id: string, delta: number) => {
    const next = inventory.map(i => i.id === id ? { ...i, qty: Math.max(0, Math.round((i.qty + delta) * 100) / 100) } : i);
    saveInventory(next);
    setInventory(next);
  };
  const deleteInventory = (id: string) => {
    if (!window.confirm("¿Eliminar este insumo del inventario?")) return;
    const next = inventory.filter(i => i.id !== id);
    saveInventory(next);
    setInventory(next);
  };

  const handleAddCustomer = () => {
    if (cliName.trim().length < 2) { show("Ingresa el nombre del cliente"); return; }
    const next = [...customers, newCustomer(cliName, cliPhone, cliAddress, cliNotes)];
    saveCustomers(next);
    setCustomers(next);
    setCliName(""); setCliPhone(""); setCliAddress(""); setCliNotes("");
    show("Cliente agregado");
  };
  const deleteCustomer = (id: string) => {
    if (!window.confirm("¿Eliminar este cliente?")) return;
    const next = customers.filter(c => c.id !== id);
    saveCustomers(next);
    setCustomers(next);
  };

  const [todayStart] = useState(() => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); });
  const reportSales = useMemo(() => {
    if (reportRange === "all") return [...sales].sort((a, b) => b.createdAt - a.createdAt);
    return sales.filter(s => s.createdAt >= todayStart).sort((a, b) => b.createdAt - a.createdAt);
  }, [sales, reportRange, todayStart]);
  const reportTotal = reportSales.reduce((s, x) => s + x.total, 0);
  const reportByPayment = useMemo(() => {
    const map: Record<string, number> = {};
    reportSales.forEach(s => { map[s.paymentMethod] = (map[s.paymentMethod] || 0) + s.total; });
    return Object.entries(map);
  }, [reportSales]);
  const reportTopProducts = useMemo(() => {
    const map: Record<string, { qty: number; total: number }> = {};
    reportSales.forEach(s => s.items.forEach(it => {
      const cur = map[it.name] || { qty: 0, total: 0 };
      cur.qty += it.qty;
      cur.total += it.qty * it.unitPrice;
      map[it.name] = cur;
    }));
    return Object.entries(map).sort((a, b) => b[1].total - a[1].total).slice(0, 8);
  }, [reportSales]);

  const { closed: closedAccounts, open: openTableAccounts } = useMemo(() => {
    const closed = new Map<string, LanOrder[]>();
    const open = new Map<string, LanOrder[]>();
    for (const o of orders) {
      if (!isTableOrder(o)) continue;
      if (o.charged) continue;
      const map = o.accountClosed ? closed : open;
      const key = o.tableId || o.tableName;
      const arr = map.get(key) || [];
      arr.push(o);
      map.set(key, arr);
    }
    const toList = (m: Map<string, LanOrder[]>) =>
      Array.from(m.entries()).map(([tableId, list]) => ({ tableId, tableName: list[0].tableName, orders: list }));
    return { closed: toList(closed), open: toList(open) };
  }, [orders]);
  const counterOrders = useMemo(
    () => orders.filter(o => !isTableOrder(o) && !o.charged).sort((a, b) => b.createdAt - a.createdAt),
    [orders],
  );
  // Para cuentas de mesa cerradas, solo se cobra la cuenta completa de la mesa (unificada),
  // no comanda por comanda. Se muestra un solo botón "Cobrar" por mesa.
  const closedTableRep = useMemo(() => {
    const seen = new Set<string>();
    const reps = new Set<string>();
    const sorted = [...orders].sort((a, b) => b.createdAt - a.createdAt);
    for (const o of sorted) {
      if (!isTableOrder(o) || !o.accountClosed || o.charged || o.status === "CANCELADO") continue;
      const key = o.tableId || o.tableName;
      if (seen.has(key)) continue;
      seen.add(key);
      reps.add(o.orderId);
    }
    return reps;
  }, [orders]);

  const bottomNav = (
    <nav className="bottom-nav" aria-label="Secciones principales">
      <div className="bottom-nav-inner">
        {TABS.map(t => (
          <button
            key={t.id}
            className={"bottom-nav-item" + (tab === t.id ? " active" : "")}
            onClick={() => setTab(t.id)}
          >
            <span className="bottom-nav-icon">{t.icon}</span>
            <span className="bottom-nav-label">{t.label}</span>
          </button>
        ))}
      </div>
    </nav>
  );

  return (
    <Layout user={user} onLogout={onLogout} title="Principal" lanStatus={status} onPair={onPair} onResetRole={onResetRole} bottomNav={bottomNav} connectedClients={connectedClients} notifications={notifications} onDismissNotification={dismissNotif}>
      {tab === "POS" && (
        <VStack gap={3}>
          <VStack gap={0}>
            <Text type="body" weight="semibold">Punto de venta</Text>
            <Text type="supporting" color="secondary">Toca un producto para agregarlo a la comanda.</Text>
          </VStack>
          {orders.length > 0 && (
            <HStack gap={2} style={{ marginBottom: 14, flexWrap: "wrap" }}>
              {STATUS_KEYS.map(s => (
                <Badge key={s} label={`${statusLabel(s)}: ${orders.filter(o => o.status === s).length}`} variant="neutral" />
              ))}
            </HStack>
          )}
          <div className="grid grid-4">
            {products.map(p => (
              <div key={p.name} className="product-card" onClick={() => add(p)}>
                <div className="product-card-img">{p.icon}</div>
                <p className="product-card-name">{p.name}</p>
                <p className="product-card-price">${priceOf(p).toFixed(2)}</p>
              </div>
            ))}
            {products.length === 0 && <div className="empty" style={{ gridColumn: "1 / -1" }}><div className="empty-icon">📋</div>Sin productos. Agrégalos en Catálogo o Datos demo.</div>}
          </div>
          <Card padding={3} style={{ position: "sticky", top: 80, alignSelf: "start" }}>
            <VStack gap={2}>
              <Text type="body" weight="semibold">Comanda</Text>
              <Text type="supporting" color="secondary">{cart.length} productos</Text>
              <VStack gap={1}>
                <Text type="label" weight="medium">Destino del pedido</Text>
                <select className="select" value={destination} onChange={e => setDestination(e.target.value)}>
                  <option value="mostrador">Mostrador (sin mesa)</option>
                  <option value="llevar">Para llevar</option>
                  <option value="domicilio">A domicilio</option>
                  {tables.length > 0 && (
                    <optgroup label="Mesas">
                      {tables.map(t => <option key={t.id} value={`mesa:${t.id}`}>{t.name}</option>)}
                    </optgroup>
                  )}
                </select>
              </VStack>
              {(destination === "domicilio" || destination === "llevar" || destination === "mostrador") && (
                <VStack gap={2} style={{ marginBottom: 12 }}>
                  <div style={{ position: "relative" }}>
                  <input className="input" placeholder={destination === "mostrador" ? "Nombre del cliente (opcional)" : "Nombre del cliente o teléfono"} value={customerName} onChange={e => { setCustomerName(e.target.value); setCustomerSuggestionsOpen(true); }} onFocus={() => setCustomerSuggestionsOpen(true)} onBlur={() => window.setTimeout(() => setCustomerSuggestionsOpen(false), 150)} />
                  {customerSuggestionsOpen && customerSuggestions.length > 0 && (
                    <div className="card-flat" style={{ position: "absolute", zIndex: 20, left: 0, right: 0, top: "100%", marginTop: 4, maxHeight: 220, overflow: "auto", background: "var(--color-surface)", border: "1px solid var(--color-border)", boxShadow: "0 6px 18px rgba(0,0,0,0.15)" }}>
                      {customerSuggestions.map(c => (
                        <button
                          key={c.id}
                          type="button"
                          className="card-flat"
                          style={{ display: "block", width: "100%", textAlign: "left", padding: "8px 10px", cursor: "pointer", border: "none", borderBottom: "1px solid var(--color-border)" }}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => { setCustomerName(c.name); setCustomerPhone(c.phone || ""); setCustomerAddress(c.address || ""); setCustomerSuggestionsOpen(false); }}
                        >
                          <strong>{c.name}</strong>
                          {c.phone && <span className="muted" style={{ fontSize: "0.8rem" }}> · 📞 {c.phone}</span>}
                          {c.address && <div className="muted" style={{ fontSize: "0.78rem" }}>📍 {c.address}</div>}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                  {(destination === "domicilio" || destination === "llevar") && (
                    <input className="input" inputMode="tel" placeholder="Teléfono" value={customerPhone} onChange={e => setCustomerPhone(e.target.value)} />
                  )}
                  {destination === "domicilio" && (
                    <input className="input" placeholder="Dirección de entrega" value={customerAddress} onChange={e => setCustomerAddress(e.target.value)} />
                  )}
                </VStack>
              )}
              {cart.length === 0 ? (
                <div className="empty"><div className="empty-icon">🛒</div>Sin productos</div>
              ) : (
                <VStack gap={2} style={{ maxHeight: 320, overflow: "auto" }}>
                  {cart.map((c, i) => (
                    <div key={i} style={{ padding: "8px 10px", background: "var(--color-surface-2)", borderRadius: "var(--radius-sm)" }}>
                      <HStack hAlign="between" vAlign="center">
                        <Text type="body" size="sm">{c.name}</Text>
                        <HStack gap={2} vAlign="center">
                          <Text type="body" size="sm" weight="semibold">${(c.price * c.qty).toFixed(2)}</Text>
                          <Button label="✕" icon={<span>✕</span>} variant="ghost" size="sm" isIconOnly onClick={() => remove(i)} />
                        </HStack>
                      </HStack>
                      {c.modifiers && c.modifiers.length > 0 && (
                        <Text type="supporting" color="secondary" size="sm">{c.modifiers.map(m => `${m.group}: ${m.option}`).join(" · ")}</Text>
                      )}
                      {c.note && <Text type="supporting" color="secondary" size="sm">Nota: {c.note}</Text>}
                    </div>
                  ))}
                </VStack>
              )}
              <div style={{ marginTop: 16, paddingTop: 16, borderTop: "1px solid var(--color-border)" }}>
                <HStack hAlign="between" vAlign="center" style={{ marginBottom: 12 }}>
                  <Text type="body" weight="semibold">Total</Text>
                  <Text type="body" weight="bold" style={{ fontSize: "1.3rem", color: "var(--color-primary)" }}>${total.toFixed(2)}</Text>
                </HStack>
                <HStack gap={2}>
                  <Button label="Enviar comanda" variant="primary" style={{ flex: 1 }} isDisabled={cart.length === 0} onClick={sendOrder} />
                  <Button label="Limpiar" variant="secondary" onClick={() => setCart([])} />
                </HStack>
              </div>
            </VStack>
          </Card>
        </VStack>
      )}

      {tab === "Domicilio" && (
        <VStack gap={3}>
          <Card padding={3}>
            <Text type="body" weight="semibold">Nuevo pedido a domicilio</Text>
            <Text type="supporting" color="secondary">Crea un pedido para entrega a domicilio. El cliente se guarda automáticamente si no está registrado.</Text>
            <div className="grid grid-3" style={{ marginTop: 8 }}>
              <div style={{ position: "relative" }}>
                <label className="label">Cliente (nombre o teléfono)</label>
                <input className="input" placeholder="Nombre o teléfono" value={domCustomerName} onChange={e => { setDomCustomerName(e.target.value); setDomSuggestionsOpen(true); }} onFocus={() => setDomSuggestionsOpen(true)} onBlur={() => window.setTimeout(() => setDomSuggestionsOpen(false), 150)} />
                {domSuggestionsOpen && domSuggestions.length > 0 && (
                  <div className="card-flat" style={{ position: "absolute", zIndex: 20, left: 0, right: 0, top: "100%", marginTop: 4, maxHeight: 220, overflow: "auto", background: "var(--color-surface)", border: "1px solid var(--color-border)", boxShadow: "0 6px 18px rgba(0,0,0,0.15)" }}>
                    {domSuggestions.map(c => (
                      <button key={c.id} type="button" className="card-flat" style={{ display: "block", width: "100%", textAlign: "left", padding: "8px 10px", cursor: "pointer", border: "none", borderBottom: "1px solid var(--color-border)" }} onMouseDown={(e) => e.preventDefault()} onClick={() => { setDomCustomerName(c.name); setDomCustomerPhone(c.phone || ""); setDomCustomerAddress(c.address || ""); setDomSuggestionsOpen(false); }}>
                        <strong>{c.name}</strong>
                        {c.phone && <span className="muted" style={{ fontSize: "0.8rem" }}> · 📞 {c.phone}</span>}
                        {c.address && <div className="muted" style={{ fontSize: "0.78rem" }}>📍 {c.address}</div>}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div>
                <label className="label">Teléfono</label>
                <input className="input" inputMode="tel" placeholder="Teléfono" value={domCustomerPhone} onChange={e => setDomCustomerPhone(e.target.value)} />
              </div>
              <div>
                <label className="label">Dirección de entrega</label>
                <input className="input" placeholder="Dirección" value={domCustomerAddress} onChange={e => setDomCustomerAddress(e.target.value)} />
              </div>
            </div>

            <div style={{ marginTop: 14 }}>
              <label className="label">Productos</label>
              <HStack gap={2} style={{ flexWrap: "wrap", marginBottom: 8 }}>
                <select className="select" style={{ flex: 2, minWidth: 160 }} value={domProduct} onChange={e => setDomProduct(e.target.value)}>
                  <option value="">Selecciona producto</option>
                  {products.map(p => <option key={p.name} value={p.name}>{p.icon} {p.name} · ${priceOf(p).toFixed(2)}</option>)}
                </select>
                <input className="input" style={{ width: 80 }} inputMode="decimal" placeholder="Cant." value={domQty} onChange={e => setDomQty(e.target.value.replace(/[^0-9]/g, ""))} />
                <Button label="Agregar" variant="secondary" size="sm" onClick={addDomProduct} />
              </HStack>
              {domCart.length === 0 ? (
                <div className="empty" style={{ padding: 16 }}>Sin productos en el pedido</div>
              ) : (
                <VStack gap={1}>
                  {domCart.map((c, i) => (
                    <HStack key={i} hAlign="between" vAlign="center" style={{ padding: "6px 10px", background: "var(--color-surface-2)", borderRadius: "var(--radius-sm)" }}>
                      <Text type="body" size="sm">{c.name} x{c.qty}</Text>
                      <HStack gap={2} vAlign="center">
                        <Text type="body" size="sm" weight="semibold">${(c.price * c.qty).toFixed(2)}</Text>
                        <Button label="✕" icon={<span>✕</span>} variant="ghost" size="sm" isIconOnly onClick={() => removeDom(i)} />
                      </HStack>
                    </HStack>
                  ))}
                </VStack>
              )}
            </div>

            <div className="grid grid-2" style={{ marginTop: 14 }}>
              <div>
                <label className="label">Repartidor</label>
                <input className="input" placeholder="Nombre del repartidor" value={domRepartidor} onChange={e => setDomRepartidor(e.target.value)} />
              </div>
              <div>
                <label className="label">Costo de envío</label>
                <input className="input" inputMode="decimal" placeholder="0.00" value={domCost} onChange={e => setDomCost(e.target.value.replace(/[^0-9.,]/g, ""))} />
              </div>
            </div>

            <HStack gap={2} style={{ marginTop: 14, flexWrap: "wrap", alignItems: "center" }}>
              <Button label="Crear pedido a domicilio" variant="primary" onClick={createDeliveryOrder} />
              <Text type="supporting" color="secondary">Total productos: ${domTotal.toFixed(2)}</Text>
            </HStack>
          </Card>

          <Card padding={3}>
            <Text type="body" weight="semibold">Pedidos a domicilio</Text>
            <Text type="supporting" color="secondary">Asigna el repartidor y el costo de envío. Los pedidos se cobran con descuento, propina y cambio.</Text>
            <VStack gap={2} style={{ marginTop: 8 }}>
              {orders.filter(o => (o.serviceType || "") === "DOMICILIO").sort((a, b) => b.createdAt - a.createdAt).map(o => {
                const meta = (deliveryMeta[o.orderId] || { repartidor: "", cost: "" });
                const costNum = Number((meta.cost || "").replace(",", ".")) || 0;
                return (
                  <div key={o.orderId} className="card-flat" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    <HStack hAlign="between" vAlign="center" style={{ flexWrap: "wrap" }}>
                      <Text type="body" weight="semibold">{o.customerName || "Sin nombre"} · {o.createdByName || "Sin nombre"}</Text>
                      <Badge label={statusLabel(o.status)} variant="neutral" />
                    </HStack>
                    <div className="muted" style={{ fontSize: "0.8rem" }}>
                      {o.customerPhone && `📞 ${o.customerPhone} `}
                      {o.customerAddress && `· 📍 ${o.customerAddress}`}
                    </div>
                    <div className="muted" style={{ fontSize: "0.8rem" }}>
                      {o.items.map(i => `${i.name} x${i.qty}`).join(", ")} · Productos ${orderSubtotal([o]).toFixed(2)}{costNum > 0 ? ` · Envío ${costNum.toFixed(2)}` : ""}
                    </div>
                    <div className="grid grid-2" style={{ marginTop: 4 }}>
                      <div>
                        <label className="label">Repartidor</label>
                        <input className="input" placeholder="Nombre del repartidor" value={meta.repartidor} onChange={e => setDeliveryMeta(prev => ({ ...prev, [o.orderId]: { ...meta, repartidor: e.target.value } }))} />
                      </div>
                      <div>
                        <label className="label">Costo de envío</label>
                        <input className="input" inputMode="decimal" placeholder="0.00" value={meta.cost} onChange={e => setDeliveryMeta(prev => ({ ...prev, [o.orderId]: { ...meta, cost: e.target.value.replace(/[^0-9.,]/g, "") } }))} />
                      </div>
                    </div>
                    {o.charged ? <Badge label="Cobrado" variant="success" /> : (
                      <HStack gap={2} style={{ flexWrap: "wrap" }}>
                        <Button label="Cobrar" variant="primary" size="sm" onClick={() => openCharge([o], "Cobrar pedido a domicilio")} />
                        <Button label="Imprimir" variant="secondary" size="sm" onClick={() => handlePrintOrders([o])} />
                        {o.status !== "CANCELADO" && (
                          <Button label="Cancelar" variant="destructive" size="sm" onClick={() => { if (window.confirm("¿Cancelar este pedido a domicilio?")) updateStatus(o.orderId, "CANCELADO"); }} />
                        )}
                      </HStack>
                    )}
                  </div>
                );
              })}
              {orders.filter(o => (o.serviceType || "") === "DOMICILIO").length === 0 && <div className="empty" style={{ padding: 20 }}>Sin pedidos a domicilio</div>}
            </VStack>
          </Card>
        </VStack>
      )}

      {tab === "Comandas" && (
        <Card padding={3}>
          <Text type="body" weight="semibold">Comandas</Text>
          <Text type="supporting" color="secondary">{orders.length} comandas activas. Puedes imprimir cualquier comanda; las mesas se cobran cuando el mesero cierra la cuenta.</Text>
          <VStack gap={2} style={{ marginTop: 8 }}>
            {[...orders].sort((a, b) => b.createdAt - a.createdAt).map(o => {
              const svc = o.serviceType || (o.tableId ? "MESA" : "MOSTRADOR");
              return (
                <div key={o.orderId} className="card-flat" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
                  <div>
                    <strong>{o.createdByName || "Sin nombre"}</strong> · {serviceLabel(svc)} · {o.tableName} · {o.items.map(i => `${i.name} x${i.qty}`).join(", ")}
                    {o.accountClosed && <Badge label="Cuenta cerrada por mesero" variant="success" />}
                    {o.charged && <Badge label="Cobrado" variant="neutral" />}
                    {o.customerName && <div className="muted" style={{ fontSize: "0.8rem" }}>Cliente: {o.customerName}{o.customerPhone ? ` · ${o.customerPhone}` : ""}{o.customerAddress ? ` · ${o.customerAddress}` : ""}</div>}
                    {o.items.some(i => i.modifiers && Object.keys(i.modifiers).length) && (
                      <div className="muted" style={{ fontSize: "0.75rem" }}>
                        {o.items.map(i => i.modifiers ? Object.entries(i.modifiers).map(([g, v]) => `${g}: ${Array.isArray(v) ? v.join(", ") : v}`).join(" · ") : "").filter(Boolean).join(" | ")}
                      </div>
                    )}
                    <div className="muted" style={{ fontSize: "0.8rem", marginTop: 4 }}>
                      <Badge label={statusLabel(o.status)} variant="neutral" />
                      {o.createdByName ? <span> · Enviado por {o.createdByName}</span> : null}
                      <span> · Total ${orderSubtotal([o]).toFixed(2)}</span>
                    </div>
                  </div>
                  <HStack gap={2} style={{ flexWrap: "wrap" }}>
                    {o.status === "PENDIENTE" && (
                      <Button label="Recibido" variant="secondary" size="sm" onClick={() => updateStatus(o.orderId, "RECIBIDO")} />
                    )}
                    {o.status === "RECIBIDO" && (
                      <Button label="En preparación" variant="secondary" size="sm" onClick={() => updateStatus(o.orderId, "PREPARANDO")} />
                    )}
                    {o.status === "PREPARANDO" && (
                      <Button label="Listo para entregar" variant="primary" size="sm" onClick={() => updateStatus(o.orderId, "LISTO")} />
                    )}
                    {o.status === "LISTO" && (
                      <Button label="Entregado" variant="primary" size="sm" onClick={() => updateStatus(o.orderId, "ENTREGADO")} />
                    )}
                    {o.status !== "ENTREGADO" && o.status !== "CANCELADO" && (
                      <Button label="Cancelar" variant="destructive" size="sm" onClick={() => {
                        if (window.confirm(`¿Cancelar la comanda #${o.orderId.slice(0, 6)}?`)) updateStatus(o.orderId, "CANCELADO");
                      }} />
                    )}
                    {isTableOrder(o) && o.accountClosed && !o.charged && o.status !== "CANCELADO" && closedTableRep.has(o.orderId) && (
                      <Button label="Cobrar" variant="primary" size="sm" onClick={() => {
                        const tableOrders = orders.filter(x => isTableOrder(x) && (x.tableId || x.tableName) === (o.tableId || o.tableName) && x.accountClosed && !x.charged && x.status !== "CANCELADO");
                        openCharge(tableOrders.length ? tableOrders : [o], `Cobrar ${o.tableName}`);
                      }} />
                    )}
                    {isTableOrder(o) && !o.accountClosed && (
                      <Text type="supporting" color="secondary" size="sm">El mesero debe cerrar la cuenta</Text>
                    )}
                    {!isTableOrder(o) && !o.charged && o.status !== "CANCELADO" && (
                      <Button label="Cobrar" variant="primary" size="sm" onClick={() => openCharge([o], "Cobrar comanda")} />
                    )}
                    <Button label="Imprimir" variant="secondary" size="sm" onClick={() => handlePrintOrders([o])} />
                    {o.tableId && (
                      <Button label="Liberar mesa" variant="secondary" size="sm" onClick={() => {
                        if (window.confirm(`¿Liberar ${o.tableName} sin cobrar? Los pedidos de la mesa se quitarán del tablero.`)) closeTable(o.tableId);
                      }} />
                    )}
                  </HStack>
                </div>
              );
            })}
            {orders.length === 0 && <div className="empty"><div className="empty-icon">🧾</div>Sin comandas</div>}
          </VStack>
        </Card>
      )}

      {tab === "Cobros" && (
        <VStack gap={3}>
          <Card padding={3}>
            <Text type="body" weight="semibold">Cuentas cerradas por meseros</Text>
            <Text type="supporting" color="secondary">Mesas que los meseros cerraron y están listas para cobrar e imprimir.</Text>
            <VStack gap={2} style={{ marginTop: 8 }}>
              {closedAccounts.map(acc => (
                <div key={acc.tableId} className="card-flat">
                  <HStack hAlign="between" vAlign="center" style={{ marginBottom: 6 }}>
                    <Text type="body" weight="semibold">{acc.tableName} · {acc.orders.length} pedido(s)</Text>
                    <Text type="body" weight="bold">${orderSubtotal(acc.orders).toFixed(2)}</Text>
                  </HStack>
                  <Text type="supporting" color="secondary" size="sm" style={{ marginBottom: 8 }}>
                    {acc.orders.flatMap(o => o.items).map(i => `${i.name} x${i.qty}`).join(", ")}
                  </Text>
                  <HStack gap={2}>
                    <Button label="Cobrar e imprimir" variant="primary" size="sm" onClick={() => openCharge(acc.orders, `Cobrar ${acc.tableName}`)} />
                    <Button label="Imprimir comandas" variant="secondary" size="sm" onClick={() => handlePrintOrders(acc.orders)} />
                  </HStack>
                </div>
              ))}
              {closedAccounts.length === 0 && <div className="empty" style={{ padding: 20 }}><div className="empty-icon">💵</div>No hay cuentas cerradas por meseros</div>}
            </VStack>
          </Card>

          <Card padding={3}>
            <Text type="body" weight="semibold">Cuentas abiertas por mesa</Text>
            <Text type="supporting" color="secondary">El cobro se realiza hasta que el mesero cierra la cuenta. Puedes imprimir las comandas para preparar el cobro.</Text>
            <VStack gap={2} style={{ marginTop: 8 }}>
              {openTableAccounts.map(acc => (
                <div key={acc.tableId} className="card-flat">
                  <HStack hAlign="between" vAlign="center" style={{ marginBottom: 6 }}>
                    <Text type="body" weight="semibold">{acc.tableName} · {acc.orders.length} pedido(s)</Text>
                    <Text type="body" weight="bold">${orderSubtotal(acc.orders).toFixed(2)}</Text>
                  </HStack>
                  <Text type="supporting" color="secondary" size="sm" style={{ marginBottom: 8 }}>
                    {acc.orders.flatMap(o => o.items).map(i => `${i.name} x${i.qty}`).join(", ")}
                  </Text>
                  <HStack hAlign="between" vAlign="center">
                    <Text type="supporting" color="secondary" size="sm">Cuenta abierta: esperando cierre del mesero</Text>
                    <Button label="Imprimir comandas" variant="secondary" size="sm" onClick={() => handlePrintOrders(acc.orders)} />
                  </HStack>
                </div>
              ))}
              {openTableAccounts.length === 0 && <div className="empty" style={{ padding: 20 }}>Sin cuentas abiertas de mesa</div>}
            </VStack>
          </Card>

          <Card padding={3}>
            <Text type="body" weight="semibold">Para llevar, domicilio y mostrador</Text>
            <Text type="supporting" color="secondary">Pedidos que no son de mesa, listos para cobrar cuando cocina termine o al momento.</Text>
            <VStack gap={2} style={{ marginTop: 8 }}>
              {counterOrders.map(o => (
                <div key={o.orderId} className="card-flat">
                  <HStack hAlign="between" vAlign="center" style={{ marginBottom: 6 }}>
                    <Text type="body" weight="semibold">{o.createdByName || "Sin nombre"} · {serviceLabel(o.serviceType || "MOSTRADOR")} · {o.tableName}</Text>
                    <Text type="body" weight="bold">${orderSubtotal([o]).toFixed(2)}</Text>
                  </HStack>
                  <Text type="supporting" color="secondary" size="sm" style={{ marginBottom: 4 }}>
                    {o.items.map(i => `${i.name} x${i.qty}`).join(", ")}
                  </Text>
                  {o.customerName && (
                    <Text type="supporting" color="secondary" size="sm" style={{ marginBottom: 6 }}>
                      {o.customerName}{o.customerPhone ? ` · ${o.customerPhone}` : ""}{o.customerAddress ? ` · ${o.customerAddress}` : ""}
                    </Text>
                  )}
                  <HStack gap={2}>
                    <Button label="Cobrar e imprimir" variant="primary" size="sm" onClick={() => openCharge([o], "Cobrar pedido")} />
                    <Button label="Imprimir comanda" variant="secondary" size="sm" onClick={() => handlePrintOrders([o])} />
                  </HStack>
                </div>
              ))}
              {counterOrders.length === 0 && <div className="empty" style={{ padding: 20 }}>Sin pedidos para llevar / domicilio / mostrador</div>}
            </VStack>
          </Card>
        </VStack>
      )}

      {tab === "Catalogo" && (
        <VStack gap={3}>
          <Card padding={3}>
            <Text type="body" weight="semibold">Catálogo</Text>
            <Text type="supporting" color="secondary">Agrega, edita o elimina productos. Se sincronizan con mesero y cocina.</Text>
            <div className="grid grid-3" style={{ marginTop: 8 }}>
              <div>
                <label className="label">Nombre</label>
                <input className="input" placeholder="Ej. Hamburguesa" value={prodName} onChange={e => setProdName(e.target.value)} />
              </div>
              <div>
                <label className="label">Precio</label>
                <input className="input" inputMode="decimal" placeholder="0.00" value={prodPrice} onChange={e => setProdPrice(e.target.value.replace(/[^0-9.,]/g, ""))} />
              </div>
              <div>
                <label className="label">Icono (emoji)</label>
                <input className="input" placeholder="🍔" value={prodIcon} onChange={e => setProdIcon(e.target.value)} />
              </div>
            </div>
            {inventory.length > 0 && (
              <div style={{ marginTop: 12 }}>
                <label className="label">Insumos que consume este producto (receta aproximada)</label>
                <HStack gap={2} style={{ marginBottom: 8, flexWrap: "wrap" }}>
                  <select className="select" style={{ flex: 2 }} value={recipeInvId} onChange={e => setRecipeInvId(e.target.value)}>
                    <option value="">Selecciona insumo</option>
                    {inventory.map(i => <option key={i.id} value={i.id}>{i.name} ({i.unit})</option>)}
                  </select>
                  <input className="input" style={{ flex: 1 }} inputMode="decimal" placeholder="Cantidad" value={recipeQty} onChange={e => setRecipeQty(e.target.value.replace(/[^0-9.,]/g, ""))} />
                  <Button label="Agregar" variant="secondary" size="sm" onClick={addRecipeItem} />
                </HStack>
                {prodRecipe.length > 0 && (
                  <VStack gap={1}>
                    {prodRecipe.map(r => {
                      const it = inventory.find(i => i.id === r.inventoryId);
                      return (
                        <HStack key={r.inventoryId} hAlign="between" vAlign="center" style={{ padding: "6px 8px", background: "var(--color-surface-2)", borderRadius: "var(--radius-sm)" }}>
                          <Text type="body" size="sm">{it?.name || r.inventoryId} · {r.qty} {it?.unit}</Text>
                          <Button label="✕" icon={<span>✕</span>} variant="ghost" size="sm" isIconOnly onClick={() => setProdRecipe(prev => prev.filter(x => x.inventoryId !== r.inventoryId))} />
                        </HStack>
                      );
                    })}
                  </VStack>
                )}
              </div>
            )}
            <HStack gap={2} style={{ marginTop: 12, flexWrap: "wrap" }}>
              <Button label={editingProduct ? "Guardar cambios" : "Agregar producto"} variant="primary" onClick={handleSaveProduct} />
              {editingProduct && <Button label="Cancelar edición" variant="secondary" onClick={resetProductForm} />}
            </HStack>
          </Card>
          <Card padding={3}>
            <Text type="body" weight="semibold">Productos ({products.length})</Text>
            <VStack gap={2} style={{ marginTop: 10 }}>
              {products.map(p => (
                <div key={p.name} className="card-flat" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                  <span><span style={{ fontSize: "1.3rem", marginRight: 8 }}>{p.icon}</span><strong>{p.name}</strong> · ${Number(p.price).toFixed(2)}{p.recipe && p.recipe.length > 0 && <span className="muted" style={{ fontSize: "0.78rem" }}> · {p.recipe.length} insumo(s)</span>}</span>
                  <HStack gap={2}>
                    <Button label="Editar" variant="secondary" size="sm" onClick={() => handleEditProduct(p)} />
                    <Button label="Eliminar" variant="destructive" size="sm" onClick={() => handleDeleteProduct(p)} />
                  </HStack>
                </div>
              ))}
              {products.length === 0 && <div className="empty" style={{ padding: 20 }}>Sin productos</div>}
            </VStack>
          </Card>
        </VStack>
      )}

      {tab === "Inventario" && (
        <VStack gap={3}>
          <Card padding={3}>
            <Text type="body" weight="semibold">Inventario</Text>
            <Text type="supporting" color="secondary">Controla insumos y existencias. Los insumos bajo mínimo se marcan en rojo.</Text>
            <div className="grid grid-4" style={{ marginTop: 8 }}>
              <div>
                <label className="label">Insumo</label>
                <input className="input" placeholder="Ej. Carne de res" value={invName} onChange={e => setInvName(e.target.value)} />
              </div>
              <div>
                <label className="label">Cantidad</label>
                <input className="input" inputMode="decimal" placeholder="0" value={invQty} onChange={e => setInvQty(e.target.value.replace(/[^0-9.,]/g, ""))} />
              </div>
              <div>
                <label className="label">Unidad</label>
                <input className="input" placeholder="kg / pza / lt" value={invUnit} onChange={e => setInvUnit(e.target.value)} />
              </div>
              <div>
                <label className="label">Stock mínimo</label>
                <input className="input" inputMode="decimal" placeholder="0" value={invMin} onChange={e => setInvMin(e.target.value.replace(/[^0-9.,]/g, ""))} />
              </div>
            </div>
            <HStack gap={2} style={{ marginTop: 12 }}>
              <Button label="Agregar insumo" variant="primary" onClick={handleAddInventory} />
            </HStack>
          </Card>
          {inventory.some(i => i.qty <= i.minStock) && (
            <Card padding={3} style={{ borderColor: "var(--color-danger)" }}>
              <Text type="body" weight="semibold" style={{ color: "var(--color-danger)" }}>Stock bajo</Text>
              <Text type="supporting" color="secondary">Los siguientes insumos están en o por debajo del mínimo.</Text>
              <ul style={{ margin: "8px 0 0", paddingLeft: 18 }}>
                {inventory.filter(i => i.qty <= i.minStock).map(i => (
                  <li key={i.id}>{i.name}: {i.qty} {i.unit} (mínimo {i.minStock})</li>
                ))}
              </ul>
            </Card>
          )}
          <Card padding={3}>
            <Text type="body" weight="semibold">Lista sugerida de compra</Text>
            <Text type="supporting" color="secondary">Insumos a reponer para volver al stock mínimo.</Text>
            {inventory.filter(i => i.qty <= i.minStock).length === 0 ? (
              <Text type="supporting" color="secondary" style={{ margin: 0 }}>Sin sugerencias de compra.</Text>
            ) : (
              <div className="table-wrap" style={{ marginTop: 8 }}>
                <table className="table">
                  <thead><tr><th>Insumo</th><th>Actual</th><th>Mínimo</th><th>Sugerido a comprar</th></tr></thead>
                  <tbody>
                    {inventory.filter(i => i.qty <= i.minStock).map(i => (
                      <tr key={i.id}>
                        <td>{i.name}</td>
                        <td>{i.qty} {i.unit}</td>
                        <td>{i.minStock} {i.unit}</td>
                        <td style={{ fontWeight: 600 }}>{Math.max(1, i.minStock - i.qty)} {i.unit}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
          <Card padding={3}>
            <Text type="body" weight="semibold">Existencias ({inventory.length})</Text>
            <div className="table-wrap" style={{ marginTop: 10 }}>
              <table className="table">
                <thead><tr><th>Insumo</th><th>Cantidad</th><th>Mínimo</th><th>Ajustar</th><th></th></tr></thead>
                <tbody>
                  {inventory.map(item => {
                    const low = item.qty <= item.minStock;
                    return (
                      <tr key={item.id}>
                        <td>{item.name}</td>
                        <td style={{ color: low ? "var(--color-danger)" : undefined, fontWeight: 600 }}>{item.qty} {item.unit}{low ? " (bajo)" : ""}</td>
                        <td>{item.minStock} {item.unit}</td>
                        <td>
                          <HStack gap={2} style={{ flexWrap: "wrap" }}>
                            <Button label="−1" variant="secondary" size="sm" onClick={() => adjustInventory(item.id, -1)} />
                            <Button label="+1" variant="secondary" size="sm" onClick={() => adjustInventory(item.id, 1)} />
                            <Button label="+10" variant="secondary" size="sm" onClick={() => adjustInventory(item.id, 10)} />
                          </HStack>
                        </td>
                        <td><Button label="Eliminar" variant="destructive" size="sm" onClick={() => deleteInventory(item.id)} /></td>
                      </tr>
                    );
                  })}
                  {inventory.length === 0 && <tr><td colSpan={5} className="empty" style={{ padding: 20 }}>Sin insumos registrados</td></tr>}
                </tbody>
              </table>
            </div>
          </Card>
        </VStack>
      )}

      {tab === "Clientes" && (
        <VStack gap={3}>
          <Card padding={3}>
            <Text type="body" weight="semibold">Clientes</Text>
            <Text type="supporting" color="secondary">Registra clientes para entregas a domicilio y seguimiento.</Text>
            <div className="grid grid-2" style={{ marginTop: 8 }}>
              <div>
                <label className="label">Nombre</label>
                <input className="input" placeholder="Nombre del cliente" value={cliName} onChange={e => setCliName(e.target.value)} />
              </div>
              <div>
                <label className="label">Teléfono</label>
                <input className="input" inputMode="tel" placeholder="Teléfono" value={cliPhone} onChange={e => setCliPhone(e.target.value)} />
              </div>
              <div>
                <label className="label">Dirección</label>
                <input className="input" placeholder="Dirección" value={cliAddress} onChange={e => setCliAddress(e.target.value)} />
              </div>
              <div>
                <label className="label">Notas</label>
                <input className="input" placeholder="Notas" value={cliNotes} onChange={e => setCliNotes(e.target.value)} />
              </div>
            </div>
            <HStack gap={2} style={{ marginTop: 12 }}>
              <Button label="Agregar cliente" variant="primary" onClick={handleAddCustomer} />
            </HStack>
          </Card>
          <Card padding={3}>
            <Text type="body" weight="semibold">Lista de clientes ({customers.length})</Text>
            <VStack gap={2} style={{ marginTop: 10 }}>
              {customers.map(c => (
                <div key={c.id} className="card-flat" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                  <div>
                    <strong>{c.name}</strong>
                    {c.phone && <span className="muted"> · {c.phone}</span>}
                    {c.address && <div className="muted" style={{ fontSize: "0.82rem" }}>{c.address}</div>}
                    {c.notes && <div className="muted" style={{ fontSize: "0.82rem" }}>{c.notes}</div>}
                  </div>
                  <Button label="Eliminar" variant="destructive" size="sm" onClick={() => deleteCustomer(c.id)} />
                </div>
              ))}
              {customers.length === 0 && <div className="empty" style={{ padding: 20 }}>Sin clientes registrados</div>}
            </VStack>
          </Card>
        </VStack>
      )}

      {tab === "Ajustes" && (
        <VStack gap={3}>
          <div className="nav" style={{ marginBottom: 0 }}>
            {SETTINGS_TABS.map(st => (
              <button key={st.id} className={"nav-pill" + (settingsTab === st.id ? " active" : "")} onClick={() => setSettingsTab(st.id)}>
                {st.label}
              </button>
            ))}
          </div>

          {settingsTab === "principal" && (
            <VStack gap={3}>
              <Card padding={3}>
                <Text type="body" weight="semibold">Datos del negocio</Text>
                <Text type="supporting" color="secondary">Nombre, dirección y WhatsApp del restaurante. Se muestran en la parte superior del programa.</Text>
                <div className="grid grid-3" style={{ marginTop: 8 }}>
                  <div>
                    <label className="label">Nombre del negocio</label>
                    <input className="input" placeholder="Ej. Restaurante Movil" value={bizName} onChange={e => setBizName(e.target.value)} />
                  </div>
                  <div>
                    <label className="label">Dirección</label>
                    <input className="input" placeholder="Ej. Av. Principal 123" value={bizAddress} onChange={e => setBizAddress(e.target.value)} />
                  </div>
                  <div>
                    <label className="label">WhatsApp</label>
                    <input className="input" inputMode="tel" placeholder="Ej. 5512345678" value={bizWhatsapp} onChange={e => setBizWhatsapp(e.target.value)} />
                  </div>
                </div>
                <HStack gap={2} style={{ marginTop: 12 }}>
                  <Button label="Guardar datos del negocio" variant="primary" onClick={handleSaveBusiness} />
                </HStack>
              </Card>
              <Card padding={3}>
                <Text type="body" weight="semibold">Logo del negocio</Text>
                <Text type="supporting" color="secondary">Sube el logo del restaurante. Reemplaza las iniciales en la parte superior del programa.</Text>
                <HStack gap={2} style={{ marginTop: 8, flexWrap: "wrap", alignItems: "center" }}>
                  <input type="file" accept="image/*" onChange={e => handleLogoFile(e.target.files?.[0] || null)} />
                  {logo && <Button label="Quitar logo" variant="destructive" size="sm" onClick={handleRemoveLogo} />}
                </HStack>
                {logo && <img src={logo} alt="Logo" style={{ marginTop: 10, width: 64, height: 64, objectFit: "cover", borderRadius: 8 }} />}
              </Card>
              <Card padding={3}>
                <Text type="body" weight="semibold">Usuario y contraseña</Text>
                <Text type="supporting" color="secondary">Usuario actual: <strong>{user.username}</strong>. Para cambiar el usuario o la contraseña se solicita la clave maestra.</Text>
                <HStack gap={2} style={{ marginTop: 8 }}>
                  <Button label="Cambiar usuario o contraseña" variant="primary" onClick={() => askMaster("creds")} />
                </HStack>
              </Card>
              <Card padding={3}>
                <Text type="body" weight="semibold">Arma tu pasta</Text>
                <Text type="supporting" color="secondary">Configura el precio base, ingredientes y opcionales con costo extra.</Text>
                <HStack gap={2} style={{ marginTop: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <Button label="Configurar pasta" variant="primary" onClick={() => setPastaEditorOpen(true)} />
                  <Text type="supporting" color="secondary">Precio base actual: ${pastaCfg.basePrice.toFixed(2)}</Text>
                </HStack>
              </Card>
            </VStack>
          )}

          {settingsTab === "impresora" && (
            <VStack gap={3}>
              <Card padding={3}>
                <Text type="body" weight="semibold">Impresora térmica Bluetooth</Text>
                <Text type="supporting" color="secondary">Compatible con impresoras térmicas ESC/POS Bluetooth clásico y Bluetooth LE de 58 mm y 80 mm. Si tu impresora no corta o no imprime el logo, apaga esa opción aquí.</Text>
                <VStack gap={2} style={{ marginTop: 8 }}>
                  <div>
                    <label className="label">Ancho de papel</label>
                    <select className="select" value={printer.width} onChange={e => selectWidth(e.target.value as PaperWidth)}>
                      <option value="58">58 mm (32 caracteres)</option>
                      <option value="80">80 mm (48 caracteres)</option>
                    </select>
                  </div>
                  <div>
                    <label className="label">Impresora</label>
                    <select className="select" value={printer.address} onChange={e => selectPrinter(e.target.value)}>
                      <option value="">{availablePrinters.length ? "Selecciona una impresora" : "Sin impresoras emparejadas"}</option>
                      {availablePrinters.map(d => <option key={d.address} value={d.address}>{d.name} ({d.address})</option>)}
                    </select>
                  </div>
                  <VStack gap={1}>
                    <label className="row" style={{ gap: 8, cursor: "pointer", userSelect: "none" }}>
                      <input type="checkbox" checked={printer.cut} onChange={e => setPrinterOption("cut", e.target.checked)} />
                      <span>Cortar papel al terminar el ticket</span>
                    </label>
                    <label className="row" style={{ gap: 8, cursor: "pointer", userSelect: "none" }}>
                      <input type="checkbox" checked={printer.logoEnabled} onChange={e => setPrinterOption("logoEnabled", e.target.checked)} />
                      <span>Imprimir logo en los tickets</span>
                    </label>
                  </VStack>
                  <HStack gap={2} style={{ flexWrap: "wrap" }}>
                    <Button label="Buscar impresoras" variant="secondary" isDisabled={printerBusy} onClick={refreshPrinters} />
                    <Button label="Emparejar en Bluetooth" variant="secondary" onClick={handleOpenBluetooth} />
                    <Button label="Imprimir ticket de prueba" variant="primary" isDisabled={printerBusy || !printer.address} onClick={handleTestPrint} />
                  </HStack>
                  {printerMsg && <Text type="supporting" color="secondary">{printerMsg}</Text>}
                  <Text type="supporting" color="secondary" size="sm">Empareja cualquier impresora térmica desde Android y luego búscala aquí. La app intenta automáticamente Bluetooth clásico (SPP) y Bluetooth LE.</Text>
                </VStack>
              </Card>
              <Card padding={3}>
                <Text type="body" weight="semibold">Logo para tickets</Text>
                <Text type="supporting" color="secondary">Se imprime en la parte superior de los tickets y comandas. Usa una imagen con fondo blanco o transparente.</Text>
                <VStack gap={2} style={{ marginTop: 8 }}>
                  {logo && <img src={logo} alt="Logo" style={{ maxWidth: 220, maxHeight: 140, objectFit: "contain", background: "#fff", padding: 8, borderRadius: 10, border: "1px solid var(--color-border)" }} />}
                  <HStack gap={2} style={{ flexWrap: "wrap" }}>
                    <label className="btn btn-primary" style={{ cursor: "pointer" }}>
                      Seleccionar imagen
                      <input type="file" accept="image/*" style={{ display: "none" }} onChange={e => { void handleLogoFile(e.target.files?.[0] || null); e.target.value = ""; }} />
                    </label>
                    {logo && <Button label="Quitar logo" variant="secondary" onClick={handleRemoveLogo} />}
                  </HStack>
                </VStack>
              </Card>
            </VStack>
          )}

          {settingsTab === "mesas" && (
            <Card padding={3}>
              <Text type="body" weight="semibold">Mesas</Text>
              <Text type="supporting" color="secondary">Agrega y numera las mesas. El mesero elige la mesa al levantar el pedido.</Text>
              <VStack gap={2} style={{ marginTop: 8 }}>
                {tables.length === 0 ? (
                  <Text type="supporting" color="secondary" style={{ margin: 0 }}>No hay mesas configuradas.</Text>
                ) : (
                  <HStack gap={2} style={{ flexWrap: "wrap" }}>
                    {tables.map(t => (
                      <HStack key={t.id} gap={1} vAlign="center">
                        <Badge label={t.name} variant="neutral" />
                        <Button label="✕" icon={<span>✕</span>} variant="ghost" size="sm" isIconOnly aria-label={`Quitar ${t.name}`} onClick={() => handleRemoveTable(t)} />
                      </HStack>
                    ))}
                  </HStack>
                )}
                <HStack gap={2} style={{ flexWrap: "wrap" }}>
                  <input className="input" placeholder="Número o nombre (ej. 2 o Terraza)" value={newTable} onChange={e => setNewTable(e.target.value)} onKeyDown={e => { if (e.key === "Enter") handleAddTable(); }} />
                  <Button label="Agregar mesa" variant="primary" onClick={handleAddTable} />
                </HStack>
              </VStack>
            </Card>
          )}

          {settingsTab === "propina" && (
            <Card padding={3}>
              <Text type="body" weight="semibold">Propina por servicio</Text>
              <Text type="supporting" color="secondary">Activa el cobro de propina y define el porcentaje que se puede cobrar por el servicio.</Text>
              <VStack gap={3} style={{ marginTop: 8 }}>
                <label className="row" style={{ gap: 8, cursor: "pointer", userSelect: "none" }}>
                  <input type="checkbox" checked={tipCfg.enabled} onChange={e => setTipCfg(c => ({ ...c, enabled: e.target.checked }))} />
                  <span>Permitir cobrar propina por servicio</span>
                </label>
                <div>
                  <label className="label">Porcentaje de propina (%)</label>
                  <input
                    className="input"
                    inputMode="decimal"
                    placeholder="10"
                    value={tipPercentInput}
                    onChange={e => setTipPercentInput(e.target.value.replace(/[^0-9.,]/g, ""))}
                    style={{ maxWidth: 180 }}
                  />
                </div>
                <HStack gap={2} style={{ alignItems: "center", flexWrap: "wrap" }}>
                  <Button label="Guardar propina" variant="primary" onClick={handleSaveTip} />
                  <Text type="supporting" color="secondary">Estado actual: {tipCfg.enabled ? `${tipCfg.percent}%` : "desactivada"}</Text>
                </HStack>
              </VStack>
            </Card>
          )}

          {settingsTab === "respaldo" && (
            <VStack gap={3}>
              <Card padding={3}>
                <Text type="body" weight="semibold">Respaldo</Text>
                <Text type="supporting" color="secondary">Respalda absolutamente todo: usuario y contraseña, menú, mesas, inventario, clientes, impresora, logo, propina y todos los ajustes.</Text>
                <VStack gap={2} style={{ marginTop: 8 }}>
                  <HStack gap={2} style={{ flexWrap: "wrap" }}>
                    <Button label="Guardar respaldo" variant="primary" onClick={handleBackupExport} />
                    <Button label="Restaurar respaldo" variant="secondary" onClick={() => backupFileRef.current?.click()} />
                    <input
                      ref={backupFileRef}
                      type="file"
                      accept="application/json,.json"
                      style={{ display: "none" }}
                      onChange={e => { void handleBackupImport(e.target.files?.[0] || null); e.target.value = ""; }}
                    />
                  </HStack>
                  <Text type="supporting" color="secondary" size="sm">Al guardar, Android te preguntará dónde guardar el archivo. Al restaurar, se reemplazará la configuración actual.</Text>
                  {backupMsg && <Text type="supporting" color="secondary">{backupMsg}</Text>}
                </VStack>
              </Card>
              <Card padding={3}>
                <Text type="body" weight="semibold">Datos demo</Text>
                <Text type="supporting" color="secondary">Agrega productos, mesas, inventario y clientes de ejemplo. Requiere la clave maestra.</Text>
                <HStack gap={2} style={{ marginTop: 8 }}>
                  <Button label="Agregar datos demo" variant="primary" onClick={() => askMaster("demo")} />
                </HStack>
              </Card>
              <Card padding={3}>
                <Text type="body" weight="semibold">Restablecer datos</Text>
                <Text type="supporting" color="secondary">Borra absolutamente todo, incluido usuario y contraseña, menú y cada ajuste. Deja la aplicación limpia para usar desde cero. Requiere la clave maestra.</Text>
                <HStack gap={2} style={{ marginTop: 8 }}>
                  <Button label="Restablecer todo" variant="destructive" onClick={() => askMaster("reset")} />
                </HStack>
              </Card>
            </VStack>
          )}

          {settingsTab === "reportes" && (
            <VStack gap={3}>
              <Card padding={3}>
                <HStack hAlign="between" vAlign="center" style={{ marginBottom: 8, flexWrap: "wrap" }}>
                  <VStack gap={0}>
                    <Text type="body" weight="semibold">Reportes</Text>
                    <Text type="supporting" color="secondary" style={{ marginBottom: 0 }}>Ventas cobradas desde caja.</Text>
                  </VStack>
                  <HStack gap={2}>
                    <button className={"nav-pill" + (reportRange === "today" ? " active" : "")} onClick={() => setReportRange("today")}>Hoy</button>
                    <button className={"nav-pill" + (reportRange === "all" ? " active" : "")} onClick={() => setReportRange("all")}>Todas</button>
                  </HStack>
                </HStack>
                <div className="grid grid-3" style={{ marginTop: 10 }}>
                  <div className="stat-card">
                    <div className="stat-label">Ventas</div>
                    <div className="stat-value">{reportSales.length}</div>
                  </div>
                  <div className="stat-card">
                    <div className="stat-label">Total vendido</div>
                    <div className="stat-value">${reportTotal.toFixed(2)}</div>
                  </div>
                  <div className="stat-card">
                    <div className="stat-label">Ticket promedio</div>
                    <div className="stat-value">${reportSales.length ? (reportTotal / reportSales.length).toFixed(2) : "0.00"}</div>
                  </div>
                </div>
              </Card>
              <div className="grid grid-2">
                <Card padding={3}>
                  <Text type="body" weight="semibold" style={{ fontSize: "1.05rem" }}>Por método de pago</Text>
                  <VStack gap={2} style={{ marginTop: 8 }}>
                    {reportByPayment.map(([m, v]) => (
                      <HStack key={m} hAlign="between" vAlign="center"><span>{m}</span><strong>${v.toFixed(2)}</strong></HStack>
                    ))}
                    {reportByPayment.length === 0 && <Text type="supporting" color="secondary" style={{ margin: 0 }}>Sin ventas en este periodo</Text>}
                  </VStack>
                </Card>
                <Card padding={3}>
                  <Text type="body" weight="semibold" style={{ fontSize: "1.05rem" }}>Productos más vendidos</Text>
                  <VStack gap={2} style={{ marginTop: 8 }}>
                    {reportTopProducts.map(([name, d]) => (
                      <HStack key={name} hAlign="between" vAlign="center"><span>{name} x{d.qty}</span><strong>${d.total.toFixed(2)}</strong></HStack>
                    ))}
                    {reportTopProducts.length === 0 && <Text type="supporting" color="secondary" style={{ margin: 0 }}>Sin productos vendidos</Text>}
                  </VStack>
                </Card>
              </div>
              <Card padding={3}>
                <Text type="body" weight="semibold" style={{ fontSize: "1.05rem" }}>Ventas recientes</Text>
                <VStack gap={2} style={{ marginTop: 10 }}>
                  {reportSales.map(s => (
                    <div key={s.saleId} className="card-flat" style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                      <div>
                        <strong>#{s.saleId.slice(0, 6)}</strong> · {s.tableName} · {s.items.map(i => `${i.name} x${i.qty}`).join(", ")}
                        <div className="muted" style={{ fontSize: "0.8rem" }}>
                          {fmtDate(s.createdAt)} · {s.paymentMethod}{s.paymentReference ? ` · Folio ${s.paymentReference}` : ""}
                          {s.discountAmount > 0 ? ` · Descuento -$${s.discountAmount.toFixed(2)}` : ""}
                          {s.tipAmount > 0 ? ` · Propina $${s.tipAmount.toFixed(2)}` : ""}
                          {s.createdByName ? ` · ${s.createdByName}` : ""}
                        </div>
                      </div>
                      <strong>${s.total.toFixed(2)}</strong>
                    </div>
                  ))}
                  {reportSales.length === 0 && <div className="empty" style={{ padding: 20 }}>Sin ventas registradas</div>}
                </VStack>
              </Card>
            </VStack>
          )}

          {settingsTab === "acerca" && (
            <Card padding={3} style={{ textAlign: "center", padding: "36px 20px" }}>
              {logo ? (
                <img src={logo} alt="Logo" style={{ margin: "0 auto 16px", width: 72, height: 72, objectFit: "cover", borderRadius: 12 }} />
              ) : (
                <div className="auth-logo" style={{ margin: "0 auto 16px" }}>{(bizName.trim() || "Restaurant Movil") === "Restaurant Movil" ? "RM" : (bizName.trim() || "Restaurant Movil").slice(0, 2).toUpperCase()}</div>
              )}
              <Text type="body" weight="semibold" style={{ fontSize: "1.5rem" }}>{bizName.trim() || "Restaurant Movil"}</Text>
              <Text type="supporting" color="secondary" style={{ marginBottom: 22 }}>Sistema de gestión para restaurantes</Text>
              <div className="card-flat" style={{ maxWidth: 520, margin: "0 auto", textAlign: "center" }}>
                <p style={{ margin: "0 0 10px", fontWeight: 700 }}>Software Desarrollado Por Nathanael Pacheco</p>
                <p style={{ margin: "0 0 12px" }}>
                  Contáctanos al <a href="tel:9861107921" style={{ fontWeight: 700 }}>986 110 7921</a>
                </p>
                <p className="muted" style={{ margin: 0 }}>Para Soporte Técnico o Creación de Aplicaciones a Tu Medida</p>
              </div>
              <Text type="supporting" color="secondary" size="sm" style={{ marginTop: 22 }}>Versión 2.0.1</Text>
            </Card>
          )}
        </VStack>
      )}

      <PastaDialog open={pastaOpen} onClose={() => setPastaOpen(false)} onConfirm={addPasta} cfg={pastaCfg} />
      <PastaConfigDialog open={pastaEditorOpen} cfg={pastaCfg} onClose={() => setPastaEditorOpen(false)} onSave={handleSavePastaConfig} />

      <MasterKeyDialog
        open={masterOpen}
        title={masterPurpose === "reset" ? "Restablecer todo" : masterPurpose === "demo" ? "Agregar datos demo" : "Cambiar usuario o contraseña"}
        message={masterPurpose === "reset" ? "Ingresa la clave maestra para restablecer todos los datos." : masterPurpose === "demo" ? "Ingresa la clave maestra para agregar los datos demo." : "Ingresa la clave maestra para continuar con el cambio."}
        confirmLabel="Verificar"
        onClose={() => { setMasterOpen(false); setMasterPurpose(""); }}
        onVerified={onMasterVerified}
      />

      {credOpen && (
        <div className="modal-backdrop show" onClick={() => { setCredOpen(false); setCredKey(""); }}>
          <div className="modal" style={{ maxWidth: 420 }} onClick={(e) => e.stopPropagation()}>
            <HStack hAlign="between" vAlign="center" style={{ marginBottom: 8 }}>
              <Text type="body" weight="semibold" style={{ fontSize: "1.15rem", margin: 0 }}>Cambiar usuario y contraseña</Text>
              <Button label="✕" variant="ghost" size="sm" onClick={() => { setCredOpen(false); setCredKey(""); }} aria-label="Cerrar" />
            </HStack>
            <Text type="supporting" color="secondary">Usuario actual: <strong>{user.username}</strong></Text>
            <VStack gap={2} style={{ marginTop: 8 }}>
              <div>
                <label className="label">Nuevo usuario</label>
                <input className="input" value={newUsername} onChange={e => setNewUsername(e.target.value)} autoComplete="username" />
              </div>
              <div>
                <label className="label">Nueva contraseña</label>
                <input className="input" type="password" value={newPassword} onChange={e => setNewPassword(e.target.value)} autoComplete="new-password" />
              </div>
              <div>
                <label className="label">Confirmar nueva contraseña</label>
                <input className="input" type="password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} autoComplete="new-password" />
              </div>
              <HStack gap={2} style={{ justifyContent: "flex-end", marginTop: 8 }}>
                <Button label="Cancelar" variant="secondary" onClick={() => { setCredOpen(false); setCredKey(""); }} />
                <Button label={credBusy ? "Guardando..." : "Guardar cambios"} variant="primary" isDisabled={credBusy} onClick={handleChangeCredentials} />
              </HStack>
            </VStack>
          </div>
        </div>
      )}

      <ChargeDialog
        open={!!chargeTarget}
        orders={chargeTarget?.orders || []}
        title={chargeTarget?.title || "Cobrar"}
        tipEnabled={tipCfg.enabled}
        tipPercent={tipCfg.percent}
        cashierName={user.username}
        onClose={() => setChargeTarget(null)}
        onConfirm={handleChargeConfirm}
      />
    </Layout>
  );
}