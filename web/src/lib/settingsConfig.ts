// Tip / service charge settings (CAJA).
export interface TipConfig {
  enabled: boolean;
  percent: number; // suggested / allowed service charge percentage
}

const TIP_KEY = "rp_tip_config";

export function defaultTipConfig(): TipConfig {
  return { enabled: false, percent: 10 };
}

export function loadTipConfig(): TipConfig {
  try {
    const raw = localStorage.getItem(TIP_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      if (p && typeof p === "object") {
        return {
          enabled: !!p.enabled,
          percent: Math.max(0, Math.min(100, Number(p.percent) || 0)),
        };
      }
    }
  } catch { /* ignore */ }
  return defaultTipConfig();
}

export function saveTipConfig(cfg: TipConfig) {
  const clean: TipConfig = {
    enabled: !!cfg.enabled,
    percent: Math.max(0, Math.min(100, Number(cfg.percent) || 0)),
  };
  localStorage.setItem(TIP_KEY, JSON.stringify(clean));
}

// Business profile (name, address, whatsapp) for the restaurant.
export interface BusinessConfig {
  name: string;
  address: string;
  whatsapp: string;
}

const BUSINESS_KEY = "rp_business";

export function defaultBusinessConfig(): BusinessConfig {
  return { name: "", address: "", whatsapp: "" };
}

export function loadBusinessConfig(): BusinessConfig {
  try {
    const raw = localStorage.getItem(BUSINESS_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      if (p && typeof p === "object") {
        return {
          name: typeof p.name === "string" ? p.name : "",
          address: typeof p.address === "string" ? p.address : "",
          whatsapp: typeof p.whatsapp === "string" ? p.whatsapp : "",
        };
      }
    }
  } catch { /* ignore */ }
  return defaultBusinessConfig();
}

export function saveBusinessConfig(cfg: BusinessConfig) {
  const clean: BusinessConfig = {
    name: (cfg.name || "").trim(),
    address: (cfg.address || "").trim(),
    whatsapp: (cfg.whatsapp || "").trim(),
  };
  localStorage.setItem(BUSINESS_KEY, JSON.stringify(clean));
  try { window.dispatchEvent(new CustomEvent("rp:business-changed")); } catch { /* ignore */ }
}

// Logo for printed tickets (data URL).
const LOGO_KEY = "rp_logo";

export function loadLogo(): string {
  try { return localStorage.getItem(LOGO_KEY) || ""; } catch { return ""; }
}

export function saveLogo(dataUrl: string) {
  if (!dataUrl) localStorage.removeItem(LOGO_KEY);
  else localStorage.setItem(LOGO_KEY, dataUrl);
  try { window.dispatchEvent(new CustomEvent("rp:business-changed")); } catch { /* ignore */ }
}

/** Resize an image file to a small PNG/JPG data URL so it fits in localStorage. */
export function readLogoFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("No se pudo leer la imagen"));
    reader.onload = () => {
      const src = String(reader.result || "");
      const img = new Image();
      img.onerror = () => reject(new Error("Imagen no válida"));
      img.onload = () => {
        try {
          const maxW = 320;
          const scale = Math.min(1, maxW / img.width);
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          if (!ctx) { resolve(src); return; }
          // White background so transparent logos print correctly.
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL("image/jpeg", 0.85));
        } catch {
          resolve(src);
        }
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}
