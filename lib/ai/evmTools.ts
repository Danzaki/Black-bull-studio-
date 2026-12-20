import { Schema } from 'firebase/ai';
import type { Tool } from './tools';
import { explorerTokenUrl } from '@/lib/chains';
import { plainRisk, headline } from '@/lib/baseRisk';

const EVM = /^0x[a-fA-F0-9]{40}$/;
const NAMES: Record<string, string> = { bsc: 'BNB Chain', base: 'Base', arc: 'Arc' };
const LEVELS = ['safe', 'caution', 'warning', 'danger'];

// Token names/symbols/flags are third-party text: strip control chars and cap length.
const clean = (s: unknown, n = 80) => (typeof s === 'string' ? s.replace(/[\u0000-\u001f]/g, ' ').slice(0, n) : '');
const num = (v: unknown) => {
  const n = typeof v === 'string' ? parseFloat(v) : Number(v);
  return v !== null && v !== undefined && v !== '' && Number.isFinite(n) ? n : null;
};
// /api/chain/token uses 0 for "unknown"
const pos = (v: unknown) => {
  const n = num(v);
  return n !== null && n > 0 ? n : null;
};

async function getJson(url: string, signal?: AbortSignal) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), 12000);
  const onAbort = () => c.abort();
  signal?.addEventListener('abort', onAbort);
  try {
    const r = await fetch(url, { signal: c.signal });
    if (r.status === 404) throw new Error('No data for this token yet');
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.json();
  } finally {
    clearTimeout(t);
    signal?.removeEventListener('abort', onAbort);
  }
}

function parse(a: any) {
  const chain = String(a?.chain ?? '').toLowerCase();
  const address = String(a?.address ?? '').toLowerCase();
  if (chain !== 'bsc' && chain !== 'base' && chain !== 'arc') throw new Error('chain must be "bsc", "base" or "arc"');
  if (!EVM.test(address)) throw new Error('invalid EVM address');
  return { chain: chain as 'bsc' | 'base' | 'arc', address };
}

const params = Schema.object({
  properties: {
    chain: Schema.string({ description: '"bsc" (BNB Chain), "base" or "arc"' }),
    address: Schema.string({ description: 'Token contract address (0x...)' }),
  },
});

export const EVM_HINTS = [
  '- For an EVM token (BNB Chain, Base or Arc, address starting with 0x) use get_evm_token_market and check_evm_token_security. Never use the Solana tools for a 0x address.',
];

export const EVM_TOOLS: Tool[] = [
  {
    name: 'get_evm_token_market',
    label: () => 'Fetching market data',
    description: 'Live market data for a BNB Chain, Base or Arc token: price, market cap, liquidity, 24h volume and change, buys and sells.',
    parameters: params,
    run: async (a, signal) => {
      const { chain, address } = parse(a);
      const j = await getJson('/api/chain/token?chain=' + chain + '&address=' + address, signal);
      const data = {
        chain, address, name: clean(j?.name, 50), symbol: clean(j?.symbol, 20),
        priceUsd: pos(j?.priceUsd), marketCap: pos(j?.marketCap), fdv: pos(j?.fdv),
        volume24hUsd: pos(j?.volume24h), liquidityUsd: pos(j?.liquidity),
        change24hPct: num(j?.change24h), buys24h: num(j?.buys24h), sells24h: num(j?.sells24h),
        note: 'Data from GeckoTerminal. A null value means unknown.',
      };
      return {
        data,
        card: {
          kind: 'market',
          data: {
            mint: address, chain, symbol: data.symbol, name: data.name, priceUsd: data.priceUsd, liquidityUsd: data.liquidityUsd,
            marketCap: data.marketCap, change24h: data.change24hPct, volume24h: data.volume24hUsd,
            dex: NAMES[chain], url: explorerTokenUrl(chain, address), source: 'GeckoTerminal',
          },
        },
      };
    },
  },
  {
    name: 'check_evm_token_security',
    label: () => 'Running security check',
    description: 'Security screen for a BNB Chain, Base or Arc token (GoPlus): honeypot, taxes, owner powers, holders, and a safe/caution/warning/danger level.',
    parameters: params,
    run: async (a, signal) => {
      const { chain, address } = parse(a);
      const j = await getJson('/api/chain/security?chain=' + chain + '&address=' + address, signal);
      const level = LEVELS.includes(j?.level) ? (j.level as 'safe' | 'caution' | 'warning' | 'danger') : null;
      if (!level) throw new Error('No security data for this token yet');
      const risks: string[] = Array.isArray(j?.risks) ? j.risks.map((r: unknown) => plainRisk(clean(r, 80))).filter(Boolean) : [];
      const holders: any[] = Array.isArray(j?.holders) ? j.holders : [];
      const top10 = holders.length ? Math.round(holders.slice(0, 10).reduce((s, h) => s + (num(h?.pct) ?? 0), 0) * 10) / 10 : null;
      const data = {
        chain, address, level, headline: headline(level), riskScore: num(j?.score), riskFlags: risks.slice(0, 8),
        buyTaxPct: num(j?.buyTax), sellTaxPct: num(j?.sellTax), holderCount: num(j?.holderCount),
        lpHolderCount: num(j?.lpHolderCount), creatorPercent: num(j?.creatorPercent), ownerPercent: num(j?.ownerPercent),
        top10HoldersPct: top10,
        notes: 'Level and score come from the Black Bull GoPlus screen (score 0 to 100, higher is riskier). Top holders may include contracts and locked liquidity. Not a guarantee of safety.',
      };
      return {
        data,
        card: {
          kind: 'evm-risk',
          data: {
            chain, address, level, headline: data.headline, score: data.riskScore, flags: risks.slice(0, 4),
            buyTax: data.buyTaxPct, sellTax: data.sellTaxPct, holders: data.holderCount, top10Pct: top10,
          },
        },
      };
    },
  },
];
