import { PASTA_CATEGORIES, PASTA_EXTRAS, PASTA_BASE_PRICE } from "./pastaService";
import type { PastaCategory, PastaExtra } from "./pastaService";
export type { PastaExtra };

export interface PastaConfig {
  basePrice: number;
  categories: PastaCategory[];
  extras: PastaExtra[];
}

const KEY = "rp_pasta_config";

export function defaultPastaConfig(): PastaConfig {
  return {
    basePrice: PASTA_BASE_PRICE,
    categories: JSON.parse(JSON.stringify(PASTA_CATEGORIES)),
    extras: JSON.parse(JSON.stringify(PASTA_EXTRAS)),
  };
}

export function loadPastaConfig(): PastaConfig {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.basePrice === "number" && Array.isArray(parsed.categories) && Array.isArray(parsed.extras)) {
        return parsed as PastaConfig;
      }
    }
  } catch { /* ignore */ }
  return defaultPastaConfig();
}

export function savePastaConfig(cfg: PastaConfig) {
  localStorage.setItem(KEY, JSON.stringify(cfg));
}

export function resetPastaConfig() {
  localStorage.removeItem(KEY);
}