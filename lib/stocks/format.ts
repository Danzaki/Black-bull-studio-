import type { Stock, StocksData } from '@/lib/baseStocks';

export const MIN_LIQ = 10_000;

const HUES = [210, 262, 330, 25, 160, 190, 45, 290];

export const RISKS = [
  'Only for people in eligible countries outside the U.S. Check the rules where you live.',
  'The issuer can block addresses, for example sanctioned ones. A blocked transfer fails.',
  'The issuer can pause some functions of the token.',
  'The reference price follows US market hours. The DEX price moves day and night, so gaps at night and on weekends are normal.',
  'During a dividend or a split, the reference price freezes for a while.',
  "Our usual scanner cannot read these tokens because they have no normal contract code. We check them against Coinbase's official list instead.",
];

export const tick = (s: Stock) => s.symbol.replace(/c$/, '');

export function monogramHue(sym: string): number {
  let h = 0;
  for (let i = 0; i < sym.length; i++) h = (h * 31 + sym.charCodeAt(i)) % 997;
  return HUES[h % HUES.length];
}

export function gapText(s: Stock): string {
  if (s.premiumPct === null) return '--';
  return (s.premiumPct >= 0 ? '+' : '') + s.premiumPct.toFixed(2) + '%';
}

export function isStocksData(v: unknown): v is StocksData {
  return typeof v === 'object' && v !== null && Array.isArray((v as { stocks?: unknown }).stocks);
}

export function logoSources(s: Stock): string[] {
  const t = tick(s).toUpperCase().replace(/[^A-Z0-9.]/g, '');
  const list: string[] = [];
  if (s.iconUrl) list.push(s.iconUrl);
  if (t) {
    list.push('https://assets.parqet.com/logos/symbol/' + t + '?format=png');
    list.push('https://financialmodelingprep.com/image-stock/' + t + '.png');
  }
  return list;
}
