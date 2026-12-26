import { registerPlugin, Capacitor } from "@capacitor/core";
import type { LanOrder, Sale } from "../types/lanSync";
import { loadLogo } from "./settingsConfig";

export type PaperWidth = "58" | "80";

export interface PrinterDevice {
  name: string;
  address: string;
  type?: string;
}

export interface PrinterSettings {
  width: PaperWidth;
  address: string;
  name: string;
  cut: boolean;
  logoEnabled: boolean;
}

interface NativeThermalPrinterPlugin {
  requestBluetoothPermission(): Promise<{ granted: boolean }>;
  listDevices(): Promise<{ ok: boolean; devices?: PrinterDevice[]; permissionDenied?: boolean; error?: string }>;
  printTicket(options: { address: string; data: string }): Promise<{ ok: boolean; error?: string; permissionDenied?: boolean; mode?: string }>;
  openBluetoothSettings(): Promise<{ ok: boolean }>;
}

const NativePrinter = registerPlugin<NativeThermalPrinterPlugin>("ThermalPrinter");

const WIDTH_KEY = "rp_printer_width";
const ADDRESS_KEY = "rp_printer_address";
const NAME_KEY = "rp_printer_name";
const CUT_KEY = "rp_printer_cut";
const LOGO_KEY = "rp_printer_logo";

export function isNativePrinterAvailable(): boolean {
  try { return Capacitor.isNativePlatform(); } catch { return false; }
}

export function loadPrinterSettings(): PrinterSettings {
  try {
    return {
      width: localStorage.getItem(WIDTH_KEY) === "80" ? "80" : "58",
      address: localStorage.getItem(ADDRESS_KEY) || "",
      name: localStorage.getItem(NAME_KEY) || "",
      cut: localStorage.getItem(CUT_KEY) !== "0",
      logoEnabled: localStorage.getItem(LOGO_KEY) !== "0",
    };
  } catch {
    return { width: "58", address: "", name: "", cut: true, logoEnabled: true };
  }
}

export function savePrinterSettings(s: Partial<PrinterSettings>) {
  if (s.width !== undefined) localStorage.setItem(WIDTH_KEY, s.width);
  if (s.address !== undefined) localStorage.setItem(ADDRESS_KEY, s.address);
  if (s.name !== undefined) localStorage.setItem(NAME_KEY, s.name);
  if (s.cut !== undefined) localStorage.setItem(CUT_KEY, s.cut ? "1" : "0");
  if (s.logoEnabled !== undefined) localStorage.setItem(LOGO_KEY, s.logoEnabled ? "1" : "0");
}

// ---------- ESC/POS ticket builder (ASCII only for maximum compatibility) ----------

const ESC = 0x1b;
const GS = 0x1d;

function asciiText(input: string): string {
  const normalized = (input ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  return normalized
    .replace(/¿/g, "?")
    .replace(/¡/g, "!")
    .replace(/€/g, "EUR")
    .replace(/[–—]/g, "-")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[^\x20-\x7E\n]/g, "");
}

function widthChars(width: PaperWidth): number {
  return width === "80" ? 48 : 32;
}

function dotsPerLine(width: PaperWidth): number {
  return width === "80" ? 576 : 384;
}

function wrapText(text: string, width: number): string[] {
  const out: string[] = [];
  for (const paragraph of asciiText(text).split("\n")) {
    let remaining = paragraph.trimEnd();
    if (!remaining) { out.push(""); continue; }
    while (remaining.length > width) {
      let end = remaining.lastIndexOf(" ", width);
      if (end <= 0) end = width;
      out.push(remaining.slice(0, end).trimEnd());
      remaining = remaining.slice(end).trimStart();
    }
    out.push(remaining);
  }
  return out;
}

export interface TicketItem {
  name: string;
  qty: number;
  unitPrice: number;
  detail?: string;
}

export interface TicketPair {
  label: string;
  value: string;
  bold?: boolean;
}

export interface TicketData {
  storeName?: string;
  title: string;
  meta?: string[];
  items?: TicketItem[];
  totals?: TicketPair[];
  total?: number;
  footer?: string;
  logo?: LogoRaster | null;
}

export interface LogoRaster {
  widthDots: number;
  heightDots: number;
  data: Uint8Array; // packed 1bpp, MSB first, 1 = black
}

/** Converts a data URL image into a 1-bit ESC/POS raster (GS v 0). */
export function imageToRaster(dataUrl: string, maxWidthDots: number, maxHeightDots = 192): Promise<LogoRaster | null> {
  return new Promise((resolve) => {
    try {
      const img = new Image();
      img.onload = () => {
        try {
          const iw = img.width || 1;
          const ih = img.height || 1;
          let widthDots = Math.min(maxWidthDots, iw);
          widthDots = Math.max(8, Math.floor(widthDots / 8) * 8);
          const scale = widthDots / iw;
          let heightDots = Math.max(1, Math.round(ih * scale));
          if (heightDots > maxHeightDots) heightDots = maxHeightDots;
          const canvas = document.createElement("canvas");
          canvas.width = widthDots;
          canvas.height = heightDots;
          const ctx = canvas.getContext("2d", { willReadFrequently: true });
          if (!ctx) { resolve(null); return; }
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, widthDots, heightDots);
          ctx.drawImage(img, 0, 0, widthDots, heightDots);
          const pixels = ctx.getImageData(0, 0, widthDots, heightDots).data;
          const bytesPerRow = widthDots / 8;
          const data = new Uint8Array(bytesPerRow * heightDots);
          for (let y = 0; y < heightDots; y++) {
            for (let x = 0; x < widthDots; x++) {
              const idx = (y * widthDots + x) * 4;
              const r = pixels[idx], g = pixels[idx + 1], b = pixels[idx + 2], a = pixels[idx + 3];
              // Treat transparent pixels as white.
              const lum = a < 32 ? 255 : 0.299 * r + 0.587 * g + 0.114 * b;
              if (lum < 150) {
                data[y * bytesPerRow + (x >> 3)] |= (0x80 >> (x & 7));
              }
            }
          }
          resolve({ widthDots, heightDots, data });
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = dataUrl;
    } catch {
      resolve(null);
    }
  });
}

const logoCache = new Map<string, LogoRaster | null>();

export async function loadLogoRaster(dataUrl: string, maxWidthDots: number): Promise<LogoRaster | null> {
  if (!dataUrl) return null;
  const key = dataUrl.slice(0, 64) + ":" + dataUrl.length + ":" + maxWidthDots;
  if (logoCache.has(key)) return logoCache.get(key) || null;
  const raster = await imageToRaster(dataUrl, maxWidthDots);
  logoCache.set(key, raster);
  return raster;
}

export function buildTicketBytes(ticket: TicketData, width: PaperWidth, opts: { cut?: boolean } = {}): Uint8Array {
  const cols = widthChars(width);
  const parts: number[] = [];
  const push = (s: string) => { for (let i = 0; i < s.length; i++) parts.push(s.charCodeAt(i) & 0xff); };
  const cmd = (...bytes: number[]) => parts.push(...bytes);
  const line = (text: string) => wrapText(text, cols).forEach((l) => push(l + "\n"));
  const pair = (left: string, right: string) => {
    const l = asciiText(left);
    const r = asciiText(right);
    if (l.length + r.length + 1 > cols) {
      line(l);
      push(r.padStart(cols) + "\n");
    } else {
      push(l + " ".repeat(cols - l.length - r.length) + r + "\n");
    }
  };

  cmd(ESC, 0x40); // initialize printer
  cmd(ESC, 0x74, 0x00); // code page 0 (PC437); text is plain ASCII

  if (ticket.logo && ticket.logo.widthDots > 0 && ticket.logo.heightDots > 0) {
    const r = ticket.logo;
    const bytesPerRow = r.widthDots / 8;
    cmd(ESC, 0x61, 0x01); // center
    cmd(GS, 0x76, 0x30, 0x00, bytesPerRow & 0xff, (bytesPerRow >> 8) & 0xff, r.heightDots & 0xff, (r.heightDots >> 8) & 0xff);
    for (let i = 0; i < r.data.length; i++) parts.push(r.data[i]);
    cmd(ESC, 0x64, 0x01); // feed 1
  }

  cmd(ESC, 0x61, 0x01); // center
  cmd(ESC, 0x45, 0x01); // bold on
  line(ticket.storeName || "RESTAURANT MOVIL");
  cmd(ESC, 0x45, 0x00); // bold off
  line(ticket.title);
  cmd(ESC, 0x61, 0x00); // left
  push("=".repeat(cols) + "\n");

  (ticket.meta || []).forEach((m) => line(m));

  if (ticket.items && ticket.items.length > 0) {
    push("-".repeat(cols) + "\n");
    for (const item of ticket.items) {
      pair(`${item.qty} x ${item.name}`, `$${(item.qty * item.unitPrice).toFixed(2)}`);
      if (item.detail) line("  " + item.detail);
    }
    push("-".repeat(cols) + "\n");
  }

  for (const row of ticket.totals || []) {
    if (row.bold) cmd(ESC, 0x45, 0x01);
    pair(row.label, row.value);
    if (row.bold) cmd(ESC, 0x45, 0x00);
  }

  if (typeof ticket.total === "number" && !(ticket.totals || []).some(r => r.bold)) {
    cmd(ESC, 0x45, 0x01);
    pair("TOTAL", `$${ticket.total.toFixed(2)}`);
    cmd(ESC, 0x45, 0x00);
  }

  if (ticket.footer) {
    push("=".repeat(cols) + "\n");
    cmd(ESC, 0x61, 0x01);
    line(ticket.footer);
    cmd(ESC, 0x61, 0x00);
  }

  cmd(ESC, 0x64, 0x03); // feed 3 lines
  if (opts.cut !== false) cmd(GS, 0x56, 0x42, 0x00); // partial cut with feed
  return new Uint8Array(parts);
}

export function escposTicket(lines: string[], width: PaperWidth = "58"): Uint8Array {
  return buildTicketBytes({ title: "Ticket de prueba", footer: lines.join("\n") }, width);
}

export function buildTestTicket(width: PaperWidth, logo?: LogoRaster | null, opts: { cut?: boolean } = {}): Uint8Array {
  return buildTicketBytes({
    logo,
    title: "Ticket de prueba",
    meta: [
      `Fecha: ${new Date().toLocaleString("es-MX")}`,
      `Papel: ${width} mm (${widthChars(width)} caracteres)`,
    ],
    items: [{ name: "Producto de prueba", qty: 1, unitPrice: 10 }],
    total: 10,
    footer: "Impresora configurada correctamente",
  }, width, opts);
}

export function buildOrderTicket(order: LanOrder, width: PaperWidth, logo?: LogoRaster | null, opts: { cut?: boolean } = {}): Uint8Array {
  const items: TicketItem[] = order.items.map((it) => {
    const detailParts: string[] = [];
    if (it.modifiers) {
      Object.entries(it.modifiers).forEach(([g, v]) => detailParts.push(`${g}: ${Array.isArray(v) ? v.join(", ") : v}`));
    }
    if (it.notes) detailParts.push(`Nota: ${it.notes}`);
    return { name: it.name, qty: it.qty, unitPrice: it.unitPrice, detail: detailParts.join(" | ") };
  });
  const total = order.items.reduce((sum, it) => sum + it.unitPrice * it.qty, 0);
  const svc = order.serviceType || (order.tableId ? "MESA" : "MOSTRADOR");
  const meta: string[] = [
    `Pedido: #${order.orderId.slice(0, 8)}`,
    `Tipo: ${serviceLabel(svc)}`,
  ];
  if (order.tableId && order.tableName) meta.push(`Mesa: ${order.tableName}`);
  if (order.customerName) meta.push(`Cliente: ${order.customerName}`);
  if (order.customerPhone) meta.push(`Tel: ${order.customerPhone}`);
  if (order.customerAddress) meta.push(`Dir: ${order.customerAddress}`);
  meta.push(`Enviado por: ${order.createdByName}`);
  meta.push(`Fecha: ${new Date(order.createdAt || Date.now()).toLocaleString("es-MX")}`);
  return buildTicketBytes({
    logo,
    title: "Comanda",
    meta,
    items,
    total,
    footer: "Restaurant Movil",
  }, width, opts);
}

export function buildSaleTicket(sale: Sale, width: PaperWidth, logo?: LogoRaster | null, opts: { cut?: boolean } = {}): Uint8Array {
  const items: TicketItem[] = sale.items.map((it) => {
    const detailParts: string[] = [];
    if (it.modifiers) {
      Object.entries(it.modifiers).forEach(([g, v]) => detailParts.push(`${g}: ${Array.isArray(v) ? v.join(", ") : v}`));
    }
    if (it.notes) detailParts.push(`Nota: ${it.notes}`);
    return { name: it.name, qty: it.qty, unitPrice: it.unitPrice, detail: detailParts.join(" | ") };
  });
  const meta: string[] = [
    `Folio: ${sale.saleId.slice(0, 8)}`,
    sale.serviceType ? `Tipo: ${serviceLabel(sale.serviceType)}` : "",
  ].filter(Boolean) as string[];
  if (sale.tableName) meta.push(`Mesa: ${sale.tableName}`);
  if (sale.customerName) meta.push(`Cliente: ${sale.customerName}`);
  meta.push(`Atendió: ${sale.createdByName}`);
  meta.push(`Fecha: ${new Date(sale.createdAt || Date.now()).toLocaleString("es-MX")}`);
  const totals: TicketPair[] = [
    { label: "Subtotal", value: `$${sale.subtotal.toFixed(2)}` },
  ];
  if (sale.discountAmount > 0) {
    const dLabel = sale.discountType === "PERCENT" ? `Descuento (${sale.discountValue || 0}%)` : "Descuento";
    totals.push({ label: dLabel, value: `-$${sale.discountAmount.toFixed(2)}` });
  }
  if (sale.tipAmount > 0) totals.push({ label: "Propina", value: `$${sale.tipAmount.toFixed(2)}` });
  totals.push({ label: "TOTAL", value: `$${sale.total.toFixed(2)}`, bold: true });
  if (sale.receivedAmount && sale.receivedAmount > 0) {
    totals.push({ label: "Recibido", value: `$${sale.receivedAmount.toFixed(2)}` });
    totals.push({ label: "Cambio", value: `$${(sale.changeAmount || 0).toFixed(2)}` });
  }
  totals.push({ label: "Pago", value: sale.paymentMethod });
  return buildTicketBytes({
    logo,
    title: "Ticket de venta",
    meta,
    items,
    totals,
    footer: "Gracias por su visita",
  }, width, opts);
}

function serviceLabel(t: string): string {
  return t === "MESA" ? "En mesa" : t === "LLEVAR" ? "Para llevar" : t === "DOMICILIO" ? "A domicilio" : "Mostrador";
}

// ---------- Native Bluetooth printing ----------

export async function requestPrinterPermission(): Promise<boolean> {
  if (!isNativePrinterAvailable()) return false;
  try {
    const r = await NativePrinter.requestBluetoothPermission();
    return !!r?.granted;
  } catch {
    return false;
  }
}

export async function listBluetoothPrinters(): Promise<{ ok: boolean; devices: PrinterDevice[]; message?: string }> {
  if (!isNativePrinterAvailable()) {
    return { ok: false, devices: [], message: "Bluetooth solo está disponible en la app Android." };
  }
  try {
    let res = await NativePrinter.listDevices();
    if (res?.permissionDenied) {
      const granted = await requestPrinterPermission();
      if (granted) res = await NativePrinter.listDevices();
    }
    if (res?.permissionDenied) {
      return { ok: false, devices: [], message: "Permiso Bluetooth denegado. Actívalo en los ajustes de la app." };
    }
    if (res?.ok) return { ok: true, devices: res.devices || [] };
    return { ok: false, devices: [], message: res?.error || "No se pudieron leer las impresoras Bluetooth." };
  } catch (e: any) {
    return { ok: false, devices: [], message: "No se pudo acceder a Bluetooth: " + (e?.message || e) };
  }
}

export async function openBluetoothSettings(): Promise<void> {
  if (!isNativePrinterAvailable()) return;
  try { await NativePrinter.openBluetoothSettings(); } catch { /* ignore */ }
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

async function sendBytes(bytes: Uint8Array, settings: PrinterSettings): Promise<string> {
  if (!settings.address) return "Selecciona una impresora Bluetooth.";
  if (!isNativePrinterAvailable()) return "La impresión Bluetooth solo funciona en la app Android.";
  try {
    const granted = await requestPrinterPermission();
    if (!granted) return "Permiso Bluetooth denegado. Actívalo en los ajustes de la app.";
    let res = await NativePrinter.printTicket({ address: settings.address, data: bytesToBase64(bytes) });
    if (res?.permissionDenied) {
      const retry = await requestPrinterPermission();
      if (retry) res = await NativePrinter.printTicket({ address: settings.address, data: bytesToBase64(bytes) });
    }
    if (res?.ok) {
      const mode = res.mode === "BLE" ? " (Bluetooth LE)" : res.mode === "SPP" ? " (Bluetooth clásico)" : "";
      return "Ticket enviado a la impresora" + mode + ".";
    }
    return res?.error || "No se pudo enviar el ticket. Verifica que la impresora esté encendida y emparejada.";
  } catch (e: any) {
    return "Error de impresión: " + (e?.message || e);
  }
}

async function logoFor(cfg: PrinterSettings): Promise<LogoRaster | null> {
  if (!cfg.logoEnabled) return null;
  return loadLogoRaster(loadLogo(), dotsPerLine(cfg.width));
}

export async function printTestTicket(settings?: PrinterSettings): Promise<string> {
  const cfg = settings || loadPrinterSettings();
  const logo = await logoFor(cfg);
  return sendBytes(buildTestTicket(cfg.width, logo, { cut: cfg.cut }), cfg);
}

export async function printOrderTicket(order: LanOrder, settings?: PrinterSettings): Promise<string> {
  const cfg = settings || loadPrinterSettings();
  const logo = await logoFor(cfg);
  return sendBytes(buildOrderTicket(order, cfg.width, logo, { cut: cfg.cut }), cfg);
}

export async function printSaleTicket(sale: Sale, settings?: PrinterSettings): Promise<string> {
  const cfg = settings || loadPrinterSettings();
  const logo = await logoFor(cfg);
  return sendBytes(buildSaleTicket(sale, cfg.width, logo, { cut: cfg.cut }), cfg);
}
