'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { Check, Copy, RefreshCw, Search, ShieldCheck, Star, Bell } from 'lucide-react';
import { useChainOHLCV } from '@/hooks/useChainOHLCV';
import type { Timeframe } from '@/types/terminal';
import { sectorOf, SECTOR_LABEL, type Sector } from '@/lib/stockSectors';
import SetAlertModal from '@/components/terminal/SetAlertModal';
import { usMarketStatus } from '@/lib/usMarket';
import { loadWatch, saveWatch } from '@/lib/stockWatch';
import { authedFetch } from '@/lib/authedFetch';
import StockPortfolio from '@/components/base/StockPortfolio';
import { ageText, fmtPrice, fmtUsd, navState, type Stock, type StocksData } from '@/lib/baseStocks';
import { stockContext } from '@/lib/baseAiContext';
import { useAIPageContext } from '@/lib/ai/contextStore';
import AiButton, { AiRow } from '@/components/base/AiButton';

const SolanaTradingChart = dynamic(() => import('@/components/terminal/SolanaTradingChart'), {
  ssr: false,
  loading: () => <div className="h-full animate-pulse bg-bx-surface" />,
});

const LINK = 'text-[#7aa7ff]';
const TFS: [Timeframe, string][] = [['15m', '15M'], ['1h', '1H'], ['4h', '4H'], ['1d', '1D']];
const HUES = [210, 262, 330, 25, 160, 190, 45, 290];

const tick = (s: Stock) => s.symbol.replace(/c$/, '');

const MIN_LIQ = 10_000;

function isLive(s: Stock) {
  if (s.navPrice !== null) return true;
  return s.dexPrice !== null && s.liquidity >= MIN_LIQ;
}

function splitLive(list: Stock[]) {
  const live: Stock[] = [];
  const rest: Stock[] = [];
  for (const s of list) (isLive(s) ? live : rest).push(s);
  return { live, rest };
}

function whyHidden(s: Stock) {
  if (!s.totalSupply && !s.firstMint) return 'Not live yet';
  if (s.dexPrice === null) return 'No DEX price found';
  return 'Thin liquidity, price may mislead';
}

function hue(sym: string) {
  let h = 0;
  for (let i = 0; i < sym.length; i++) h = (h * 31 + sym.charCodeAt(i)) % 997;
  return HUES[h % HUES.length];
}

function chgTone(s: Stock) {
  if (s.change24h == null || s.change24h === 0) return 'bg-white/5 text-bx-muted';
  return s.change24h > 0 ? 'bg-emerald-500/15 text-emerald-300' : 'bg-rose-500/15 text-rose-300';
}

function gapTone(s: Stock) {
  if (s.premiumPct === null || navState(s).tone !== 'ok') return 'bg-white/5 text-bx-muted';
  const a = Math.abs(s.premiumPct);
  return a <= 1 ? 'bg-emerald-500/15 text-emerald-300' : a <= 3 ? 'bg-amber-500/15 text-amber-200' : 'bg-rose-500/15 text-rose-300';
}

function gapText(s: Stock) {
  if (s.premiumPct === null) return '--';
  return (s.premiumPct >= 0 ? '+' : '') + s.premiumPct.toFixed(2) + '%';
}

function logoSources(s: Stock): string[] {
  const t = tick(s).toUpperCase().replace(/[^A-Z0-9.]/g, '');
  const list: string[] = [];
  if (s.iconUrl) list.push(s.iconUrl);
  if (t) {
    list.push('https://assets.parqet.com/logos/symbol/' + t + '?format=png');
    list.push('https://financialmodelingprep.com/image-stock/' + t + '.png');
  }
  return list;
}

function Logo({ s, size }: { s: Stock; size: number }) {
  const srcs = logoSources(s);
  const [i, setI] = useState(0);
  if (i < srcs.length) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        key={srcs[i]}
        src={srcs[i]}
        alt=""
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setI((n) => n + 1)}
        className="shrink-0 rounded-full bg-bx-surface object-contain"
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <div
      className="flex shrink-0 items-center justify-center rounded-full font-display font-bold text-white"
      style={{ width: size, height: size, fontSize: size * 0.42, background: 'hsl(' + hue(s.symbol) + ' 55% 42%)' }}
    >
      {tick(s).slice(0, 1).toUpperCase()}
    </div>
  );
}

function Spark({ trend, up }: { trend: number[] | null; up: boolean }) {
  if (!trend) return <span className="block h-7 w-12 shrink-0" />;
  // trend = [h24, h6, h1, m5] canji a %. Maki: 24h baya, 6h baya, 1h baya, 5m baya, yanzu
  const ch = [trend[0], trend[1], trend[2], trend[3], 0];
  const pts = ch.map((c) => 100 / (1 + c / 100));
  const min = Math.min(...pts), max = Math.max(...pts), rng = max - min || 1;
  const d = pts.map((v, i) => (i ? 'L' : 'M') + (i * 12).toFixed(0) + ' ' + (24 - ((v - min) / rng) * 22).toFixed(1)).join(' ');
  return (
    <svg viewBox="0 0 48 26" className="block h-7 w-12 shrink-0" aria-hidden>
      <path d={d} fill="none" stroke={up ? '#6ee7b7' : '#fda4af'} strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

function PriceChart({ s }: { s: Stock }) {
  const [tf, setTf] = useState<Timeframe>('1h');
  const { candles, loading } = useChainOHLCV('base', s.pool, tf);
  const price = s.dexPrice ?? s.navPrice;
  const change = useMemo(() => {
    if (candles.length < 2) return null;
    const first = candles[0].open;
    const last = candles[candles.length - 1].close;
    return first > 0 ? ((last - first) / first) * 100 : null;
  }, [candles]);
  const up = (change ?? 0) >= 0;

  return (
    <>
      <div className="mt-4">
        <p className="font-display text-[36px] font-bold leading-none tracking-tight tabular-nums">{fmtPrice(price)}</p>
        {change !== null && (
          <p className={'mt-1.5 text-[14px] font-semibold tabular-nums ' + (up ? 'text-emerald-300' : 'text-rose-300')}>
            {up ? '▲ ' : '▼ '}
            {Math.abs(change).toFixed(2)}% <span className="font-normal text-bx-muted">on chart ({tf.toUpperCase()})</span>
          </p>
        )}
        {(s.dexPrice !== null || s.navPrice !== null) && (
          <p className="mt-1 text-[12px] text-bx-muted">
            {s.dexPrice !== null && <span>Market (DEX) <span className="font-semibold text-bx-text">{fmtPrice(s.dexPrice)}</span></span>}
            {s.dexPrice !== null && s.navPrice !== null && <span> · </span>}
            {s.navPrice !== null && <span>Reference (NAV) <span className="font-semibold text-bx-text">{fmtPrice(s.navPrice)}</span></span>}
          </p>
        )}
      </div>
      {s.pool ? (
        <>
          <div className="-mx-4 mt-3 h-72 overflow-hidden border-y border-bx-border bg-black">
            <SolanaTradingChart symbol={tick(s)} candles={candles} loading={loading} livePrice={s.dexPrice} marketCap={null} />
          </div>
          <div className="mt-3 flex justify-between gap-2">
            {TFS.map(([id, label]) => (
              <button
                key={id}
                onClick={() => setTf(id)}
                className={'h-9 flex-1 rounded-full text-[13px] font-bold transition-colors ' + (tf === id ? 'bg-bx-accent text-white' : 'bg-bx-surface text-bx-muted')}
              >
                {label}
              </button>
            ))}
          </div>
        </>
      ) : (
        <p className="mt-4 rounded-xl bg-bx-surface p-3 text-[13px] text-bx-muted">No DEX pool for this stock, so there is no chart.</p>
      )}
    </>
  );
}

type DTab = 'overview' | 'positions' | 'history' | 'risks';
const DTABS: [DTab, string][] = [['overview', 'Overview'], ['positions', 'Positions'], ['history', 'Historical'], ['risks', 'Risks']];

const RISK_LIST = [
  'Only for people in eligible countries outside the U.S. Check the rules where you live.',
  'The issuer can block addresses, for example sanctioned ones. A blocked transfer fails.',
  'The issuer can pause some functions of the token.',
  'The reference price follows US market hours. The DEX price moves day and night, so gaps at night and on weekends are normal.',
  'During a dividend or a split, the reference price freezes for a while.',
  "Our usual scanner cannot read these tokens because they have no normal contract code. We check them against Coinbase's official list instead.",
];

function PositionsTab({ s }: { s: Stock }) {
  const [state, setState] = useState<'loading' | 'out' | 'error' | 'ok'>('loading');
  const [hold, setHold] = useState<{ balance: number; valueUsd: number | null } | null>(null);
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const w = await authedFetch('/api/evm-wallet', { cache: 'no-store' });
        if (!w.ok) { if (alive) setState(w.status === 401 ? 'out' : 'error'); return; }
        const addr = (await w.json()).address;
        const r = await fetch('/api/base-stock-holdings?address=' + addr, { cache: 'no-store' });
        if (!r.ok) { if (alive) setState('error'); return; }
        const j = await r.json();
        const h = (j.holdings ?? []).find((x: any) => String(x.address).toLowerCase() === s.address);
        if (alive) { setHold(h ? { balance: Number(h.balance), valueUsd: h.valueUsd ?? null } : null); setState('ok'); }
      } catch {
        if (alive) setState('error');
      }
    })();
    return () => { alive = false; };
  }, [s.address]);

  if (state === 'loading') return <div className="mt-4 h-20 animate-pulse rounded-2xl bg-bx-surface" />;
  if (state === 'out') return <p className="mt-4 rounded-xl bg-bx-surface p-3 text-[13px] text-bx-muted">Sign in to see what you hold.</p>;
  if (state === 'error') return <p className="mt-4 rounded-xl bg-bx-surface p-3 text-[13px] text-bx-muted">Could not read your balance right now.</p>;
  if (!hold) return <p className="mt-4 rounded-xl bg-bx-surface p-3 text-[13px] text-bx-muted">You do not hold {tick(s)} in your Black Bull wallet.</p>;
  return (
    <div className="mt-4 grid grid-cols-2 gap-x-6">
      <div className="border-b border-bx-border py-2.5"><p className="text-[12px] text-bx-muted">Tokens</p><p className="font-display text-[18px] font-semibold tabular-nums">{hold.balance.toLocaleString(undefined, { maximumFractionDigits: 6 })}</p></div>
      <div className="border-b border-bx-border py-2.5"><p className="text-[12px] text-bx-muted">Value</p><p className="font-display text-[18px] font-semibold tabular-nums">{hold.valueUsd === null ? '--' : fmtPrice(hold.valueUsd)}</p></div>
      <p className="col-span-2 mt-2 text-[11px] text-bx-muted">Profit and loss is not shown yet because we do not store your buy price.</p>
    </div>
  );
}

function HistoryTab({ s }: { s: Stock }) {
  const { candles, loading } = useChainOHLCV('base', s.pool, '1d');
  if (!s.pool) return <p className="mt-4 rounded-xl bg-bx-surface p-3 text-[13px] text-bx-muted">No DEX pool for this stock, so there is no history.</p>;
  if (loading && candles.length === 0) return <div className="mt-4 h-40 animate-pulse rounded-2xl bg-bx-surface" />;
  if (candles.length === 0) return <p className="mt-4 rounded-xl bg-bx-surface p-3 text-[13px] text-bx-muted">No history yet.</p>;
  const rows = candles.slice(-30).slice().reverse();
  return (
    <div className="mt-4 overflow-x-auto">
      <table className="w-full min-w-[420px] text-right text-[12px] tabular-nums">
        <thead className="text-bx-muted">
          <tr className="border-b border-bx-border"><th className="py-2 text-left font-semibold">Date</th><th className="font-semibold">Open</th><th className="font-semibold">High</th><th className="font-semibold">Low</th><th className="font-semibold">Close</th><th className="font-semibold">Vol</th></tr>
        </thead>
        <tbody>
          {rows.map((c) => (
            <tr key={String(c.time)} className="border-b border-bx-border/60">
              <td className="py-2 text-left text-bx-muted">{new Date((c.time as number) * 1000).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</td>
              <td>{fmtPrice(c.open)}</td><td>{fmtPrice(c.high)}</td><td>{fmtPrice(c.low)}</td>
              <td className={c.close >= c.open ? 'text-emerald-300' : 'text-rose-300'}>{fmtPrice(c.close)}</td>
              <td className="text-bx-muted">{fmtUsd(c.volume)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-[11px] text-bx-muted">DEX daily candles (UTC). Not the stock exchange price.</p>
    </div>
  );
}

function StockTabs({ s, copied, onCopy, onCheck }: { s: Stock; copied: boolean; onCopy: () => void; onCheck: () => void }) {
  const [tab, setTab] = useState<DTab>('overview');
  const stats: [string, string][] = [
    ['Sector', SECTOR_LABEL[sectorOf(tick(s))]],
    ['Liquidity', fmtUsd(s.liquidity)],
    ['24h volume', fmtUsd(s.volume24h)],
    ['Reference (NAV)', fmtPrice(s.navPrice)],
    ['vs NAV', gapText(s)],
    ['NAV updated', ageText(s.navAgeMin)],
    ['Supply', s.totalSupply === null ? '--' : s.totalSupply.toLocaleString(undefined, { maximumFractionDigits: 0 })],
    ['Multiplier', s.multiplier === null ? '--' : s.multiplier.toFixed(4)],
  ];
  return (
    <>
      <div className="no-scrollbar -mx-4 mt-4 flex gap-6 overflow-x-auto border-b border-bx-border px-4">
        {DTABS.map(([id, label]) => (
          <button key={id} onClick={() => setTab(id)} className={'relative shrink-0 py-2.5 text-[14px] font-semibold ' + (tab === id ? 'text-bx-text' : 'text-bx-muted')}>
            {label}
            {tab === id && <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-bx-accent" />}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div>
          {s.trend && (
            <div data-k="trend-row" className="mt-4 grid grid-cols-4 gap-2">
              {([['5m', s.trend[3]], ['1h', s.trend[2]], ['6h', s.trend[1]], ['24h', s.trend[0]]] as [string, number][]).map(([k, v]) => (
                <div key={k} className="rounded-xl bg-bx-surface py-2 text-center">
                  <p className="text-[11px] text-bx-muted">{k}</p>
                  <p className={'text-[13px] font-bold tabular-nums ' + (v >= 0 ? 'text-emerald-300' : 'text-rose-300')}>{(v >= 0 ? '+' : '') + v.toFixed(2) + '%'}</p>
                </div>
              ))}
            </div>
          )}
          <div className="mt-3 grid grid-cols-2 gap-x-6">
            {stats.map(([k, v]) => (
              <div key={k} className="border-b border-bx-border py-2.5">
                <p className="text-[12px] text-bx-muted">{k}</p>
                <p className={'font-display text-[16px] font-semibold tabular-nums ' + (k === 'vs NAV' ? gapTone(s).split(' ')[1] : '')}>{v}</p>
              </div>
            ))}
          </div>
          <p className="mt-4 text-[13px] leading-5 text-bx-muted">
            {s.multiplier === null ? '' : '1 token represents ' + s.multiplier.toFixed(4) + ' share of ' + s.name + '. '}Only authorized participants can redeem tokens for shares. Everyone else trades them on the market.
          </p>
          <button onClick={onCopy} className="mt-4 flex items-center gap-1.5 break-all text-left font-mono text-[11px] text-bx-muted">
            {s.address}
            {copied ? <Check className="h-3 w-3 shrink-0" /> : <Copy className="h-3 w-3 shrink-0" />}
          </button>
          <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px]">
            <button onClick={onCheck} className={LINK + ' font-semibold underline underline-offset-4'}>Run Base Safety check</button>
            <a href={'https://basescan.org/token/' + s.address} target="_blank" rel="noopener noreferrer" className={LINK + ' underline underline-offset-4'}>Basescan</a>
            <a href="https://www.base.org/assets" target="_blank" rel="noopener noreferrer" className={LINK + ' underline underline-offset-4'}>Official list</a>
          </div>
        </div>
      )}

      {tab === 'positions' && <PositionsTab s={s} />}
      {tab === 'history' && <HistoryTab s={s} />}

      {tab === 'risks' && (
        <ul className="mt-4 space-y-2.5">
          {RISK_LIST.map((r) => (
            <li key={r} className="flex gap-3 text-[14px] leading-5">
              <span className="mt-[7px] h-2 w-2 shrink-0 rounded-full bg-amber-300" />
              <span>{r}</span>
            </li>
          ))}
        </ul>
      )}

      <p className="mt-6 text-[11px] leading-4 text-bx-muted">
        Data: Coinbase Tokenized Stocks API, DexScreener and GeckoTerminal. Not financial advice. Tokenized stocks are only for eligible people outside the U.S.
      </p>
    </>
  );
}

type Props = {
  data: StocksData | null;
  err: boolean;
  busy: boolean;
  onRefresh: () => void;
  onCheck: (address: string) => void;
};

export default function StocksTab({ data, err, busy, onRefresh, onCheck }: Props) {
  const [sel, setSel] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [ack, setAck] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [q, setQ] = useState('');
  const [sector, setSector] = useState<Sector | 'all'>('all');
  const [sectorOpen, setSectorOpen] = useState(false);
  const [syncState, setSyncState] = useState<'idle' | 'in' | 'out' | 'error'>('idle');
  const [errDetail, setErrDetail] = useState('');
  const [alertOpen, setAlertOpen] = useState(false);
  const [sort, setSort] = useState<'liq' | 'vol' | 'gap' | 'az' | 'gain' | 'lose' | 'watch' | 'txs'>('liq');
  const [watch, setWatch] = useState<string[]>([]);
  useEffect(() => {
    const local = loadWatch();
    setWatch(local);
    let alive = true;
    (async () => {
      try {
        const r = await authedFetch('/api/stock-watchlist', { cache: 'no-store' });
        if (!r.ok) { const j = await r.json().catch(() => null); if (alive) { setErrDetail(r.status + ' ' + (j?.error ?? '')); setSyncState(r.status === 401 ? 'out' : 'error'); } return; }
        const remote: string[] = (await r.json()).addresses ?? [];
        const merged = Array.from(new Set([...remote, ...local]));
        const missing = merged.filter((x) => !remote.includes(x));
        if (missing.length) await authedFetch('/api/stock-watchlist', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ add: missing }) });
        if (alive) { setWatch(merged); saveWatch(merged); setSyncState('in'); }
      } catch (e) { if (alive) { setErrDetail('fetch: ' + (e instanceof Error ? e.message : String(e))); setSyncState('error'); } }
    })();
    return () => { alive = false; };
  }, []);
  function toggleWatch(a: string) {
    const adding = !watch.includes(a);
    const next = adding ? [...watch, a] : watch.filter((x) => x !== a);
    setWatch(next); saveWatch(next);
    authedFetch('/api/stock-watchlist', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(adding ? { add: [a] } : { remove: [a] }) })
      .then((r) => { if (!r.ok) r.json().then((j) => console.error('watchlist', j?.error)).catch(() => {}); })
      .catch(() => {});
  }
  const mkt = usMarketStatus();
  const stocks = data?.stocks ?? [];
  const cur = stocks.find((s) => s.address === sel) ?? null;
  useAIPageContext(
    cur
      ? stockContext({
          symbol: cur.symbol,
          name: cur.name,
          navPrice: cur.navPrice,
          navAgeMin: cur.navAgeMin,
          dexPrice: cur.dexPrice,
          premiumPct: cur.premiumPct,
          liquidity: cur.liquidity,
          volume24h: cur.volume24h,
          multiplier: cur.multiplier,
          supply: cur.totalSupply,
          paused: cur.paused,
          market: '',
        })
      : null
  );

  async function copy(a: string) {
    try {
      await navigator.clipboard.writeText(a);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {}
  }

  const ql = q.trim().toLowerCase();
  const list = stocks
    .filter((x) => (sector === 'all' || sectorOf(tick(x)) === sector) && (sort !== 'watch' || watch.includes(x.address)) && (!ql || x.symbol.toLowerCase().includes(ql) || x.name.toLowerCase().includes(ql)))
    .sort((x, y) =>
      sort === 'txs' ? (y.txs24h ?? y.volume24h / 1e6) - (x.txs24h ?? x.volume24h / 1e6) : sort === 'gain' ? (y.change24h ?? -1e9) - (x.change24h ?? -1e9) : sort === 'lose' ? (x.change24h ?? 1e9) - (y.change24h ?? 1e9) : sort === 'vol' ? y.volume24h - x.volume24h
      : sort === 'gap' ? Math.abs(y.premiumPct ?? -1) - Math.abs(x.premiumPct ?? -1)
      : sort === 'az' ? x.symbol.localeCompare(y.symbol)
      : y.liquidity - x.liquidity
    );
  const SORTS: ['liq' | 'vol' | 'gap' | 'az' | 'gain' | 'lose' | 'watch' | 'txs', string][] = [['watch', 'Watchlist'], ['liq', 'Top'], ['gain', 'Gainers'], ['lose', 'Losers'], ['vol', 'Volume'], ['txs', 'Most traded'], ['gap', 'Gap'], ['az', 'A-Z']];

  if (!cur) {
    return (
      <section>
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-[26px] font-bold tracking-tight">Stocks</h2>
          <span className="flex min-w-0 items-center gap-2 rounded-full bg-bx-surface px-3 py-1.5 text-[12px]">
            <span className={'h-2 w-2 shrink-0 rounded-full ' + (mkt.state === 'open' ? 'bg-emerald-400' : mkt.state === 'closed' ? 'bg-rose-400' : 'bg-amber-300')} />
            <span className="truncate font-semibold">{mkt.label}</span>
          </span>
        </div>

        <div className="mt-3 flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-bx-muted" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search stocks"
              autoCapitalize="off"
              autoCorrect="off"
              className="h-10 w-full rounded-full bg-bx-surface pl-10 pr-4 text-base text-bx-text outline-none placeholder:text-bx-muted focus:ring-1 focus:ring-bx-accent"
            />
          </div>
          <button onClick={() => setSectorOpen(true)} className={'h-10 shrink-0 rounded-full border px-3.5 text-[13px] font-semibold ' + (sector === 'all' ? 'border-bx-border text-bx-muted' : 'border-bx-accent bg-bx-accent/15 text-bx-text')}>
            {sector === 'all' ? 'Sector' : SECTOR_LABEL[sector]}
          </button>
          <button onClick={onRefresh} disabled={busy} aria-label="Refresh" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-bx-surface active:scale-95 disabled:opacity-50">
            <RefreshCw className={'h-4 w-4 ' + (busy ? 'animate-spin' : '')} />
          </button>
        </div>

        <div className="mt-3">
          <StockPortfolio onOpen={(a) => { setSel(a); setAck(false); setConfirm(false); }} />
        </div>

        <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto">
          {SORTS.filter(([id]) => id !== 'gap' && id !== 'az').map(([id, label]) => (
            <button
              key={id}
              onClick={() => setSort(id)}
              className={'h-8 shrink-0 rounded-full px-3.5 text-[13px] font-semibold ' + (sort === id ? 'bg-bx-text text-bx-bg' : 'bg-bx-surface text-bx-muted')}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="mt-4 flex items-center justify-between border-b border-bx-border pb-1.5 text-[11px] font-semibold uppercase tracking-wide text-bx-muted">
          <span>Stock</span>
          <span className="flex gap-6">
            <span>Price</span>
            <span className="w-16 text-right">24h</span>
          </span>
        </div>

        {!data && !err && <div className="mt-3 h-64 animate-pulse rounded-2xl bg-bx-surface" />}
        {err && !data && <p className="mt-4 text-[14px] text-bx-muted">Stock data is unavailable right now. Tap refresh.</p>}
        {sort === 'watch' && syncState !== 'idle' && <p className={'mt-3 text-[12px] ' + (syncState === 'in' ? 'text-emerald-300' : 'text-amber-200')}>{syncState === 'in' ? 'Synced to your account.' : syncState === 'out' ? 'Not signed in: saved on this device only. Sign in to sync across devices.' : 'Sync failed (' + errDetail + '). Saved on this device.'}</p>}
        {data && list.length === 0 && <p className="mt-4 text-[14px] text-bx-muted">No stock matches.</p>}

        <div className="divide-y divide-bx-border/60">
          {splitLive(list).live.map((x) => {
            const t = navState(x);
            const warn = t.tone !== 'ok';
            return (
              <button key={x.address} onClick={() => { setSel(x.address); setAck(false); setConfirm(false); }} className="flex w-full items-center gap-2.5 py-2.5 text-left active:bg-white/5">
                <Logo s={x} size={40} />
                <span className="min-w-0 flex-1 basis-0">
                  <span className="flex items-center gap-1.5">
                    <span className="font-display text-[16px] font-bold">{tick(x)}</span>
                  </span>
                  <span className="block truncate text-[12px] text-bx-muted">{x.name}</span>
                </span>
                <span className="shrink-0 whitespace-nowrap text-right">
                  <span className="block font-display text-[16px] font-semibold tabular-nums">{fmtPrice(x.dexPrice ?? x.navPrice)}</span>
                  <span className="block text-[11px] tabular-nums text-bx-muted">{x.liquidity ? fmtUsd(x.liquidity) + ' liq' : 'No DEX price'}</span>
                </span>
                <Spark trend={x.trend} up={(x.change24h ?? 0) >= 0} />
                <span className={'w-16 shrink-0 rounded-md py-1 text-center text-[12px] font-bold tabular-nums ' + chgTone(x)}>{x.change24h == null ? '--' : (x.change24h >= 0 ? '+' : '') + x.change24h.toFixed(2) + '%'}</span>
              </button>
            );
          })}
        </div>
        {(() => {
          const { live, rest } = splitLive(list);
          if (rest.length === 0) return null;
          return (
            <details open={live.length === 0} className="mt-4 rounded-2xl border border-bx-border">
              <summary className="cursor-pointer list-none px-4 py-3 text-[13px] font-semibold text-bx-muted">
                Not live or thin liquidity ({rest.length})
              </summary>
              <div className="divide-y divide-bx-border/60 px-4">
                {rest.slice(0, 60).map((x) => (
                  <button key={x.address} onClick={() => { setSel(x.address); setAck(false); setConfirm(false); }} className="flex w-full items-center gap-3 py-2.5 text-left active:bg-white/5">
                    <Logo s={x} size={32} />
                    <span className="min-w-0 flex-1">
                      <span className="block font-display text-[14px] font-bold">{tick(x)}</span>
                      <span className="block truncate text-[11px] text-bx-muted">{x.name}</span>
                    </span>
                    <span className="shrink-0 text-right text-[11px] text-bx-muted">{whyHidden(x)}</span>
                  </button>
                ))}
                {rest.length > 60 && <p className="py-3 text-[11px] text-bx-muted">Showing 60 of {rest.length}. Use search to find the others.</p>}
              </div>
            </details>
          );
        })()}
        <section className="mt-5 rounded-2xl border border-bx-border bg-bx-surface p-4">
          <p className="flex items-center gap-1.5 text-[14px] font-bold"><ShieldCheck className="h-4 w-4 text-[#7aa7ff]" />Before you trade</p>
          <ul className="mt-2 space-y-1.5 text-[12px] leading-5 text-bx-muted">
            <li>These are tokens that track a stock. They are not shares you own directly.</li>
            <li>Prices come from Coinbase&apos;s reference price (NAV) and the DEX market. They can differ, especially at night and on weekends.</li>
            <li>Only for eligible people outside the U.S. Availability depends on where you live.</li>
            <li>This is information, not financial advice. You can lose money.</li>
          </ul>
          <p className="mt-2 text-[11px] text-bx-muted">{data ? stocks.length + ' Coinbase tokenized stocks, updated ' + ageText(Math.round((Date.now() - data.updatedAt) / 60000)) + '.' : ''} <a href="/disclaimer" className={LINK + ' underline underline-offset-4'}>Risk disclosure</a></p>
        </section>

        {sectorOpen && (
          <div className="fixed inset-0 z-40 flex items-end bg-black/60" onClick={() => setSectorOpen(false)}>
            <div className="max-h-[70vh] w-full overflow-y-auto rounded-t-3xl bg-bx-bg p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]" onClick={(e) => e.stopPropagation()}>
              <p className="mb-2 text-[13px] font-semibold text-bx-muted">Sector</p>
              <div className="divide-y divide-bx-border/60">
                {(['all', 'tech', 'crypto', 'finance', 'energy', 'health', 'consumer', 'etf', 'other'] as const).map((k) => (
                  <button key={k} onClick={() => { setSector(k); setSectorOpen(false); }} className="flex w-full items-center justify-between py-3 text-left text-[15px] font-semibold">
                    {k === 'all' ? 'All sectors' : SECTOR_LABEL[k]}
                    {sector === k && <Check className="h-4 w-4 text-bx-accent" />}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>
    );
  }

  const st = navState(cur);
  const stats: [string, string][] = [
    ['Liquidity', fmtUsd(cur.liquidity)],
    ['24h volume', fmtUsd(cur.volume24h)],
    ['Reference (NAV)', fmtPrice(cur.navPrice)],
    ['vs NAV', gapText(cur)],
    ['NAV updated', ageText(cur.navAgeMin)],
    ['Supply', cur.totalSupply === null ? '--' : cur.totalSupply.toLocaleString(undefined, { maximumFractionDigits: 0 })],
  ];
  const risks = [
    'Only for people in eligible countries outside the U.S. Check the rules where you live.',
    'The issuer can block addresses, for example sanctioned ones. A blocked transfer fails.',
    'The issuer can pause some functions of the token.',
    'The reference price follows US market hours. The DEX price moves day and night, so gaps at night and on weekends are normal.',
    'During a dividend or a split, the reference price freezes for a while.',
    "Our usual scanner cannot read these tokens because they have no normal contract code. We check them against Coinbase's official list instead.",
  ];

  return (
    <section>
      <button onClick={() => setSel(null)} className={LINK + ' text-[14px] font-semibold'}>‹ Stocks</button>

      <div className="mt-3 flex items-center gap-3">
        <Logo s={cur} size={48} />
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-1.5 font-display text-[22px] font-bold leading-6 tracking-tight">
            {tick(cur)}
            <button data-k="watch-star" aria-label="Watchlist" onClick={() => toggleWatch(cur.address)} className="flex h-7 w-7 items-center justify-center"><Star className={'h-[18px] w-[18px] ' + (watch.includes(cur.address) ? 'fill-amber-300 text-amber-300' : 'text-bx-muted')} /></button>
            {cur.pool && <button data-k="alert-bell" aria-label="Price alert" onClick={() => setAlertOpen(true)} className="flex h-7 w-7 items-center justify-center"><Bell className="h-[18px] w-[18px] text-bx-muted" /></button>}
            <ShieldCheck className="h-[18px] w-[18px] text-[#7aa7ff]" aria-label="In Coinbase's official list" />
          </h2>
          <p className="truncate text-[13px] text-bx-muted">{cur.name}</p>
        </div>
        {st.tone !== 'ok' && <span className="shrink-0 rounded-full bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-amber-200">{st.label}</span>}
      </div>

      <PriceChart key={cur.address} s={cur} />

      <AiRow className="mt-3">
        <AiButton label="Explain with AI" />
      </AiRow>

      <StockTabs key={cur.address} s={cur} copied={copied} onCopy={() => void copy(cur.address)} onCheck={() => onCheck(cur.address)} />

      {cur.pool && <SetAlertModal isOpen={alertOpen} onClose={() => setAlertOpen(false)} mint={cur.address} poolAddress={cur.pool} symbol={tick(cur)} currentPrice={cur.dexPrice} />}
      <div className="h-28" />
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-bx-border bg-bx-bg/95 px-4 pt-2.5 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur-md">
        <div className="mx-auto max-w-md">
          {cur.dexPrice !== null && !cur.paused ? (
            <>
              {confirm && !ack && (
                <div className="mb-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3">
                  {cur.liquidity < MIN_LIQ || (navState(cur).tone === 'ok' && cur.premiumPct !== null && Math.abs(cur.premiumPct) > 3) ? (
                    <ul className="mb-2 space-y-1 text-[12px] leading-4 text-amber-100">
                      {cur.liquidity < MIN_LIQ && <li>- Only {fmtUsd(cur.liquidity)} is in this pool. Your trade can move the price a lot.</li>}
                      {navState(cur).tone === 'ok' && cur.premiumPct !== null && Math.abs(cur.premiumPct) > 3 && <li>- The DEX price is {gapText(cur)} away from the reference price.</li>}
                    </ul>
                  ) : null}
                  <label className="flex items-start gap-2.5 text-[13px] leading-5">
                    <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} className="mt-1 h-4 w-4 shrink-0" />
                    <span>I am not in the U.S. or a restricted country, and I understand the risks on this page.</span>
                  </label>
                </div>
              )}
              {ack ? (
                <Link
                  href={'/terminal/evm-token/base/' + cur.address + '?symbol=' + encodeURIComponent(cur.symbol) + (cur.pool ? '&pool=' + cur.pool : '')}
                  className="flex h-12 w-full items-center justify-center rounded-full bg-bx-accent text-[15px] font-bold text-white active:scale-[0.98]"
                >
                  Trade {tick(cur)}
                </Link>
              ) : (
                <button onClick={() => setConfirm(true)} className="flex h-12 w-full items-center justify-center rounded-full bg-bx-accent text-[15px] font-bold text-white active:scale-[0.98]">
                  Trade {tick(cur)}
                </button>
              )}
            </>
          ) : (
            <p className="py-2 text-center text-[13px] text-bx-muted">Trading is not available now: {cur.paused ? 'the token is paused.' : 'there is no DEX price.'}</p>
          )}
        </div>
      </div>
    </section>
  );
}
