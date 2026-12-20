'use client';
import { AlertTriangle, Check, ExternalLink, Loader2, ShieldAlert, ShieldCheck } from 'lucide-react';
import { getChain } from '@/lib/chains';
import type { AICard, ToolStep } from '@/lib/ai/tools';
import { useEffect, useState } from 'react';
import { useAI } from './AIProvider';
import { authedFetch } from '@/lib/authedFetch';
import { generateImage } from '@/services/ai/generateImage';
import { useNotifications } from '@/context/NotificationContext';
import { getSupabaseClient } from '@/lib/supabaseClient';
import dynamic from 'next/dynamic';
import { rpcFetch } from '@/lib/rpcClient';

const EvmTradeSheet = dynamic(() => import('@/components/terminal/EvmTradeSheet'), { ssr: false, loading: () => null });
const TokenTradeSheet = dynamic(() => import('@/components/terminal/TokenTradeSheet'), { ssr: false, loading: () => null });

function usd(v: number | null) {
  if (v === null || !Number.isFinite(v)) return '—';
  const a = Math.abs(v);
  if (a >= 1e9) return '$' + (v / 1e9).toFixed(2) + 'B';
  if (a >= 1e6) return '$' + (v / 1e6).toFixed(2) + 'M';
  if (a >= 1e3) return '$' + (v / 1e3).toFixed(1) + 'K';
  return '$' + v.toFixed(2);
}
function price(v: number | null) {
  if (v === null || !Number.isFinite(v)) return '—';
  if (v >= 1) return '$' + v.toLocaleString(undefined, { maximumFractionDigits: 2 });
  return '$' + v.toPrecision(3);
}

function MarketCard({ d, risk }: { d: Extract<AICard, { kind: 'market' }>['data']; risk: 'low' | 'medium' | 'high' | null }) {
  const [sheet, setSheet] = useState<{ mode: 'BUY' | 'SELL'; decimals: number } | null>(null);
  const [tradeBusy, setTradeBusy] = useState(false);
  const [tradeErr, setTradeErr] = useState('');

  const openTrade = async (mode: 'BUY' | 'SELL') => {
    if (risk === 'high' && !window.confirm('The security check says HIGH RISK for this token. You could lose everything you put in. Continue?')) return;
    if (d.chain) {
      setSheet({ mode, decimals: 0 });
      return;
    }
    setTradeBusy(true);
    setTradeErr('');
    try {
      const r = await rpcFetch({
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getTokenSupply', params: [d.mint] }),
      });
      const j = await r.json();
      const dec = j?.result?.value?.decimals;
      if (typeof dec !== 'number') throw new Error('Could not read token details');
      setSheet({ mode, decimals: dec });
    } catch (e) {
      setTradeErr(String((e as any)?.message ?? e).slice(0, 80));
    } finally {
      setTradeBusy(false);
    }
  };

  const ch = d.change24h;
  return (
    <div className="rounded-xl border border-bbl-text/15 p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{d.symbol || 'Token'}</p>
          <p className="truncate text-[11px] text-bbl-muted">{d.name}</p>
        </div>
        <div className="text-right">
          <p className="text-sm font-semibold">{price(d.priceUsd)}</p>
          {ch !== null && (
            <p className={'text-[11px] font-medium ' + (ch >= 0 ? 'text-green-500' : 'text-rose-500')}>
              {ch >= 0 ? '+' : ''}{ch.toFixed(1)}% 24h
            </p>
          )}
        </div>
      </div>
      <div className="mt-2 grid grid-cols-3 gap-2 text-[11px]">
        <div><p className="text-bbl-muted">Liquidity</p><p className="font-medium">{usd(d.liquidityUsd)}</p></div>
        <div><p className="text-bbl-muted">Market cap</p><p className="font-medium">{usd(d.marketCap)}</p></div>
        <div><p className="text-bbl-muted">Volume 24h</p><p className="font-medium">{usd(d.volume24h)}</p></div>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={tradeBusy}
          onClick={() => void openTrade('BUY')}
          className="rounded-lg bg-green-500 px-3 py-1.5 text-xs font-semibold text-black active:scale-95 disabled:opacity-40"
        >
          Buy
        </button>
        <button
          type="button"
          disabled={tradeBusy}
          onClick={() => void openTrade('SELL')}
          className="rounded-lg bg-rose-500 px-3 py-1.5 text-xs font-semibold text-black active:scale-95 disabled:opacity-40"
        >
          Sell
        </button>
        {risk === 'high' && <span className="text-[11px] font-semibold text-rose-500">High risk</span>}
        {risk === null && <span className="text-[11px] text-bbl-muted">No security check yet</span>}
        {tradeErr && <span className="text-[11px] text-rose-500">{tradeErr}</span>}
      </div>
      {sheet && d.chain && (
        <EvmTradeSheet
          chainId={d.chain}
          chainName={getChain(d.chain).name}
          nativeSymbol={getChain(d.chain).nativeSymbol}
          token={{ address: d.mint, symbol: d.symbol }}
          initialMode={sheet.mode}
          onClose={() => setSheet(null)}
          noOneTap
        />
      )}
      {sheet && !d.chain && (
        <TokenTradeSheet
          isOpen
          onClose={() => setSheet(null)}
          token={{ symbol: d.symbol, name: d.name, mint: d.mint, decimals: sheet.decimals, price: d.priceUsd ?? undefined }}
          initialMode={sheet.mode}
          noOneTap
          startAmount="0.05"
        />
      )}
      <div className="mt-2 flex items-center justify-between text-[10px] text-bbl-muted">
        <span>Source: {d.source ?? 'DexScreener'}{d.dex ? ' · ' + d.dex : ''}</span>
        {d.url && (
          <a href={d.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 underline">
            Open <ExternalLink className="h-3 w-3" />
          </a>
        )}
      </div>
    </div>
  );
}

const LEVEL = {
  low: { label: 'Low risk', cls: 'bg-green-500/15 text-green-600', Icon: ShieldCheck },
  medium: { label: 'Medium risk', cls: 'bg-amber-500/15 text-amber-600', Icon: ShieldAlert },
  high: { label: 'High risk', cls: 'bg-rose-500/15 text-rose-600', Icon: ShieldAlert },
} as const;

function RiskCard({ d }: { d: Extract<AICard, { kind: 'risk' }>['data'] }) {
  const L = LEVEL[d.level];
  const yn = (v: boolean | null) => (v === null ? '—' : v ? 'Revoked' : 'Active');
  return (
    <div className="rounded-xl border border-bbl-text/15 p-3">
      <div className="flex items-center justify-between">
        <span className={'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ' + L.cls}>
          <L.Icon className="h-3.5 w-3.5" /> {L.label}
        </span>
        <span className="text-[11px] text-bbl-muted">
          {d.score !== null ? 'Score ' + d.score + '/100' : ''}
          {d.score !== null && d.holders !== null ? ' · ' : ''}
          {d.holders !== null ? d.holders.toLocaleString() + ' holders' : ''}
        </span>
      </div>
      {d.flags.length > 0 && (
        <ul className="mt-2 list-disc space-y-0.5 pl-5 text-xs">
          {d.flags.map((f, i) => <li key={i}>{f}</li>)}
        </ul>
      )}
      <div className="mt-2 grid grid-cols-3 gap-2 text-[11px]">
        <div><p className="text-bbl-muted">Mint auth.</p><p className="font-medium">{yn(d.mintRevoked)}</p></div>
        <div><p className="text-bbl-muted">Freeze auth.</p><p className="font-medium">{yn(d.freezeRevoked)}</p></div>
        <div><p className="text-bbl-muted">Top 10</p><p className="font-medium">{d.top10Pct === null ? '—' : d.top10Pct + '%'}</p></div>
      </div>
      <p className="mt-2 text-[10px] text-bbl-muted">Source: RugCheck · same scale as the Risk tab · not financial advice</p>
    </div>
  );
}

const EVM_LEVEL = {
  safe: { cls: 'bg-green-500/15 text-green-600', Icon: ShieldCheck },
  caution: { cls: 'bg-amber-500/15 text-amber-600', Icon: ShieldAlert },
  warning: { cls: 'bg-orange-500/15 text-orange-600', Icon: ShieldAlert },
  danger: { cls: 'bg-rose-500/15 text-rose-600', Icon: ShieldAlert },
} as const;

function pctText(v: number | null) {
  return v === null ? '—' : Math.round(v * 10) / 10 + '%';
}

function EvmRiskCard({ d }: { d: Extract<AICard, { kind: 'evm-risk' }>['data'] }) {
  const L = EVM_LEVEL[d.level];
  return (
    <div className="rounded-xl border border-bbl-text/15 p-3">
      <div className="flex items-center justify-between gap-2">
        <span className={'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ' + L.cls}>
          <L.Icon className="h-3.5 w-3.5" /> {d.headline}
        </span>
        <span className="text-[11px] text-bbl-muted">
          {d.score !== null ? 'Score ' + d.score + '/100' : ''}
          {d.score !== null && d.holders !== null ? ' · ' : ''}
          {d.holders !== null ? d.holders.toLocaleString() + ' holders' : ''}
        </span>
      </div>
      {d.flags.length > 0 && (
        <ul className="mt-2 list-disc space-y-0.5 pl-5 text-xs">
          {d.flags.map((f, i) => <li key={i}>{f}</li>)}
        </ul>
      )}
      <div className="mt-2 grid grid-cols-3 gap-2 text-[11px]">
        <div><p className="text-bbl-muted">Buy tax</p><p className="font-medium">{pctText(d.buyTax)}</p></div>
        <div><p className="text-bbl-muted">Sell tax</p><p className="font-medium">{pctText(d.sellTax)}</p></div>
        <div><p className="text-bbl-muted">Top 10</p><p className="font-medium">{pctText(d.top10Pct)}</p></div>
      </div>
      <p className="mt-2 text-[10px] text-bbl-muted">Source: GoPlus · a screen of known risks, not a guarantee · not financial advice</p>
    </div>
  );
}

function TrendingCard({ d }: { d: Extract<AICard, { kind: 'trending' }>['data'] }) {
  const { send, busy } = useAI();
  return (
    <div className="rounded-xl border border-bbl-text/15 p-3">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-bbl-muted">
        {d.category === 'new' ? 'New pools' : 'Trending now'}
      </p>
      <ul className="mt-2 divide-y divide-bbl-text/10">
        {d.tokens.map((t) => {
          const ch = t.change24hPct;
          return (
            <li key={t.mint} className="flex items-center justify-between gap-2 py-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{t.pool}</p>
                <p className="text-[11px] text-bbl-muted">
                  {price(t.priceUsd)} · Liq {usd(t.liquidityUsd)}
                  {ch !== null && (
                    <span className={ch >= 0 ? ' text-green-500' : ' text-rose-500'}> · {ch >= 0 ? '+' : ''}{ch.toFixed(1)}%</span>
                  )}
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => void send('Analyze this token: ' + t.mint + '. Show market data and the security check.')}
                className="shrink-0 rounded-lg bg-bbl-accent px-2.5 py-1 text-xs font-semibold text-white active:scale-95 disabled:opacity-40"
              >
                Analyze
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const SOL_MINT_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

function HoldingsCard({ d }: { d: Extract<AICard, { kind: 'holdings' }>['data'] }) {
  const { send, busy } = useAI();
  return (
    <div className="rounded-xl border border-bbl-text/15 p-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-bbl-muted">Wallet holdings</p>
          <p className="text-[11px] text-bbl-muted">{d.address.slice(0, 6)}…{d.address.slice(-4)} · {d.tokenCount} tokens</p>
        </div>
        <p className="text-base font-semibold">{usd(d.totalValueUsd)}</p>
      </div>
      <ul className="mt-2 divide-y divide-bbl-text/10">
        {d.top.map((t, i) => (
          <li key={t.mint + i} className="flex items-center justify-between gap-2 py-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{t.symbol || 'Token'}</p>
              <p className="truncate text-[11px] text-bbl-muted">{t.name}</p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <span className="text-xs font-medium">{usd(t.valueUsd)}</span>
              {SOL_MINT_RE.test(t.mint) && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void send('Analyze this token: ' + t.mint + '. Show market data and the security check.')}
                  className="rounded-lg bg-bbl-accent px-2 py-1 text-[11px] font-semibold text-white active:scale-95 disabled:opacity-40"
                >
                  Analyze
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ago(iso: string) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return iso;
  const m = Math.max(0, Math.round((Date.now() - t) / 60000));
  if (m < 1) return 'just now';
  if (m < 60) return m + 'm ago';
  if (m < 1440) return Math.round(m / 60) + 'h ago';
  return Math.round(m / 1440) + 'd ago';
}

function WhalesCard({ d }: { d: Extract<AICard, { kind: 'whales' }>['data'] }) {
  return (
    <div className="rounded-xl border border-bbl-text/15 p-3">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-bbl-muted">Whale activity</p>
      <ul className="mt-2 divide-y divide-bbl-text/10">
        {d.trades.map((t, i) => {
          const buy = t.side.toLowerCase() === 'buy';
          return (
            <li key={i} className="flex items-center justify-between gap-2 py-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">
                  <span className={buy ? 'text-green-500' : 'text-rose-500'}>{t.side.toUpperCase()}</span> {t.token || 'Token'}
                </p>
                <p className="truncate text-[11px] text-bbl-muted">{t.label || (t.wallet ? t.wallet.slice(0, 4) + '…' + t.wallet.slice(-4) : 'Unknown')} · {ago(t.time)}</p>
              </div>
              <span className="shrink-0 text-sm font-semibold">{usd(t.amountUsd)}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function hashKey(s: string) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return 'bb_img_' + (h >>> 0).toString(36);
}

function loadImg(key: string): string {
  try {
    const v = localStorage.getItem(key);
    return v && v.startsWith('https://') ? v : '';
  } catch {
    return '';
  }
}

function saveImg(key: string, url: string) {
  try {
    localStorage.setItem(key, url);
    const idx: string[] = (JSON.parse(localStorage.getItem('bb_img_index') || '[]') as string[]).filter((k) => k !== key);
    idx.push(key);
    while (idx.length > 40) {
      const old = idx.shift();
      if (old) localStorage.removeItem(old);
    }
    localStorage.setItem('bb_img_index', JSON.stringify(idx));
  } catch {}
}

export function ImageConfirmCard({ d }: { d: Extract<AICard, { kind: 'image-confirm' }>['data'] }) {
  const [st, setSt] = useState<'idle' | 'busy' | 'done' | 'error'>('idle');
  const [url, setUrl] = useState('');
  const [err, setErr] = useState('');
  const memKey = hashKey(d.prompt + '|' + d.style + '|' + d.aspectRatio);
  useEffect(() => {
    const v = loadImg(memKey);
    if (v) {
      setUrl(v);
      setSt('done');
    }
  }, [memKey]);

  const run = async () => {
    setSt('busy');
    setErr('');
    const r = await generateImage({ prompt: d.prompt, style: d.style, aspectRatio: d.aspectRatio });
    if (r.success && r.imageUrl) {
      setUrl(r.imageUrl);
      saveImg(memKey, r.imageUrl);
      setSt('done');
    } else {
      setErr((r.error || 'Failed to generate image.').slice(0, 160));
      setSt('error');
    }
  };

  return (
    <div className="rounded-xl border border-bbl-text/15 p-3">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-bbl-muted">Generate image</p>
      <p className="mt-1 line-clamp-4 whitespace-pre-wrap text-sm">{d.prompt}</p>
      <p className="mt-1 text-[11px] text-bbl-muted">{d.style} · {d.aspectRatio} · uses 1 credit</p>
      {st === 'done' && url && (
        <div className="mt-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url} alt={d.prompt} className="w-full rounded-lg object-cover" style={{ aspectRatio: d.aspectRatio.replace(':', ' / ') }} />
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('bb:ai-share', { detail: { text: '', imageUrl: url } }))}
            className="mr-3 mt-2 inline-flex items-center gap-1 rounded-lg bg-bbl-accent px-3 py-1.5 text-xs font-semibold text-white active:scale-95"
          >
            Post to feed
          </button>
          <a href={url} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-1 text-xs underline">
            Open / save <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      )}
      {st === 'busy' && (
        <div className="mt-2 flex items-center gap-2 text-xs text-bbl-muted">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Generating, this can take up to a minute
        </div>
      )}
      {st !== 'busy' && (
        <div className="mt-2 flex items-center gap-2">
          <button
            type="button"
            onClick={() => void run()}
            className="rounded-lg bg-bbl-accent px-3 py-1.5 text-xs font-semibold text-white active:scale-95"
          >
            {st === 'done' ? 'Generate again (1 credit)' : st === 'error' ? 'Try again' : 'Generate'}
          </button>
          {st === 'error' && <span className="text-[11px] text-rose-500">{err}</span>}
        </div>
      )}
    </div>
  );
}

function AlertConfirmCard({ d }: { d: Extract<AICard, { kind: 'alert-confirm' }>['data'] }) {
  const { createAlert } = useNotifications();
  const [st, setSt] = useState<'idle' | 'busy' | 'done' | 'error'>('idle');
  const [err, setErr] = useState('');
  const [checking, setChecking] = useState(true);
  const above = d.direction === 'above';
  const instant = d.currentPrice !== null && (above ? d.currentPrice >= d.targetPrice : d.currentPrice <= d.targetPrice);
  const tp = '$' + String(Number(d.targetPrice.toPrecision(6)));

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const sb = getSupabaseClient();
        const { data: { user } } = await sb.auth.getUser();
        if (!user) return;
        const { data } = await sb
          .from('price_alerts').select('id')
          .eq('user_id', user.id).eq('mint', d.mint).eq('direction', d.direction)
          .eq('target_price', d.targetPrice).eq('triggered', false).limit(1);
        if (alive && data && data.length > 0) setSt('done');
      } catch {
      } finally {
        if (alive) setChecking(false);
      }
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const run = async () => {
    setSt('busy');
    setErr('');
    const r = await createAlert({ mint: d.mint, poolAddress: d.pool, symbol: d.symbol, targetPrice: d.targetPrice, direction: d.direction });
    if (r.success) setSt('done');
    else {
      setErr(String(r.error ?? 'Failed').slice(0, 120));
      setSt('error');
    }
  };

  return (
    <div className="rounded-xl border border-bbl-text/15 p-3">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-bbl-muted">Price alert</p>
      <p className="mt-1 text-sm font-medium">{d.symbol || 'Token'} {above ? 'goes above' : 'goes below'} {tp}</p>
      <p className="text-[11px] text-bbl-muted">
        {d.currentPrice !== null ? 'Now ' + price(d.currentPrice) + ' · ' : ''}You are notified inside the app while it is open
      </p>
      {instant && st !== 'done' && (
        <p className="mt-1 text-[11px] text-amber-500">The price is already {above ? 'above' : 'below'} this target, so it will trigger right away.</p>
      )}
      {st === 'done' ? (
        <p className="mt-2 flex items-center gap-1 text-xs font-medium text-green-500">
          <Check className="h-3.5 w-3.5" /> Alert set
        </p>
      ) : (
        <div className="mt-2 flex items-center gap-2">
          <button
            type="button"
            disabled={st === 'busy' || checking}
            onClick={() => void run()}
            className="inline-flex items-center gap-1 rounded-lg bg-bbl-accent px-3 py-1.5 text-xs font-semibold text-white active:scale-95 disabled:opacity-40"
          >
            {st === 'busy' && <Loader2 className="h-3 w-3 animate-spin" />}
            Confirm alert
          </button>
          {st === 'error' && <span className="text-[11px] text-rose-500">{err}</span>}
        </div>
      )}
    </div>
  );
}

function SmartMoneyCard({ d }: { d: Extract<AICard, { kind: 'smart-money' }>['data'] }) {
  const { send, busy } = useAI();
  return (
    <div className="rounded-xl border border-bbl-text/15 p-3">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-bbl-muted">
        Top wallets · {d.period === '1W' ? 'this week' : d.period}
      </p>
      <ul className="mt-2 divide-y divide-bbl-text/10">
        {d.wallets.map((w) => (
          <li key={w.address} className="py-2">
            <div className="flex items-center justify-between gap-2">
              <p className="truncate text-sm font-medium">{w.address.slice(0, 4)}…{w.address.slice(-4)}</p>
              <p className={'text-sm font-semibold ' + (w.pnl >= 0 ? 'text-green-500' : 'text-rose-500')}>
                {(w.pnl >= 0 ? '+' : '-') + usd(Math.abs(w.pnl))}
              </p>
            </div>
            <p className="text-[11px] text-bbl-muted">
              Vol {usd(w.volume)} · {w.tradeCount} trades{w.tags.length ? ' · ' + w.tags.join(', ') : ''}
            </p>
            <div className="mt-1.5 flex gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void send('Follow this wallet: ' + w.address + ' as Smart Money')}
                className="rounded-lg bg-bbl-accent px-2.5 py-1 text-[11px] font-semibold text-white active:scale-95 disabled:opacity-40"
              >
                Follow
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void send('What does wallet ' + w.address + ' hold?')}
                className="rounded-lg border border-bbl-text/20 px-2.5 py-1 text-[11px] font-medium active:scale-95 disabled:opacity-40"
              >
                Holdings
              </button>
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-1 text-[10px] text-bbl-muted">Source: Birdeye · past results do not predict future results</p>
    </div>
  );
}

function NewPairsCard({ d }: { d: Extract<AICard, { kind: 'new-pairs' }>['data'] }) {
  const { send, busy } = useAI();
  return (
    <div className="rounded-xl border border-bbl-text/15 p-3">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-bbl-muted">New tokens</p>
      <ul className="mt-2 divide-y divide-bbl-text/10">
        {d.pairs.map((p) => (
          <li key={p.mint} className="flex items-center justify-between gap-2 py-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{p.symbol || 'Token'}</p>
              <p className="truncate text-[11px] text-bbl-muted">{p.name} · {ago(p.createdAt)}</p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => void send('Analyze this token: ' + p.mint + '. Show market data and the security check.')}
              className="shrink-0 rounded-lg bg-bbl-accent px-2.5 py-1 text-xs font-semibold text-white active:scale-95 disabled:opacity-40"
            >
              Analyze
            </button>
          </li>
        ))}
      </ul>
      <p className="mt-1 text-[10px] text-rose-500">Brand-new tokens are very risky. Check before you buy.</p>
    </div>
  );
}

function NewsCard({ d }: { d: Extract<AICard, { kind: 'news' }>['data'] }) {
  return (
    <div className="rounded-xl border border-bbl-text/15 p-3">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-bbl-muted">Headlines</p>
      <ul className="mt-2 divide-y divide-bbl-text/10">
        {d.items.map((n, i) => (
          <li key={i} className="py-2">
            <a href={n.link} target="_blank" rel="noopener noreferrer" className="line-clamp-3 text-sm font-medium underline-offset-2 hover:underline">
              {n.title}
            </a>
            <p className="mt-0.5 flex items-center gap-1 text-[11px] text-bbl-muted">
              {n.source}{n.at ? ' · ' + ago(n.at) : ''} <ExternalLink className="h-3 w-3" />
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}

function NotificationsCard({ d }: { d: Extract<AICard, { kind: 'notifications' }>['data'] }) {
  const { markAllRead } = useNotifications();
  const [done, setDone] = useState(false);
  const unread = d.items.filter((n) => n.unread).length;
  return (
    <div className="rounded-xl border border-bbl-text/15 p-3">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-bbl-muted">
        Notifications{unread > 0 && !done ? ' · ' + unread + ' new' : ''}
      </p>
      <ul className="mt-2 divide-y divide-bbl-text/10">
        {d.items.map((n, i) => (
          <li key={i} className="py-2">
            <p className={'text-sm ' + (n.unread && !done ? 'font-semibold' : 'font-medium')}>{n.title}</p>
            {n.message && <p className="line-clamp-2 text-[11px] text-bbl-muted">{n.message}</p>}
            <p className="text-[10px] text-bbl-muted">{ago(n.at)}</p>
          </li>
        ))}
      </ul>
      {unread > 0 && !done && (
        <button
          type="button"
          onClick={() => { void markAllRead(); setDone(true); }}
          className="mt-2 rounded-lg border border-bbl-text/20 px-2.5 py-1 text-[11px] font-medium active:scale-95"
        >
          Mark all as read
        </button>
      )}
    </div>
  );
}

function PostsCard({ d }: { d: Extract<AICard, { kind: 'posts' }>['data'] }) {
  return (
    <div className="rounded-xl border border-bbl-text/15 p-3">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-bbl-muted">{d.title}</p>
      <ul className="mt-2 divide-y divide-bbl-text/10">
        {d.items.map((p, i) => (
          <li key={i} className="py-2">
            <p className="line-clamp-4 whitespace-pre-wrap text-sm">{p.text || '(no text)'}</p>
            <p className="mt-0.5 text-[11px] text-bbl-muted">
              {p.author ? '@' + p.author + ' · ' : ''}{p.at ? ago(p.at) : ''}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}

function TradesCard({ d }: { d: Extract<AICard, { kind: 'trades' }>['data'] }) {
  return (
    <div className="rounded-xl border border-bbl-text/15 p-3">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-bbl-muted">Your trades</p>
      <ul className="mt-2 divide-y divide-bbl-text/10">
        {d.items.map((t, i) => (
          <li key={i} className="flex items-center justify-between gap-2 py-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">
                <span className={t.side === 'BUY' ? 'text-green-500' : 'text-rose-500'}>{t.side === 'BUY' ? 'Bought' : 'Sold'}</span> {t.symbol}
              </p>
              <p className="text-[11px] text-bbl-muted">
                {t.amount !== null ? (t.side === 'BUY' ? 'Spent ' : 'Sold ') + String(Number(t.amount.toPrecision(5))) + ' ' + (t.unit === 'TOKEN' ? t.symbol : t.unit) + ' · ' : ''}{t.chain}
              </p>
            </div>
            <span className="shrink-0 text-[11px] text-bbl-muted">{ago(t.at)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function WatchConfirmCard({ d }: { d: Extract<AICard, { kind: 'watch-confirm' }>['data'] }) {
  const [st, setSt] = useState<'idle' | 'busy' | 'done' | 'error'>('idle');
  const [err, setErr] = useState('');
  const { send, busy } = useAI();
  const add = d.action === 'add';
  const isEvm = d.chain === 'evm';
  const [chain, setChain] = useState<'base' | 'bsc' | 'arc' | null>(null);
  const short = d.address.slice(0, 6) + '…' + d.address.slice(-4);

  const addr = d.address.toLowerCase();
  const isSaved = async () => {
    const r = await authedFetch('/api/watchlist');
    if (!r.ok) throw new Error('Could not read watchlist (' + r.status + ')');
    const j = await r.json();
    const rows: any[] = Array.isArray(j?.watchlist) ? j.watchlist : [];
    return rows.some((x) => String(x?.wallet_address ?? '').toLowerCase() === addr);
  };
  const [checking, setChecking] = useState(true);
  useEffect(() => {
    let alive = true;
    isSaved()
      .then((saved) => { if (alive && (add ? saved : !saved)) setSt('done'); })
      .catch(() => {})
      .finally(() => { if (alive) setChecking(false); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const run = async () => {
    if (add && isEvm && !chain) return;
    setSt('busy');
    setErr('');
    try {
      const r = add
        ? await authedFetch('/api/watchlist', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ walletAddress: d.address, chain: isEvm ? chain : 'solana', label: d.label }),
          })
        : await authedFetch('/api/watchlist?walletAddress=' + encodeURIComponent(d.address), { method: 'DELETE' });
      if (!r.ok) {
        let det = '';
        try { det = String((await r.json())?.details ?? ''); } catch {}
        throw new Error(r.status === 401 ? 'Please sign in first' : 'Failed (' + r.status + ')' + (det ? ': ' + det : ''));
      }
      const saved = await isSaved();
      if (add ? !saved : saved) {
        throw new Error(add ? 'Server said OK but the wallet is not in your watchlist' : 'Server said OK but the wallet is still in your watchlist');
      }
      setSt('done');
    } catch (e) {
      setErr(String((e as any)?.message ?? e).slice(0, 180));
      setSt('error');
    }
  };

  return (
    <div className="rounded-xl border border-bbl-text/15 p-3">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-bbl-muted">
        {add ? 'Follow wallet' : 'Unfollow wallet'}
      </p>
      <p className="mt-1 text-sm font-medium">{d.label || 'Wallet'}</p>
      <p className="text-[11px] text-bbl-muted">{short} · {isEvm ? 'EVM' : 'Solana'}</p>
      {add && isEvm && st !== 'done' && (
        <div className="mt-2 flex items-center gap-2">
          <span className="text-[11px] text-bbl-muted">Chain:</span>
          {(['base', 'bsc', 'arc'] as const).map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setChain(c)}
              className={'rounded-full border px-3 py-1 text-xs font-medium active:scale-95 ' + (chain === c ? 'border-bbl-accent bg-bbl-accent text-white' : 'border-bbl-text/20')}
            >
              {c === 'base' ? 'Base' : c === 'bsc' ? 'BSC' : 'Arc'}
            </button>
          ))}
        </div>
      )}
      {st === 'done' ? (
        <div className="mt-2 flex items-center gap-3">
          <p className="flex items-center gap-1 text-xs font-medium text-green-500">
            <Check className="h-3.5 w-3.5" /> {add ? 'Wallet followed' : 'Wallet removed'}
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() => void send('Show my watched wallets')}
            className="rounded-lg border border-bbl-text/20 px-2.5 py-1 text-xs font-medium active:scale-95 disabled:opacity-40"
          >
            Show my watchlist
          </button>
        </div>
      ) : (
        <div className="mt-2 flex items-center gap-2">
          <button
            type="button"
            disabled={st === 'busy' || checking || (add && isEvm && !chain)}
            onClick={() => void run()}
            className={'inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold text-white active:scale-95 disabled:opacity-40 ' + (add ? 'bg-bbl-accent' : 'bg-rose-500')}
          >
            {st === 'busy' && <Loader2 className="h-3 w-3 animate-spin" />}
            {add ? 'Confirm follow' : 'Confirm remove'}
          </button>
          {st === 'error' && <span className="text-[11px] text-rose-500">{err}</span>}
        </div>
      )}
    </div>
  );
}

function riskFor(cards: AICard[] | undefined, mint: string): 'low' | 'medium' | 'high' | null {
  for (const c of cards ?? []) {
    if (c.kind === 'risk' && c.data.mint === mint) return c.data.level;
    if (c.kind === 'evm-risk' && c.data.address.toLowerCase() === mint.toLowerCase()) {
      return c.data.level === 'safe' ? 'low' : c.data.level === 'caution' ? 'medium' : 'high';
    }
  }
  return null;
}

export function MessageExtras({ steps, cards }: { steps?: ToolStep[]; cards?: AICard[] }) {
  if (!steps?.length && !cards?.length) return null;
  return (
    <div className="mb-2 space-y-2">
      {steps && steps.length > 0 && (
        <ul className="space-y-1">
          {steps.map((s) => (
            <li key={s.id} className="flex items-center gap-2 text-xs text-bbl-muted">
              {s.status === 'running' ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                : s.status === 'done' ? <Check className="h-3.5 w-3.5 text-green-500" />
                : <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />}
              <span>{s.label}{s.status === 'error' ? ' (failed)' : ''}</span>
            </li>
          ))}
        </ul>
      )}
      {cards?.map((c, i) =>
        c.kind === 'smart-money' ? <SmartMoneyCard key={i} d={c.data} /> : c.kind === 'new-pairs' ? <NewPairsCard key={i} d={c.data} /> : c.kind === 'trades' ? <TradesCard key={i} d={c.data} /> : c.kind === 'posts' ? <PostsCard key={i} d={c.data} /> : c.kind === 'notifications' ? <NotificationsCard key={i} d={c.data} /> : c.kind === 'news' ? <NewsCard key={i} d={c.data} /> : c.kind === 'alert-confirm' ? <AlertConfirmCard key={i} d={c.data} /> : c.kind === 'image-confirm' ? <ImageConfirmCard key={i} d={c.data} /> : c.kind === 'holdings' ? <HoldingsCard key={i} d={c.data} /> : c.kind === 'whales' ? <WhalesCard key={i} d={c.data} /> : c.kind === 'watch-confirm' ? <WatchConfirmCard key={i} d={c.data} /> : c.kind === 'trending' ? <TrendingCard key={i} d={c.data} /> : c.kind === 'market' ? <MarketCard key={i} d={c.data} risk={riskFor(cards, c.data.mint)} /> : c.kind === 'evm-risk' ? <EvmRiskCard key={i} d={c.data} /> : <RiskCard key={i} d={c.data} />,
      )}
    </div>
  );
}
