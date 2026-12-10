'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import { ChevronLeft } from 'lucide-react';
import { useChainOHLCV } from '@/hooks/useChainOHLCV';
import type { Timeframe } from '@/types/terminal';
import { ageText, fmtPrice, fmtUsd, navState, type Stock, type StocksData } from '@/lib/baseStocks';

const SolanaTradingChart = dynamic(() => import('@/components/terminal/SolanaTradingChart'), {
  ssr: false,
  loading: () => <div className="h-full animate-pulse bg-[var(--bb-surface)]" />,
});

const MIN_LIQ = 10_000;
const TIMEFRAMES: [Timeframe, string][] = [
  ['15m', '15M'],
  ['1h', '1H'],
  ['4h', '4H'],
  ['1d', '1D'],
];
const HUES = [210, 262, 330, 25, 160, 190, 45, 290];

const RISKS = [
  'Only for people in eligible countries outside the U.S. Check the rules where you live.',
  'The issuer can block addresses, for example sanctioned ones. A blocked transfer fails.',
  'The issuer can pause some functions of the token.',
  'The reference price follows US market hours. The DEX price moves day and night, so gaps at night and on weekends are normal.',
  'During a dividend or a split, the reference price freezes for a while.',
  "Our usual scanner cannot read these tokens because they have no normal contract code. We check them against Coinbase's official list instead.",
];

const tick = (s: Stock) => s.symbol.replace(/c$/, '');

function monogramHue(sym: string): number {
  let h = 0;
  for (let i = 0; i < sym.length; i++) h = (h * 31 + sym.charCodeAt(i)) % 997;
  return HUES[h % HUES.length];
}

function gapText(s: Stock): string {
  if (s.premiumPct === null) return '--';
  return (s.premiumPct >= 0 ? '+' : '') + s.premiumPct.toFixed(2) + '%';
}

function isStocksData(v: unknown): v is StocksData {
  return typeof v === 'object' && v !== null && Array.isArray((v as { stocks?: unknown }).stocks);
}

function Logo({ s, size }: { s: Stock; size: number }) {
  const [failed, setFailed] = useState(false);
  if (s.iconUrl && !failed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={s.iconUrl}
        alt=""
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="shrink-0 rounded-full bg-[var(--bb-surface)] object-contain"
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <div
      className="flex shrink-0 items-center justify-center rounded-full font-bold text-white"
      style={{
        width: size,
        height: size,
        fontSize: size * 0.42,
        background: `hsl(${monogramHue(s.symbol)} 55% 42%)`,
      }}
    >
      {tick(s).slice(0, 1).toUpperCase()}
    </div>
  );
}

function PriceChart({ s }: { s: Stock }) {
  const [tf, setTf] = useState<Timeframe>('1h');
  const { candles, loading } = useChainOHLCV('base', s.pool, tf);
  return (
    <div>
      <div className="-mx-4 h-72 overflow-hidden border-y border-[var(--bb-border)] bg-black">
        <SolanaTradingChart
          symbol={tick(s)}
          candles={candles}
          loading={loading}
          livePrice={s.dexPrice}
          marketCap={null}
        />
      </div>
      <div className="mt-3 flex gap-2">
        {TIMEFRAMES.map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTf(id)}
            className={`h-9 flex-1 rounded-full text-[13px] font-bold transition-colors ${
              tf === id
                ? 'bg-[var(--bb-accent)] text-white'
                : 'bg-[var(--bb-surface)] text-[var(--bb-text-muted)]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

function Frame({ children, onBack, title }: { children: React.ReactNode; onBack: () => void; title: string }) {
  return (
    <main className="min-h-screen bg-[var(--bb-bg)] text-[var(--bb-text)]">
      <header className="sticky top-0 z-10 flex items-center gap-2 border-b border-[var(--bb-border)] bg-[var(--bb-bg)] px-3 py-3">
        <button type="button" onClick={onBack} aria-label="Back to stocks" className="flex h-9 w-9 items-center justify-center rounded-full">
          <ChevronLeft className="h-5 w-5" />
        </button>
        <span className="text-[15px] font-semibold">{title}</span>
      </header>
      {children}
    </main>
  );
}

export default function StockPage() {
  const router = useRouter();
  const params = useParams<{ address: string }>();
  const address = String(params?.address ?? '').toLowerCase();

  const [stock, setStock] = useState<Stock | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'missing' | 'error'>('loading');
  const [ack, setAck] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const r = await fetch('/api/base-stocks', { cache: 'no-store' });
        const j: unknown = await r.json().catch(() => null);
        if (!r.ok || !isStocksData(j)) throw new Error('bad response');
        if (!alive) return;
        const found = j.stocks.find((s) => s.address.toLowerCase() === address) ?? null;
        setStock(found);
        setStatus(found ? 'ready' : 'missing');
      } catch {
        if (alive) setStatus('error');
      }
    })();
    return () => {
      alive = false;
    };
  }, [address]);

  const back = () => router.push('/stocks');

  if (status === 'loading') {
    return (
      <Frame onBack={back} title="Stock">
        <p className="p-6 text-[14px] text-[var(--bb-text-muted)]">Loading...</p>
      </Frame>
    );
  }

  if (!stock) {
    return (
      <Frame onBack={back} title="Stock">
        <p className="p-6 text-[14px] text-[var(--bb-text-muted)]">
          {status === 'error' ? 'Could not load this stock. Go back and try again.' : 'This stock is not in the list.'}
        </p>
      </Frame>
    );
  }

  const st = navState(stock);
  const price = stock.dexPrice ?? stock.navPrice;
  const canTrade = stock.dexPrice !== null && !stock.paused;
  const showReference = stock.navPrice !== null && stock.navPrice !== stock.dexPrice;
  const change = stock.change24h;
  const changeTone = change == null ? 'text-[var(--bb-text-muted)]' : change >= 0 ? 'text-[var(--bb-up)]' : 'text-[var(--bb-down)]';

  const stats: [string, string][] = [
    ['Liquidity', fmtUsd(stock.liquidity)],
    ['24h volume', fmtUsd(stock.volume24h)],
    ['vs NAV', gapText(stock)],
    ['NAV updated', ageText(stock.navAgeMin)],
    [
      'Supply',
      stock.totalSupply === null ? '--' : stock.totalSupply.toLocaleString(undefined, { maximumFractionDigits: 0 }),
    ],
  ];
  const visibleStats = stats.filter(([, v]) => v !== '--');

  const warnings: string[] = [];
  if (stock.liquidity < MIN_LIQ) {
    warnings.push(`Only ${fmtUsd(stock.liquidity)} is in this pool. A trade can move the price a lot.`);
  }
  if (st.tone === 'ok' && stock.premiumPct !== null && Math.abs(stock.premiumPct) > 3) {
    warnings.push(`The DEX price is ${gapText(stock)} away from the reference price.`);
  }

  const tradeHref =
    `/terminal/evm-token/base/${stock.address}?symbol=${encodeURIComponent(stock.symbol)}` +
    (stock.pool ? `&pool=${stock.pool}` : '');

  return (
    <Frame onBack={back} title={tick(stock)}>
      <div className="mx-auto max-w-xl px-4 pb-44 pt-5">
        <div className="flex items-center gap-3">
          <Logo s={stock} size={48} />
          <div className="min-w-0">
            <h1 className="text-[22px] font-bold leading-6 tracking-tight">{tick(stock)}</h1>
            <p className="truncate text-[13px] text-[var(--bb-text-muted)]">{stock.name}</p>
          </div>
        </div>

        <p className="mt-6 text-[40px] font-bold leading-none tracking-tight tabular-nums">{fmtPrice(price)}</p>
        <p className={`mt-2 text-[14px] font-semibold tabular-nums ${changeTone}`}>
          {change == null ? '24h change not available' : `${change >= 0 ? '+' : ''}${change.toFixed(2)}% in 24h`}
        </p>
        {showReference && (
          <p className="mt-1 text-[12px] text-[var(--bb-text-muted)]">
            Reference (NAV) <span className="font-semibold text-[var(--bb-text)]">{fmtPrice(stock.navPrice)}</span>
          </p>
        )}

        <div className="mt-6">
          {stock.pool ? (
            <PriceChart s={stock} />
          ) : (
            <p className="rounded-xl bg-[var(--bb-surface)] p-4 text-[14px] text-[var(--bb-text-muted)]">
              No DEX pool for this stock yet, so there is no chart.
            </p>
          )}
        </div>

        {warnings.length > 0 && (
          <ul className="mt-4 space-y-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-[13px] text-amber-200">
            {warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        )}

        {visibleStats.length > 0 && (
          <dl className="mt-6 grid grid-cols-2 gap-x-6">
            {visibleStats.map(([label, value]) => (
              <div key={label} className="border-b border-[var(--bb-border)] py-3">
                <dt className="text-[12px] text-[var(--bb-text-muted)]">{label}</dt>
                <dd className="mt-1 text-[16px] font-semibold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
        )}

        <details className="mt-6 rounded-xl border border-[var(--bb-border)] p-4">
          <summary className="cursor-pointer list-none text-[14px] font-semibold">Before you trade</summary>
          <ul className="mt-3 space-y-2 text-[13px] leading-5 text-[var(--bb-text-muted)]">
            {RISKS.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
          <p className="mt-3 text-[12px] text-[var(--bb-text-muted)]">
            This is information, not financial advice. You can lose money.
          </p>
        </details>
      </div>

      <footer className="fixed inset-x-0 bottom-0 border-t border-[var(--bb-border)] bg-[var(--bb-bg)] px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <div className="mx-auto max-w-xl">
          {!canTrade ? (
            <div className="space-y-2">
              <button
                type="button"
                disabled
                className="flex h-12 w-full items-center justify-center rounded-full bg-[var(--bb-surface)] text-[15px] font-bold text-[var(--bb-text-muted)] opacity-60"
              >
                Trade {tick(stock)}
              </button>
              <p className="text-center text-[12px] text-[var(--bb-text-muted)]">
                {stock.paused ? 'Trading is paused for this token.' : 'Trade is not available yet: no DEX price for this stock.'}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <label className="flex items-start gap-2.5 text-[13px] leading-5 text-[var(--bb-text-muted)]">
                <input
                  type="checkbox"
                  checked={ack}
                  onChange={(e) => setAck(e.target.checked)}
                  className="mt-1 h-4 w-4 shrink-0"
                />
                <span>I am not in the U.S. or a restricted country, and I understand the risks above.</span>
              </label>
              {ack ? (
                <Link
                  href={tradeHref}
                  className="flex h-12 w-full items-center justify-center rounded-full bg-[var(--bb-accent)] text-[15px] font-bold text-white active:scale-[0.98]"
                >
                  Trade {tick(stock)}
                </Link>
              ) : (
                <button
                  type="button"
                  disabled
                  className="flex h-12 w-full items-center justify-center rounded-full bg-[var(--bb-accent)] text-[15px] font-bold text-white opacity-50"
                >
                  Trade {tick(stock)}
                </button>
              )}
            </div>
          )}
        </div>
      </footer>
    </Frame>
  );
}
