import { useEffect, useMemo, useRef, useState } from "react";
import { Layout } from "../components/Layout";
import { changeCredentials } from "../lib/auth";
import type { User } from "../lib/auth";
import { useLan } from "../context/LanContext";
import type { LanOrder, KdsStatus, Sale, ServiceType, TableInfo } from "../types/lanSync";
import { statusLabel, statusStyle } from "../lib/orderStatus";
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
import { loadTipConfig, saveTipConfig, loadLogo, saveLogo, readLogoFile } from "../lib/settingsConfig";
import { loadInventory, saveInventory, newInventoryItem } from "../lib/inventoryConfig";
import type { InventoryItem } from "../lib/inventoryConfig";
import { loadCustomers, saveCustomers, newCustomer } from "../lib/customerConfig";
import type { Customer } from "../lib/customerConfig";
import { applyDemoData } from "../lib/demoData";
import { orderSubtotal, serviceLabel } from "../lib/checkout";
import { ChargeDialog } from "../components/ChargeDialog";
import { MasterKeyDialog } from "../components/MasterKeyDialog";

const STATUS_KEYS: KdsStatus[] = ["PENDIENTE", "RECIBIDO", "PREPARANDO", "LISTO"];

const TABS = [
  { id: "POS", label: "POS", icon: "🛒" },
  { id: "Comandas", label: "Comandas", icon: "🧾" },
  { id: "Cobros", label: "Cobros", icon: "💵" },
  { id: "Catalogo", label: "Catálogo", icon: "📋" },
  { id: "Inventario", label: "Inventario", icon: "📦" },
  { id: "Clientes", label: "Clientes", icon: "👥" },
  { id: "Reportes", label: "Reportes", icon: "📊" },
  { id: "Ajustes", label: "Ajustes", icon: "⚙️" },
] as const;

type TabId = typeof TABS[number]["id"];
type SettingsTab = "usuario" | "impresora" | "mesas" | "propina" | "respaldo" | "acerca";

const SETTINGS_TABS: { id: SettingsTab; label: string }[] = [
  { id: "usuario", label: "Usuario" },
  { id: "impresora", label: "Impresora" },
  { id: "mesas", label: "Mesas" },
  { id: "propina", label: "Propina" },
  { id: "respaldo", label: "Respaldo" },
  { id: "acerca", label: "Acerca de" },
];

const fmtDate = (ts: number) => new Date(ts).toLocaleString("es-MX", { dateStyle: "short", timeStyle: "short" });
const isTableOrder = (o: LanOrder) => !!(o.tableId || o.serviceType === "MESA");

export function Principal({ user, onLogout, onPair, onResetRole, onUserUpdated }: { user: User; onLogout: () => void; onPair?: () => void; onResetRole?: () => void; onUserUpdated?: (u: User) => void }) {
  const { show } = useToast();
  const { orders, sales, createOrder, updateStatus, closeTable, payOrders, status, publishCatalog, tables, updateTables, config } = useLan();
  const [tab, setTab] = useState<TabId>("POS");
  const [settingsTab, setSettingsTab] = useState<SettingsTab>("usuario");
  const [connectedClients, setConnectedClients] = useState<{ deviceId: string; role: string }[]>([]);

  // Poll connected devices for the main cash register.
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

  // ----- POS -----
  const [cart, setCart] = useState<CartItem[]>([]);
  const [destination, setDestination] = useState("mostrador"); // mostrador | llevar | domicilio | mesa:<id>
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerAddress, setCustomerAddress] = useState("");
  const selectedTable = destination.startsWith("mesa:") ? tables.find(t => t.id === destination.slice(5)) : undefined;
  const [pastaOpen, setPastaOpen] = useState(false);

  // ----- Ajustes: mesas -----
  const [newTable, setNewTable] = useState("");

  // ----- Ajustes: credenciales -----
  const [masterOpen, setMasterOpen] = useState(false);
  const [masterPurpose, setMasterPurpose] = useState<"" | "creds" | "demo" | "reset">("");
  const [credOpen, setCredOpen] = useState(false);
  const [credKey, setCredKey] = useState("");
  const [credBusy, setCredBusy] = useState(false);
  const [newUsername, setNewUsername] = useState(user.username);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  // ----- Ajustes: impresora -----
  const [printer, setPrinter] = useState<PrinterSettings>(() => loadPrinterSettings());
  const [printerDevices, setPrinterDevices] = useState<PrinterDevice[]>([]);
  const [printerBusy, setPrinterBusy] = useState(false);
  const [printerMsg, setPrinterMsg] = useState("");

  // ----- Ajustes: pasta / logo / propina -----
  const [pastaCfg, setPastaCfg] = useState<PastaConfig>(() => loadPastaConfig());
  const [pastaEditorOpen, setPastaEditorOpen] = useState(false);
  const pastaBasePrice = pastaCfg.basePrice;
  const [logo, setLogo] = useState<string>(() => loadLogo());
  const [tipCfg, setTipCfg] = useState(() => loadTipConfig());
  const [tipPercentInput, setTipPercentInput] = useState(() => String(loadTipConfig().percent));
  const [backupMsg, setBackupMsg] = useState("");
  const backupFileRef = useRef<HTMLInputElement | null>(null);

  // ----- Catálogo -----
  const [products, setProducts] = useState<Product[]>(() => loadProducts());
  const [prodName, setProdName] = useState("");
  const [prodRecipe, setProdRecipe] = useState<ProductRecipeItem[]>([]);
  const [recipeInvId, setRecipeInvId] = useState("");
  const [recipeQty, setRecipeQty] = useState("");
  const [prodPrice, setProdPrice] = useState("");
  const [prodIcon, setProdIcon] = useState("🍽️");
  const [editingProduct, setEditingProduct] = useState<string | null>(null);

  // ----- Inventario -----
  const [inventory, setInventory] = useState<InventoryItem[]>(() => loadInventory());
  const [invName, setInvName] = useState("");
  const [invQty, setInvQty] = useState("");
  const [invUnit, setInvUnit] = useState("pza");
  const [invMin, setInvMin] = useState("");

  // ----- Clientes -----
  const [customers, setCustomers] = useState<Customer[]>(() => loadCustomers());
  const [cliName, setCliName] = useState("");
  const [cliPhone, setCliPhone] = useState("");
  const [cliAddress, setCliAddress] = useState("");
  const [cliNotes, setCliNotes] = useState("");

  // ----- Reportes -----
  const [reportRange, setReportRange] = useState<"today" | "all">("today");

  // ----- Cobro -----
  const [chargeTarget, setChargeTarget] = useState<{ orders: LanOrder[]; title: string } | null>(null);

  useEffect(() => {
    if (tab === "Inventario") setInventory(loadInventory());
  }, [tab]);

  const priceOf = (p: Product) => p.name === PASTA_PRODUCT_NAME ? pastaBasePrice : p.price;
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
    // Descontar insumos del inventario según la receta de cada producto.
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
        if (low.length) show(`Stock bajo: ${low.map(i => i.name).join(", ")}`);
      }
    }
    const sentMsg = status === "CONNECTED" ? `Comanda enviada a cocina · ${tableName}` : `Sin conexión LAN. La comanda se enviará al reconectar.`;
    show(serviceType === "MESA" ? `${sentMsg}. El cobro se realiza al cerrar la cuenta.` : sentMsg);
    setCart([]);
    setCustomerName("");
    setCustomerPhone("");
    setCustomerAddress("");
    // Las comandas de mostrador, llevar y domicilio abren la ventana de cobro.
    // Las de mesa se cobran hasta que el mesero cierra la cuenta.
    if (serviceType !== "MESA") setChargeTarget({ orders: [o], title: "Cobrar comanda" });
  };

  // ----- Master key flows -----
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
      // tables are reloaded by updateTables via storage reload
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

  // ----- Printer -----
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
  const availablePrinters: PrinterDevice[] = (() => {
    const list = [...printerDevices];
    if (printer.address && !list.some(d => d.address === printer.address)) {
      list.unshift({ name: printer.name || "Impresora guardada", address: printer.address });
    }
    return list;
  })();

  // ----- Cobro -----
  const openCharge = (list: LanOrder[], title: string) => {
    if (!list.length) return;
    // Las mesas solo se cobran cuando el mesero cierra la cuenta.
    if (list.some(o => isTableOrder(o) && !o.accountClosed)) {
      show("El cobro de mesa se realiza cuando el mesero cierra la cuenta.");
      return;
    }
    setChargeTarget({ orders: list, title });
  };
  const handleChargeConfirm = async (sale: Sale) => {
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
  };

  // ----- Settings: tables / pasta / tip / logo / backup -----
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

  // ----- Catálogo -----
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

  // ----- Inventario -----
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

  // ----- Clientes -----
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

  // ----- Reportes -----
  const reportSales = useMemo(() => {
    if (reportRange === "all") return [...sales].sort((a, b) => b.createdAt - a.createdAt);
    const start = new Date(); start.setHours(0, 0, 0, 0);
    return sales.filter(s => s.createdAt >= start.getTime()).sort((a, b) => b.createdAt - a.createdAt);
  }, [sales, reportRange]);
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

  // ----- Cobros groups -----
  const { closed: closedAccounts, open: openTableAccounts } = useMemo(() => {
    const closed = new Map<string, LanOrder[]>();
    const open = new Map<string, LanOrder[]>();
    for (const o of orders) {
      if (!isTableOrder(o)) continue;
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
    <Layout user={user} onLogout={onLogout} title="Principal" lanStatus={status} onPair={onPair} onResetRole={onResetRole} bottomNav={bottomNav} connectedClients={connectedClients} notifications={inventory.filter(i => i.qty <= i.minStock).map(i => ({ id: i.id, title: "Stock bajo", message: `${i.name}: ${i.qty} ${i.unit} (mínimo ${i.minStock})`, onClick: () => setTab("Inventario") }))}>
      {tab === "POS" && (
        <div className="pos-layout">
          <div>
            <h2 className="title">Punto de venta</h2>
            <p className="subtitle">Toca un producto para agregarlo a la comanda.</p>
            {orders.length > 0 && (
              <div className="row" style={{ marginBottom: 14 }}>
                {STATUS_KEYS.map(s => (
                  <span key={s} className="badge" style={statusStyle(s)}>
                    {statusLabel(s)}: {orders.filter(o => o.status === s).length}
                  </span>
                ))}
              </div>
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
          </div>
          <div className="card" style={{ position: "sticky", top: 80, alignSelf: "start" }}>
            <h3 className="title" style={{ fontSize: "1.1rem" }}>Comanda</h3>
            <p className="subtitle">{cart.length} productos</p>
            <div style={{ marginBottom: 12 }}>
              <label className="label">Destino del pedido</label>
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
            </div>
            {(destination === "domicilio" || destination === "llevar" || destination === "mostrador") && (
              <div className="col" style={{ gap: 8, marginBottom: 12 }}>
                <input className="input" placeholder={destination === "mostrador" ? "Nombre del cliente (opcional)" : "Nombre del cliente"} value={customerName} onChange={e => setCustomerName(e.target.value)} />
                {(destination === "domicilio" || destination === "llevar") && (
                  <input className="input" inputMode="tel" placeholder="Teléfono" value={customerPhone} onChange={e => setCustomerPhone(e.target.value)} />
                )}
                {destination === "domicilio" && (
                  <input className="input" placeholder="Dirección de entrega" value={customerAddress} onChange={e => setCustomerAddress(e.target.value)} />
                )}
              </div>
            )}
            {cart.length === 0 ? (
              <div className="empty"><div className="empty-icon">🛒</div>Sin productos</div>
            ) : (
              <div className="col" style={{ gap: 8, maxHeight: 320, overflow: "auto" }}>
                {cart.map((c, i) => (
                  <div key={i} style={{ padding: "8px 10px", background: "var(--color-surface-2)", borderRadius: "var(--radius-sm)" }}>
                    <div className="row" style={{ justifyContent: "space-between" }}>
                      <span>{c.name}</span>
                      <span className="row" style={{ gap: 8 }}>
                        <span style={{ fontWeight: 600 }}>${(c.price * c.qty).toFixed(2)}</span>
                        <button className="btn btn-ghost btn-sm" onClick={() => remove(i)} aria-label="Quitar">✕</button>
                      </span>
                    </div>
                    {c.modifiers && c.modifiers.length > 0 && (
                      <div className="muted" style={{ fontSize: "0.78rem", marginTop: 2 }}>
                        {c.modifiers.map(m => `${m.group}: ${m.option}`).join(" · ")}
                      </div>
                    )}
                    {c.note && <div className="muted" style={{ fontSize: "0.78rem", marginTop: 2 }}>Nota: {c.note}</div>}
                  </div>
                ))}
              </div>
            )}
            <div style={{ marginTop: 16, paddingTop: 16, borderTop: "1px solid var(--color-border)" }}>
              <div className="row" style={{ justifyContent: "space-between", marginBottom: 12 }}>
                <span style={{ fontWeight: 600 }}>Total</span>
                <span style={{ fontWeight: 700, fontSize: "1.3rem", color: "var(--color-primary)" }}>${total.toFixed(2)}</span>
              </div>
              <div className="row">
                <button className="btn btn-primary" style={{ flex: 1 }} disabled={cart.length === 0} onClick={sendOrder}>Enviar comanda</button>
                <button className="btn" onClick={() => setCart([])}>Limpiar</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === "Comandas" && (
        <div className="card">
          <h2 className="title">Comandas</h2>
          <p className="subtitle">{orders.length} comandas activas. Puedes imprimir cualquier comanda; las mesas se cobran cuando el mesero cierra la cuenta.</p>
          <div className="col" style={{ gap: 10 }}>
            {[...orders].sort((a, b) => b.createdAt - a.createdAt).map(o => {
              const svc = o.serviceType || (o.tableId ? "MESA" : "MOSTRADOR");
              return (
                <div key={o.orderId} className="card-flat" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
                  <div>
                    <strong>#{o.orderId.slice(0, 6)}</strong> · {serviceLabel(svc)} · {o.tableName} · {o.items.map(i => `${i.name} x${i.qty}`).join(", ")}
                    {o.accountClosed && <span className="badge" style={{ marginLeft: 8, background: "var(--color-success-soft)", color: "var(--color-success)" }}>Cuenta cerrada por mesero</span>}
                    {o.charged && <span className="badge" style={{ marginLeft: 8, background: "var(--color-primary-soft, #e0e7ff)", color: "var(--color-primary)" }}>Cobrado</span>}
                    {o.customerName && <div className="muted" style={{ fontSize: "0.8rem" }}>Cliente: {o.customerName}{o.customerPhone ? ` · ${o.customerPhone}` : ""}{o.customerAddress ? ` · ${o.customerAddress}` : ""}</div>}
                    {o.items.some(i => i.modifiers && Object.keys(i.modifiers).length) && (
                      <div className="muted" style={{ fontSize: "0.75rem" }}>
                        {o.items.map(i => i.modifiers ? Object.entries(i.modifiers).map(([g, v]) => `${g}: ${Array.isArray(v) ? v.join(", ") : v}`).join(" · ") : "").filter(Boolean).join(" | ")}
                      </div>
                    )}
                    <div className="muted" style={{ fontSize: "0.8rem", marginTop: 4 }}>
                      <span className="badge" style={statusStyle(o.status)}>{statusLabel(o.status)}</span>
                      {o.createdByName ? <span> · Enviado por {o.createdByName}</span> : null}
                      <span> · Total ${orderSubtotal([o]).toFixed(2)}</span>
                    </div>
                  </div>
                  <div className="row">
                    {o.status === "PENDIENTE" && (
                      <button className="btn btn-sm" onClick={() => updateStatus(o.orderId, "RECIBIDO")}>Recibido</button>
                    )}
                    {o.status === "RECIBIDO" && (
                      <button className="btn btn-sm" onClick={() => updateStatus(o.orderId, "PREPARANDO")}>En preparación</button>
                    )}
                    {o.status === "PREPARANDO" && (
                      <button className="btn btn-primary btn-sm" onClick={() => updateStatus(o.orderId, "LISTO")}>Listo para entregar</button>
                    )}
                    {o.status === "LISTO" && (
                      <button className="btn btn-primary btn-sm" onClick={() => updateStatus(o.orderId, "ENTREGADO")}>Entregado</button>
                    )}
                    {o.status !== "ENTREGADO" && o.status !== "CANCELADO" && (
                      <button className="btn btn-sm btn-danger" onClick={() => {
                        if (window.confirm(`¿Cancelar la comanda #${o.orderId.slice(0, 6)}?`)) updateStatus(o.orderId, "CANCELADO");
                      }}>Cancelar</button>
                    )}
                    {isTableOrder(o) ? (
                      <span className="muted" style={{ fontSize: "0.78rem" }}>
                        {o.accountClosed ? "Cuenta cerrada: cobrar en Cobros" : "El mesero debe cerrar la cuenta"}
                      </span>
                    ) : (!o.charged && o.status !== "CANCELADO" ? (
                      <button className="btn btn-primary btn-sm" onClick={() => openCharge([o], "Cobrar comanda")}>Cobrar</button>
                    ) : null)}
                    <button className="btn btn-sm" onClick={() => handlePrintOrders([o])}>Imprimir</button>
                    {o.tableId && (
                      <button className="btn btn-sm" onClick={() => {
                        if (window.confirm(`¿Liberar ${o.tableName} sin cobrar? Los pedidos de la mesa se quitarán del tablero.`)) closeTable(o.tableId);
                      }}>Liberar mesa</button>
                    )}
                  </div>
                </div>
              );
            })}
            {orders.length === 0 && <div className="empty"><div className="empty-icon">🧾</div>Sin comandas</div>}
          </div>
        </div>
      )}

      {tab === "Cobros" && (
        <div className="col">
          <div className="card">
            <h2 className="title">Cuentas cerradas por meseros</h2>
            <p className="subtitle">Mesas que los meseros cerraron y están listas para cobrar e imprimir.</p>
            <div className="col" style={{ gap: 10 }}>
              {closedAccounts.map(acc => (
                <div key={acc.tableId} className="card-flat">
                  <div className="row" style={{ justifyContent: "space-between", marginBottom: 6 }}>
                    <strong>{acc.tableName} · {acc.orders.length} pedido(s)</strong>
                    <strong>${orderSubtotal(acc.orders).toFixed(2)}</strong>
                  </div>
                  <div className="muted" style={{ fontSize: "0.82rem", marginBottom: 8 }}>
                    {acc.orders.flatMap(o => o.items).map(i => `${i.name} x${i.qty}`).join(", ")}
                  </div>
                  <div className="row">
                    <button className="btn btn-primary btn-sm" onClick={() => openCharge(acc.orders, `Cobrar ${acc.tableName}`)}>Cobrar e imprimir</button>
                    <button className="btn btn-sm" onClick={() => handlePrintOrders(acc.orders)}>Imprimir comandas</button>
                  </div>
                </div>
              ))}
              {closedAccounts.length === 0 && <div className="empty" style={{ padding: 20 }}><div className="empty-icon">💵</div>No hay cuentas cerradas por meseros</div>}
            </div>
          </div>

          <div className="card">
            <h2 className="title">Cuentas abiertas por mesa</h2>
            <p className="subtitle">El cobro se realiza hasta que el mesero cierra la cuenta. Puedes imprimir las comandas para preparar el cobro.</p>
            <div className="col" style={{ gap: 10 }}>
              {openTableAccounts.map(acc => (
                <div key={acc.tableId} className="card-flat">
                  <div className="row" style={{ justifyContent: "space-between", marginBottom: 6 }}>
                    <strong>{acc.tableName} · {acc.orders.length} pedido(s)</strong>
                    <strong>${orderSubtotal(acc.orders).toFixed(2)}</strong>
                  </div>
                  <div className="muted" style={{ fontSize: "0.82rem", marginBottom: 8 }}>
                    {acc.orders.flatMap(o => o.items).map(i => `${i.name} x${i.qty}`).join(", ")}
                  </div>
                  <div className="row" style={{ justifyContent: "space-between" }}>
                    <span className="muted" style={{ fontSize: "0.78rem" }}>Cuenta abierta: esperando cierre del mesero</span>
                    <button className="btn btn-sm" onClick={() => handlePrintOrders(acc.orders)}>Imprimir comandas</button>
                  </div>
                </div>
              ))}
              {openTableAccounts.length === 0 && <div className="empty" style={{ padding: 20 }}>Sin cuentas abiertas de mesa</div>}
            </div>
          </div>

          <div className="card">
            <h2 className="title">Para llevar, domicilio y mostrador</h2>
            <p className="subtitle">Pedidos que no son de mesa, listos para cobrar cuando cocina termine o al momento.</p>
            <div className="col" style={{ gap: 10 }}>
              {counterOrders.map(o => (
                <div key={o.orderId} className="card-flat">
                  <div className="row" style={{ justifyContent: "space-between", marginBottom: 6 }}>
                    <strong>#{o.orderId.slice(0, 6)} · {serviceLabel(o.serviceType || "MOSTRADOR")} · {o.tableName}</strong>
                    <strong>${orderSubtotal([o]).toFixed(2)}</strong>
                  </div>
                  <div className="muted" style={{ fontSize: "0.82rem", marginBottom: 4 }}>
                    {o.items.map(i => `${i.name} x${i.qty}`).join(", ")}
                  </div>
                  {o.customerName && (
                    <div className="muted" style={{ fontSize: "0.8rem", marginBottom: 6 }}>
                      {o.customerName}{o.customerPhone ? ` · ${o.customerPhone}` : ""}{o.customerAddress ? ` · ${o.customerAddress}` : ""}
                    </div>
                  )}
                  <div className="row">
                    <button className="btn btn-primary btn-sm" onClick={() => openCharge([o], "Cobrar pedido")}>Cobrar e imprimir</button>
                    <button className="btn btn-sm" onClick={() => handlePrintOrders([o])}>Imprimir comanda</button>
                  </div>
                </div>
              ))}
              {counterOrders.length === 0 && <div className="empty" style={{ padding: 20 }}>Sin pedidos para llevar / domicilio / mostrador</div>}
            </div>
          </div>
        </div>
      )}

      {tab === "Catalogo" && (
        <div className="col">
          <div className="card">
            <h2 className="title">Catálogo</h2>
            <p className="subtitle">Agrega, edita o elimina productos. Se sincronizan con mesero y cocina.</p>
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
                <div className="row" style={{ gap: 8, marginBottom: 8 }}>
                  <select className="select" style={{ flex: 2 }} value={recipeInvId} onChange={e => setRecipeInvId(e.target.value)}>
                    <option value="">Selecciona insumo</option>
                    {inventory.map(i => <option key={i.id} value={i.id}>{i.name} ({i.unit})</option>)}
                  </select>
                  <input className="input" style={{ flex: 1 }} inputMode="decimal" placeholder="Cantidad" value={recipeQty} onChange={e => setRecipeQty(e.target.value.replace(/[^0-9.,]/g, ""))} />
                  <button className="btn btn-sm" onClick={addRecipeItem}>Agregar</button>
                </div>
                {prodRecipe.length > 0 && (
                  <div className="col" style={{ gap: 6 }}>
                    {prodRecipe.map(r => {
                      const it = inventory.find(i => i.id === r.inventoryId);
                      return (
                        <div key={r.inventoryId} className="row" style={{ justifyContent: "space-between", padding: "6px 8px", background: "var(--color-surface-2)", borderRadius: "var(--radius-sm)" }}>
                          <span>{it?.name || r.inventoryId} · {r.qty} {it?.unit}</span>
                          <button className="btn btn-ghost btn-sm" onClick={() => setProdRecipe(prev => prev.filter(x => x.inventoryId !== r.inventoryId))}>✕</button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
            <div className="row" style={{ marginTop: 12 }}>
              <button className="btn btn-primary" onClick={handleSaveProduct}>{editingProduct ? "Guardar cambios" : "Agregar producto"}</button>
              {editingProduct && <button className="btn" onClick={resetProductForm}>Cancelar edición</button>}
            </div>
          </div>
          <div className="card">
            <h3 className="title" style={{ fontSize: "1.05rem" }}>Productos ({products.length})</h3>
            <div className="col" style={{ gap: 8, marginTop: 10 }}>
              {products.map(p => (
                <div key={p.name} className="card-flat" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                  <span><span style={{ fontSize: "1.3rem", marginRight: 8 }}>{p.icon}</span><strong>{p.name}</strong> · ${Number(p.price).toFixed(2)}{p.recipe && p.recipe.length > 0 && <span className="muted" style={{ fontSize: "0.78rem" }}> · {p.recipe.length} insumo(s)</span>}</span>
                  <span className="row">
                    <button className="btn btn-sm" onClick={() => handleEditProduct(p)}>Editar</button>
                    <button className="btn btn-sm btn-danger" onClick={() => handleDeleteProduct(p)}>Eliminar</button>
                  </span>
                </div>
              ))}
              {products.length === 0 && <div className="empty" style={{ padding: 20 }}>Sin productos</div>}
            </div>
          </div>
        </div>
      )}

      {tab === "Inventario" && (
        <div className="col">
          <div className="card">
            <h2 className="title">Inventario</h2>
            <p className="subtitle">Controla insumos y existencias. Los insumos bajo mínimo se marcan en rojo.</p>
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
            <div className="row" style={{ marginTop: 12 }}>
              <button className="btn btn-primary" onClick={handleAddInventory}>Agregar insumo</button>
            </div>
          </div>
          {inventory.some(i => i.qty <= i.minStock) && (
            <div className="card" style={{ borderColor: "var(--color-danger)" }}>
              <h3 className="title" style={{ fontSize: "1.05rem", color: "var(--color-danger)" }}>Stock bajo</h3>
              <p className="subtitle">Los siguientes insumos están en o por debajo del mínimo.</p>
              <ul style={{ margin: "8px 0 0", paddingLeft: 18 }}>
                {inventory.filter(i => i.qty <= i.minStock).map(i => (
                  <li key={i.id}>{i.name}: {i.qty} {i.unit} (mínimo {i.minStock})</li>
                ))}
              </ul>
            </div>
          )}
          <div className="card">
            <h3 className="title" style={{ fontSize: "1.05rem" }}>Lista sugerida de compra</h3>
            <p className="subtitle">Insumos a reponer para volver al stock mínimo.</p>
            {inventory.filter(i => i.qty <= i.minStock).length === 0 ? (
              <p className="muted" style={{ margin: 0 }}>Sin sugerencias de compra.</p>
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
          </div>
          <div className="card">
            <h3 className="title" style={{ fontSize: "1.05rem" }}>Existencias ({inventory.length})</h3>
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
                          <span className="row" style={{ gap: 6 }}>
                            <button className="btn btn-sm" onClick={() => adjustInventory(item.id, -1)}>−1</button>
                            <button className="btn btn-sm" onClick={() => adjustInventory(item.id, 1)}>+1</button>
                            <button className="btn btn-sm" onClick={() => adjustInventory(item.id, 10)}>+10</button>
                          </span>
                        </td>
                        <td><button className="btn btn-sm btn-danger" onClick={() => deleteInventory(item.id)}>Eliminar</button></td>
                      </tr>
                    );
                  })}
                  {inventory.length === 0 && <tr><td colSpan={5} className="empty" style={{ padding: 20 }}>Sin insumos registrados</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === "Clientes" && (
        <div className="col">
          <div className="card">
            <h2 className="title">Clientes</h2>
            <p className="subtitle">Registra clientes para entregas a domicilio y seguimiento.</p>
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
            <div className="row" style={{ marginTop: 12 }}>
              <button className="btn btn-primary" onClick={handleAddCustomer}>Agregar cliente</button>
            </div>
          </div>
          <div className="card">
            <h3 className="title" style={{ fontSize: "1.05rem" }}>Lista de clientes ({customers.length})</h3>
            <div className="col" style={{ gap: 8, marginTop: 10 }}>
              {customers.map(c => (
                <div key={c.id} className="card-flat" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                  <div>
                    <strong>{c.name}</strong>
                    {c.phone && <span className="muted"> · {c.phone}</span>}
                    {c.address && <div className="muted" style={{ fontSize: "0.82rem" }}>{c.address}</div>}
                    {c.notes && <div className="muted" style={{ fontSize: "0.82rem" }}>{c.notes}</div>}
                  </div>
                  <button className="btn btn-sm btn-danger" onClick={() => deleteCustomer(c.id)}>Eliminar</button>
                </div>
              ))}
              {customers.length === 0 && <div className="empty" style={{ padding: 20 }}>Sin clientes registrados</div>}
            </div>
          </div>
        </div>
      )}

      {tab === "Reportes" && (
        <div className="col">
          <div className="card">
            <div className="row" style={{ justifyContent: "space-between", marginBottom: 8 }}>
              <div>
                <h2 className="title">Reportes</h2>
                <p className="subtitle" style={{ marginBottom: 0 }}>Ventas cobradas desde caja.</p>
              </div>
              <div className="row">
                <button className={"nav-pill" + (reportRange === "today" ? " active" : "")} onClick={() => setReportRange("today")}>Hoy</button>
                <button className={"nav-pill" + (reportRange === "all" ? " active" : "")} onClick={() => setReportRange("all")}>Todas</button>
              </div>
            </div>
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
          </div>
          <div className="grid grid-2">
            <div className="card">
              <h3 className="title" style={{ fontSize: "1.05rem" }}>Por método de pago</h3>
              <div className="col" style={{ gap: 8, marginTop: 8 }}>
                {reportByPayment.map(([m, v]) => (
                  <div key={m} className="row" style={{ justifyContent: "space-between" }}><span>{m}</span><strong>${v.toFixed(2)}</strong></div>
                ))}
                {reportByPayment.length === 0 && <p className="muted" style={{ margin: 0 }}>Sin ventas en este periodo</p>}
              </div>
            </div>
            <div className="card">
              <h3 className="title" style={{ fontSize: "1.05rem" }}>Productos más vendidos</h3>
              <div className="col" style={{ gap: 8, marginTop: 8 }}>
                {reportTopProducts.map(([name, d]) => (
                  <div key={name} className="row" style={{ justifyContent: "space-between" }}><span>{name} x{d.qty}</span><strong>${d.total.toFixed(2)}</strong></div>
                ))}
                {reportTopProducts.length === 0 && <p className="muted" style={{ margin: 0 }}>Sin productos vendidos</p>}
              </div>
            </div>
          </div>
          <div className="card">
            <h3 className="title" style={{ fontSize: "1.05rem" }}>Ventas recientes</h3>
            <div className="col" style={{ gap: 8, marginTop: 10 }}>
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
            </div>
          </div>
        </div>
      )}

      {tab === "Ajustes" && (
        <div className="col">
          <div className="nav" style={{ marginBottom: 0 }}>
            {SETTINGS_TABS.map(st => (
              <button key={st.id} className={"nav-pill" + (settingsTab === st.id ? " active" : "")} onClick={() => setSettingsTab(st.id)}>
                {st.label}
              </button>
            ))}
          </div>

          {settingsTab === "usuario" && (
            <div className="col">
              <div className="card">
                <h2 className="title">Usuario y contraseña</h2>
                <p className="subtitle">Usuario actual: <strong>{user.username}</strong>. Para cambiar el usuario o la contraseña se solicita la clave maestra.</p>
                <button className="btn btn-primary" onClick={() => askMaster("creds")}>Cambiar usuario o contraseña</button>
              </div>
              <div className="card">
                <h2 className="title">Arma tu pasta</h2>
                <p className="subtitle">Configura el precio base, ingredientes y opcionales con costo extra.</p>
                <div className="row" style={{ marginTop: 8 }}>
                  <button className="btn btn-primary" onClick={() => setPastaEditorOpen(true)}>Configurar pasta</button>
                  <span className="muted">Precio base actual: ${pastaBasePrice.toFixed(2)}</span>
                </div>
              </div>
            </div>
          )}

          {settingsTab === "impresora" && (
            <div className="col">
              <div className="card">
                <h2 className="title">Impresora térmica Bluetooth</h2>
              <p className="subtitle">Compatible con impresoras térmicas ESC/POS Bluetooth clásico y Bluetooth LE de 58 mm y 80 mm. Si tu impresora no corta o no imprime el logo, apaga esa opción aquí.</p>
              <div className="col" style={{ gap: 8, marginTop: 8 }}>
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
                <div className="col" style={{ gap: 4 }}>
                  <label className="row" style={{ gap: 8, cursor: "pointer", userSelect: "none" }}>
                    <input type="checkbox" checked={printer.cut} onChange={e => setPrinterOption("cut", e.target.checked)} />
                    <span>Cortar papel al terminar el ticket</span>
                  </label>
                  <label className="row" style={{ gap: 8, cursor: "pointer", userSelect: "none" }}>
                    <input type="checkbox" checked={printer.logoEnabled} onChange={e => setPrinterOption("logoEnabled", e.target.checked)} />
                    <span>Imprimir logo en los tickets</span>
                  </label>
                </div>
                <div className="row">
                  <button className="btn" disabled={printerBusy} onClick={refreshPrinters}>Buscar impresoras</button>
                  <button className="btn" onClick={handleOpenBluetooth}>Emparejar en Bluetooth</button>
                  <button className="btn btn-primary" disabled={printerBusy || !printer.address} onClick={handleTestPrint}>Imprimir ticket de prueba</button>
                </div>
                {printerMsg && <span className="muted">{printerMsg}</span>}
                <p className="muted" style={{ fontSize: "0.78rem" }}>Empareja cualquier impresora térmica desde Android y luego búscala aquí. La app intenta automáticamente Bluetooth clásico (SPP) y Bluetooth LE.</p>
              </div>
            </div>
            <div className="card">
              <h2 className="title">Logo para tickets</h2>
              <p className="subtitle">Se imprime en la parte superior de los tickets y comandas. Usa una imagen con fondo blanco o transparente.</p>
              <div className="col" style={{ gap: 10, marginTop: 8 }}>
                {logo && <img src={logo} alt="Logo" style={{ maxWidth: 220, maxHeight: 140, objectFit: "contain", background: "#fff", padding: 8, borderRadius: 10, border: "1px solid var(--color-border)" }} />}
                <div className="row">
                  <label className="btn btn-primary" style={{ cursor: "pointer" }}>
                    Seleccionar imagen
                    <input type="file" accept="image/*" style={{ display: "none" }} onChange={e => { void handleLogoFile(e.target.files?.[0] || null); e.target.value = ""; }} />
                  </label>
                  {logo && <button className="btn" onClick={handleRemoveLogo}>Quitar logo</button>}
                </div>
              </div>
            </div>
          </div>
          )}

          {settingsTab === "mesas" && (
            <div className="card">
              <h2 className="title">Mesas</h2>
              <p className="subtitle">Agrega y numera las mesas. El mesero elige la mesa al levantar el pedido.</p>
              <div className="col" style={{ gap: 8, marginTop: 8 }}>
                {tables.length === 0 ? (
                  <p className="muted" style={{ margin: 0 }}>No hay mesas configuradas.</p>
                ) : (
                  <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                    {tables.map(t => (
                      <span key={t.id} className="badge" style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                        {t.name}
                        <button className="btn btn-ghost btn-sm" style={{ padding: "0 4px" }} aria-label={`Quitar ${t.name}`} onClick={() => handleRemoveTable(t)}>✕</button>
                      </span>
                    ))}
                  </div>
                )}
                <div className="row">
                  <input className="input" placeholder="Número o nombre (ej. 2 o Terraza)" value={newTable} onChange={e => setNewTable(e.target.value)} onKeyDown={e => { if (e.key === "Enter") handleAddTable(); }} />
                  <button className="btn btn-primary" onClick={handleAddTable}>Agregar mesa</button>
                </div>
              </div>
            </div>
          )}

          {settingsTab === "propina" && (
            <div className="card">
              <h2 className="title">Propina por servicio</h2>
              <p className="subtitle">Activa el cobro de propina y define el porcentaje que se puede cobrar por el servicio.</p>
              <div className="col" style={{ gap: 12, marginTop: 8 }}>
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
                <div className="row">
                  <button className="btn btn-primary" onClick={handleSaveTip}>Guardar propina</button>
                  <span className="muted">Estado actual: {tipCfg.enabled ? `${tipCfg.percent}%` : "desactivada"}</span>
                </div>
              </div>
            </div>
          )}

          {settingsTab === "respaldo" && (
            <div className="col">
              <div className="card">
                <h2 className="title">Respaldo</h2>
                <p className="subtitle">Respalda absolutamente todo: usuario y contraseña, menú, mesas, inventario, clientes, impresora, logo, propina y todos los ajustes.</p>
                <div className="col" style={{ gap: 10, marginTop: 8 }}>
                  <div className="row">
                    <button className="btn btn-primary" onClick={handleBackupExport}>Guardar respaldo</button>
                    <button className="btn" onClick={() => backupFileRef.current?.click()}>Restaurar respaldo</button>
                    <input
                      ref={backupFileRef}
                      type="file"
                      accept="application/json,.json"
                      style={{ display: "none" }}
                      onChange={e => { void handleBackupImport(e.target.files?.[0] || null); e.target.value = ""; }}
                    />
                  </div>
                  <p className="muted" style={{ fontSize: "0.82rem", margin: 0 }}>Al guardar, Android te preguntará dónde guardar el archivo. Al restaurar, se reemplazará la configuración actual.</p>
                  {backupMsg && <span className="muted">{backupMsg}</span>}
                </div>
              </div>
              <div className="card">
                <h2 className="title">Datos demo</h2>
                <p className="subtitle">Agrega productos, mesas, inventario y clientes de ejemplo. Requiere la clave maestra.</p>
                <button className="btn btn-primary" onClick={() => askMaster("demo")}>Agregar datos demo</button>
              </div>
              <div className="card">
                <h2 className="title">Restablecer datos</h2>
                <p className="subtitle">Borra absolutamente todo, incluido usuario y contraseña, menú y cada ajuste. Deja la aplicación limpia para usar desde cero. Requiere la clave maestra.</p>
                <button className="btn btn-danger" onClick={() => askMaster("reset")}>Restablecer todo</button>
              </div>
            </div>
          )}

          {settingsTab === "acerca" && (
            <div className="card" style={{ textAlign: "center", padding: "36px 20px" }}>
              <div className="auth-logo" style={{ margin: "0 auto 16px" }}>RM</div>
              <h2 className="title" style={{ fontSize: "1.5rem" }}>Restaurant Movil</h2>
              <p className="subtitle" style={{ marginBottom: 22 }}>Sistema de gestión para restaurantes</p>
              <div className="card-flat" style={{ maxWidth: 520, margin: "0 auto", textAlign: "center" }}>
                <p style={{ margin: "0 0 10px", fontWeight: 700 }}>Software Desarrollado Por Nathanael Pacheco</p>
                <p style={{ margin: "0 0 12px" }}>
                  Contáctanos al <a href="tel:9861107921" style={{ fontWeight: 700 }}>986 110 7921</a>
                </p>
                <p className="muted" style={{ margin: 0 }}>Para Soporte Técnico o Creación de Aplicaciones a Tu Medida</p>
              </div>
              <p className="muted" style={{ marginTop: 22, fontSize: "0.8rem" }}>Versión 1.0.8</p>
            </div>
          )}
        </div>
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
            <div className="row" style={{ justifyContent: "space-between", marginBottom: 8 }}>
              <h2 className="title" style={{ fontSize: "1.15rem", margin: 0 }}>Cambiar usuario y contraseña</h2>
              <button className="btn btn-ghost btn-sm" onClick={() => { setCredOpen(false); setCredKey(""); }} aria-label="Cerrar">✕</button>
            </div>
            <p className="subtitle">Usuario actual: <strong>{user.username}</strong></p>
            <div className="col" style={{ gap: 10 }}>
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
              <div className="row" style={{ justifyContent: "flex-end", marginTop: 8 }}>
                <button className="btn" onClick={() => { setCredOpen(false); setCredKey(""); }}>Cancelar</button>
                <button className="btn btn-primary" disabled={credBusy} onClick={handleChangeCredentials}>{credBusy ? "Guardando..." : "Guardar cambios"}</button>
              </div>
            </div>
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
