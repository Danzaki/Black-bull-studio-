import type { StocksData } from '@/lib/baseStocks';

let cached: StocksData | null = null;

export function getCachedStocks(): StocksData | null {
  return cached;
}

export function setCachedStocks(data: StocksData): void {
  cached = data;
}
