import type { StocksData } from '@/lib/baseStocks';
import { isStocksData } from '@/lib/stocks/format';

let cached: StocksData | null = null;

const STORAGE_KEY = 'bb-stocks-cache-v1';

export function getCachedStocks(): StocksData | null {
  if (cached) return cached;

  if (typeof window === 'undefined') return null;

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;

    const parsed: unknown = JSON.parse(raw);
    if (!isStocksData(parsed)) return null;

    cached = parsed;
    return cached;
  } catch {
    return null;
  }
}

export function setCachedStocks(data: StocksData): void {
  cached = data;

  if (typeof window === 'undefined') return;

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Keep the in-memory cache if browser storage is unavailable.
  }
}
