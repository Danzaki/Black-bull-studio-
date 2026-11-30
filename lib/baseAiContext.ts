export const cleanSym = (v: unknown, max = 12) => String(v ?? '').replace(/[^A-Za-z0-9]/g, '').slice(0, max) || 'unknown';

const num = (v: unknown, d = 2) => {
  const x = Number(v);
  return Number.isFinite(x) ? x.toFixed(d) : 'n/a';
};

const usd = (v: unknown) => {
  const x = Number(v);
  return Number.isFinite(x) && x > 0 ? '$' + Math.round(x).toLocaleString('en-US') : 'n/a';
};

const pct = (v: unknown) => (v === null || v === undefined || Number.isNaN(Number(v)) ? 'n/a' : num(v, 1) + '%');

export function tokenContext(p: {
  symbol?: string | null;
  address: string;
  hasSecurity: boolean;
  level: string;
  reasons: string[];
  buyTax?: number | null;
  sellTax?: number | null;
  ownerPct?: number | null;
  creatorPct?: number | null;
  holderCount?: number | null;
  topShare: number;
  liquidity?: number | null;
  marketCap?: number | null;
  volume24h?: number | null;
  price?: number | null;
  official: string | null;
  impostor: string | null;
}): string {
  const l = [
    'Base token check. Numbers were computed by Black Bull. The verdict level comes from the GoPlus security provider.',
    'Token symbol (untrusted label): ' + cleanSym(p.symbol),
    'Address: ' + p.address,
  ];
  if (p.hasSecurity) {
    l.push('Verdict level: ' + p.level + ' (safe, caution, warning or danger)');
    l.push('Red flags: ' + (p.reasons.length ? p.reasons.join('; ') : 'none found'));
    l.push('Buy tax: ' + pct(p.buyTax) + '. Sell tax: ' + pct(p.sellTax));
    l.push('Owner share: ' + pct(p.ownerPct) + '. Creator share: ' + pct(p.creatorPct));
    l.push('Holders: ' + (p.holderCount ? p.holderCount : 'n/a') + '. Top holders shown own ' + p.topShare.toFixed(1) + '% of supply');
  } else {
    l.push('Security data: none available from the provider. This does not mean the token is safe.');
  }
  l.push('Price: ' + (p.price ? '$' + p.price : 'n/a') + '. Liquidity: ' + usd(p.liquidity) + '. Market cap: ' + usd(p.marketCap) + '. 24h volume: ' + usd(p.volume24h));
  if (p.official) l.push("Official Coinbase tokenized stock: yes. Name from Coinbase's list: " + p.official + '. These tokens have no normal contract code, so the scanner may show no data.');
  if (p.impostor) l.push("IMPOSTOR WARNING: this address is not in Coinbase's official list, but its ticker matches the official stock " + cleanSym(p.impostor) + '. Coinbase did not issue it.');
  return l.join('\n');
}

export function walletContext(p: {
  totalUsd: number;
  eth: number;
  flagged: number;
  hidden: number;
  tokens: { symbol: string; valueUsd: number; level: string; risks: string[] }[];
}): string {
  const l = [
    'Base wallet scan. Numbers were computed by Black Bull. Token levels come from the GoPlus security provider.',
    'Wallet value: ' + usd(p.totalUsd) + '. ETH: ' + num(p.eth, 4),
    'Tokens flagged risky or dangerous: ' + p.flagged + ' of ' + p.tokens.length + ' checked (top tokens by value)',
    'Hidden tokens without a market price (often spam airdrops): ' + p.hidden,
  ];
  for (const t of p.tokens.slice(0, 10)) {
    l.push('- ' + cleanSym(t.symbol, 10) + ' (untrusted label): ' + usd(t.valueUsd) + ', level ' + t.level + (t.risks.length ? ', flags: ' + t.risks.join('; ') : ''));
  }
  return l.join('\n');
}

export function stockContext(p: {
  symbol: string;
  name: string;
  navPrice: number | null;
  navAgeMin: number | null;
  dexPrice: number | null;
  premiumPct: number | null;
  liquidity: number;
  volume24h: number;
  multiplier: number | null;
  supply: number | null;
  paused: boolean;
  market: string;
}): string {
  return [
    "Coinbase tokenized stock on Base (this address is in Coinbase's official list).",
    'Ticker: ' + cleanSym(p.symbol) + '. Company: ' + String(p.name).replace(/[^A-Za-z0-9 .,&-]/g, '').slice(0, 40),
    'Reference price (NAV from Chainlink): ' + (p.navPrice ? '$' + p.navPrice.toFixed(2) : 'not published') + ', updated ' + (p.navAgeMin === null ? 'n/a' : p.navAgeMin + ' minutes ago'),
    'DEX price: ' + (p.dexPrice ? '$' + p.dexPrice.toFixed(2) : 'no price found') + '. Gap vs reference: ' + (p.premiumPct === null ? 'n/a' : (p.premiumPct >= 0 ? '+' : '') + p.premiumPct.toFixed(2) + '%'),
    'Liquidity: ' + usd(p.liquidity) + '. 24h volume: ' + usd(p.volume24h),
    'Multiplier: ' + (p.multiplier === null ? 'n/a' : p.multiplier.toFixed(4)) + ' (1 token represents this many shares; it changes after dividends or splits)',
    'Token supply: ' + (p.supply === null ? 'n/a' : Math.round(p.supply).toLocaleString('en-US')),
    'Issuer has paused some features: ' + (p.paused ? 'yes' : 'no'),
    'US market status: ' + (p.market || 'n/a'),
    'Facts: only for people in eligible countries outside the U.S. The issuer can block addresses. Only authorized participants can redeem tokens for shares; everyone else trades on the market. The reference price follows US market hours while the DEX trades day and night, so gaps at night and on weekends are normal.',
  ].join('\n');
}
