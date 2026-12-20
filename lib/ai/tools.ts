import { Schema } from 'firebase/ai';
import { USER_TOOLS, TOOL_HINTS as USER_HINTS } from './userTools';
import { EVM_TOOLS, EVM_HINTS } from './evmTools';

export type EvmRiskCard = {
  kind: 'evm-risk';
  data: {
    chain: string; address: string; level: 'safe' | 'caution' | 'warning' | 'danger'; headline: string; score: number | null;
    flags: string[]; buyTax: number | null; sellTax: number | null; holders: number | null; top10Pct: number | null;
  };
};

export type HoldingsCard = {
  kind: 'holdings';
  data: {
    address: string; totalValueUsd: number; tokenCount: number;
    top: { symbol: string; name: string; mint: string; valueUsd: number | null }[];
  };
};

export type WhalesCard = {
  kind: 'whales';
  data: { trades: { wallet: string; label: string; side: string; token: string; amountUsd: number | null; time: string }[] };
};

export type SmartMoneyCard = {
  kind: 'smart-money';
  data: { period: string; wallets: { address: string; pnl: number; volume: number; tradeCount: number; tags: string[] }[] };
};

export type NewPairsCard = {
  kind: 'new-pairs';
  data: { pairs: { mint: string; symbol: string; name: string; createdAt: string }[] };
};

export type NewsCard = {
  kind: 'news';
  data: { items: { title: string; link: string; source: string; at: string }[] };
};

export type NotificationsCard = {
  kind: 'notifications';
  data: { items: { title: string; message: string; at: string; unread: boolean }[] };
};

export type PostsCard = {
  kind: 'posts';
  data: { title: string; items: { text: string; author: string; at: string }[] };
};

export type TradesCard = {
  kind: 'trades';
  data: { items: { side: 'BUY' | 'SELL'; symbol: string; amount: number | null; unit: string; chain: string; at: string }[] };
};

export type AlertConfirmCard = {
  kind: 'alert-confirm';
  data: { mint: string; pool: string; symbol: string; targetPrice: number; direction: 'above' | 'below'; currentPrice: number | null };
};

export type ImageConfirmCard = {
  kind: 'image-confirm';
  data: { prompt: string; style: string; aspectRatio: string };
};

export type WatchConfirmCard = {
  kind: 'watch-confirm';
  data: { action: 'add' | 'remove'; address: string; chain: 'solana' | 'evm'; label: string };
};

export type TrendingCard = {
  kind: 'trending';
  data: {
    category: string;
    tokens: { pool: string; mint: string; priceUsd: number | null; liquidityUsd: number | null; change24hPct: number | null }[];
  };
};

export type AICard =
  | EvmRiskCard
  | TrendingCard
  | WatchConfirmCard
  | HoldingsCard
  | WhalesCard
  | ImageConfirmCard
  | AlertConfirmCard
  | SmartMoneyCard
  | NewPairsCard
  | NewsCard
  | NotificationsCard
  | PostsCard
  | TradesCard
  | {
      kind: 'market';
      data: {
        mint: string; symbol: string; name: string; priceUsd: number | null; liquidityUsd: number | null;
        marketCap: number | null; change24h: number | null; volume24h: number | null; dex: string; url: string | null; source?: string;
        chain?: 'bsc' | 'base' | 'arc';
      };
    }
  | {
      kind: 'risk';
      data: {
        mint: string; level: 'low' | 'medium' | 'high'; score: number | null; flags: string[];
        mintRevoked: boolean | null; freezeRevoked: boolean | null; holders: number | null; top10Pct: number | null;
      };
    };

export type ToolStep = { id: string; name: string; label: string; status: 'running' | 'done' | 'error' };

type ToolResult = { data: Record<string, unknown>; card?: AICard };
export type Tool = {
  name: string;
  label: (a: any) => string;
  description: string;
  parameters: any;
  run: (a: any, signal?: AbortSignal) => Promise<ToolResult>;
};

const SOL = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
// Token names/symbols are attacker-controlled: strip control chars and cap length.
const clean = (s: unknown, n = 80) => (typeof s === 'string' ? s.replace(/[\u0000-\u001f]/g, ' ').slice(0, n) : '');
const num = (v: unknown) => {
  const n = Number(v);
  return v !== null && v !== undefined && v !== '' && Number.isFinite(n) ? n : null;
};

async function getJson(url: string, signal?: AbortSignal) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), 9000);
  const onAbort = () => c.abort();
  signal?.addEventListener('abort', onAbort);
  try {
    const r = await fetch(url, { signal: c.signal });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.json();
  } finally {
    clearTimeout(t);
    signal?.removeEventListener('abort', onAbort);
  }
}

const mintParam = Schema.object({
  properties: { mint: Schema.string({ description: 'Solana token mint address (base58)' }) },
});

const BASE_TOOLS: Tool[] = [
  {
    name: 'search_token',
    label: (a) => 'Searching tokens for "' + clean(a?.query, 24) + '"',
    description: 'Find Solana tokens by name or symbol. Returns up to 5 matches (mint, symbol, name, liquidity), best liquidity first.',
    parameters: Schema.object({ properties: { query: Schema.string({ description: 'Token name or symbol, e.g. BONK' }) } }),
    run: async (a, signal) => {
      const q = clean(a?.query, 40).trim();
      if (q.length < 2) throw new Error('query too short');
      const j = await getJson('https://api.dexscreener.com/latest/dex/search?q=' + encodeURIComponent(q), signal);
      const byMint = new Map<string, any>();
      for (const p of j?.pairs ?? []) {
        const mint = p?.baseToken?.address;
        if (p?.chainId !== 'solana' || typeof mint !== 'string' || !SOL.test(mint)) continue;
        const e = byMint.get(mint) ?? {
          mint, symbol: clean(p.baseToken.symbol, 20), name: clean(p.baseToken.name, 50),
          priceUsd: null, liquidityUsd: 0, volume24hUsd: 0, marketCap: null, pairs: 0,
        };
        e.pairs += 1;
        e.volume24hUsd += num(p.volume?.h24) ?? 0;
        const liq = num(p.liquidity?.usd) ?? 0;
        if (liq >= e.liquidityUsd) {
          e.liquidityUsd = liq;
          e.priceUsd = num(p.priceUsd);
          e.marketCap = num(p.marketCap ?? p.fdv);
        }
        byMint.set(mint, e);
      }
      const all = Array.from(byMint.values()).sort((x, y) => y.volume24hUsd - x.volume24hUsd);
      const KNOWN: Record<string, string> = {
        SOL: 'So11111111111111111111111111111111111111112',
        USDC: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
        USDT: 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB',
        BONK: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
        JUP: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
      };
      const wk = KNOWN[q.toUpperCase()];
      if (wk) {
        const i = all.findIndex((e) => e.mint === wk);
        if (i > 0) all.unshift(all.splice(i, 1)[0]);
      }
      for (const e of all) if (e.marketCap && e.marketCap > 5e11) (e as any).suspicious = true;
      return {
        data: {
          results: all.slice(0, 5),
          note: all.length
            ? 'Ranked by total 24h trading volume. Several tokens can share one name: if so, tell the user and show the market cap of each. A result marked suspicious has an impossible market cap and is a copycat: never analyze it as the real token.'
            : 'No Solana token found',
        },
      };
    },
  },
  {
    name: 'get_token_market',
    label: () => 'Fetching market data',
    description: 'Live market data for a Solana token: price, liquidity, market cap, 24h volume, price changes, buys/sells, pair age.',
    parameters: mintParam,
    run: async (a, signal) => {
      const mint = String(a?.mint ?? '');
      if (!SOL.test(mint)) throw new Error('invalid mint');
      const j = await getJson('https://api.dexscreener.com/latest/dex/tokens/' + mint, signal);
      const pairs = (j?.pairs ?? []).filter((p: any) => p?.chainId === 'solana' && p?.baseToken?.address === mint);
      if (!pairs.length) throw new Error('No trading pair found for this mint');
      pairs.sort((x: any, y: any) => (num(y.liquidity?.usd) ?? 0) - (num(x.liquidity?.usd) ?? 0));
      const p = pairs[0];
      const data = {
        mint, symbol: clean(p.baseToken.symbol, 20), name: clean(p.baseToken.name, 50),
        priceUsd: num(p.priceUsd), liquidityUsd: num(p.liquidity?.usd), marketCap: num(p.marketCap ?? p.fdv),
        volume24h: num(p.volume?.h24),
        priceChangePct: { m5: num(p.priceChange?.m5), h1: num(p.priceChange?.h1), h6: num(p.priceChange?.h6), h24: num(p.priceChange?.h24) },
        txns24h: { buys: num(p.txns?.h24?.buys), sells: num(p.txns?.h24?.sells) },
        pairAgeHours: typeof p.pairCreatedAt === 'number' ? Math.round((Date.now() - p.pairCreatedAt) / 3.6e6) : null,
        dex: clean(p.dexId, 30), pairCount: pairs.length,
        url: typeof p.url === 'string' && p.url.startsWith('https://') ? p.url : null,
      };
      return {
        data,
        card: {
          kind: 'market',
          data: {
            mint, symbol: data.symbol, name: data.name, priceUsd: data.priceUsd, liquidityUsd: data.liquidityUsd,
            marketCap: data.marketCap, change24h: data.priceChangePct.h24, volume24h: data.volume24h, dex: data.dex, url: data.url,
          },
        },
      };
    },
  },
  {
    name: 'check_token_security',
    label: () => 'Running security check',
    description:
      'Security report for a Solana token from RugCheck: risk flags, mint/freeze authority, holder count and top-holder concentration.',
    parameters: mintParam,
    run: async (a, signal) => {
      const mint = String(a?.mint ?? '');
      if (!SOL.test(mint)) throw new Error('invalid mint');
      const j = await getJson('https://api.rugcheck.xyz/v1/tokens/' + mint + '/report', signal);
      const risks: any[] = Array.isArray(j?.risks) ? j.risks : [];
      const flags = risks.slice(0, 8).map((r) => ({
        name: clean(r?.name, 60), level: clean(r?.level, 10), detail: clean(r?.description, 140),
      }));
      const mintRevoked: boolean | null = j?.mintAuthority === null ? true : j?.mintAuthority === undefined ? null : false;
      const freezeRevoked: boolean | null = j?.freezeAuthority === null ? true : j?.freezeAuthority === undefined ? null : false;
      const holders: any[] = Array.isArray(j?.topHolders) ? j.topHolders : [];
      const top10Pct = holders.length ? Math.round(holders.slice(0, 10).reduce((s, h) => s + (num(h?.pct) ?? 0), 0) * 10) / 10 : null;
      const score = num(j?.score_normalised);
      const hasDanger = risks.some((r) => r?.level === 'danger');
      const hasWarn = risks.some((r) => r?.level === 'warn');
      const level: 'low' | 'medium' | 'high' =
        j?.rugged ? 'high' : score !== null ? (score < 30 ? 'low' : score < 60 ? 'medium' : 'high') : hasDanger ? 'high' : hasWarn ? 'medium' : 'low';
      const data = {
        mint, rugged: !!j?.rugged, riskLevel: level,
        riskScoreNormalised: score, riskScoreText: score === null ? null : score + ' out of 100 (lower is safer)', riskFlags: flags, mintAuthorityRevoked: mintRevoked,
        freezeAuthorityRevoked: freezeRevoked, totalHolders: num(j?.totalHolders), top10HoldersPct: top10Pct,
        totalLiquidityUsd: num(j?.totalMarketLiquidity),
        notes: 'riskLevel uses the same scale as the Black Bull Risk tab: score below 30 is low, below 60 is medium, otherwise high (lower score means lower risk). Top holders may include liquidity pool accounts.',
      };
      return {
        data,
        card: {
          kind: 'risk',
          data: {
            mint, level, score: data.riskScoreNormalised, flags: flags.map((f) => f.name).filter(Boolean).slice(0, 4),
            mintRevoked, freezeRevoked, holders: data.totalHolders, top10Pct,
          },
        },
      };
    },
  },
];

export const toolDeclarations = () => [
  { functionDeclarations: TOOLS.map((t) => ({ name: t.name, description: t.description, parameters: t.parameters })) },
];

export const TOOLS: Tool[] = [...BASE_TOOLS, ...USER_TOOLS, ...EVM_TOOLS];
export const TOOL_HINTS = [...USER_HINTS, ...EVM_HINTS];
