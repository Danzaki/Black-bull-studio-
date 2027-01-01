'use client';

import { useEffect, useState } from 'react';
import { useAIPageContext } from '@/lib/ai/contextStore';
import { stockContext } from '@/lib/baseAiContext';
import AiButton, { AiRow } from '@/components/base/AiButton';
import type { StockDetails } from '@/lib/stocks/details';
import { useParams, useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import { ArrowLeft, Bell, ShieldCheck, Star } from 'lucide-react';
import { fmtPrice, fmtUsd, navState, ageText, type Stock } from '@/lib/baseStocks';
import { getCachedStocks, setCachedStocks } from '@/lib/stocks/cache';
import { gapText, isStocksData, MIN_LIQ, RISKS, tick } from '@/lib/stocks/format';
import { loadWatch, saveWatch } from '@/lib/stockWatch';
import { Logo, PriceChart } from '@/components/stocks/StockParts';
import StockAbout from '@/components/stocks/StockAbout';
import StockHistory from '@/components/stocks/StockHistory';
import StockPositions from '@/components/stocks/StockPositions';
import TradeFooter from '@/components/stocks/TradeFooter';

const EvmTradeSheet = dynamic(() => import('@/components/terminal/EvmTradeSheet'), {
  ssr: false,
  loading: () => null,
});
const SetAlertModal = dynamic(() => import('@/components/terminal/SetAlertModal'), {
  ssr: false,
  loading: () => null,
});

type TabId = 'overview' | 'positions' | 'history' | 'risk';

const TABS: { id: TabId; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'positions', label: 'Positions' },
  { id: 'history', label: 'History' },
  { id: 'risk', label: 'Risk' },
];

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-xl border border-[var(--bb-border)] bg-[var(--bb-surface)] p-3">
      <p className="text-[11px] text-[var(--bb-text-muted)]">{label}</p>
      <p className="mt-1 truncate text-[14px] font-semibold tabular-nums">{value}</p>
    </div>
  );
}

export default function StockPage() {
  const router = useRouter();
  const params = useParams<{ address: string }>();
  const address = String(params?.address ?? '').toLowerCase();

  const [stock, setStock] = useState<Stock | null>(null);
  const [companyDetails, setCompanyDetails] = useState<StockDetails | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'missing' | 'error'>('loading');
  const [tab, setTab] = useState<TabId>('overview');
  const [ack, setAck] = useState(false);
  const [watched, setWatched] = useState(false);
  const [alertOpen, setAlertOpen] = useState(false);
  const [tradeOpen, setTradeOpen] = useState(false);

  useAIPageContext(stock ? [
    stockContext({
      symbol: stock.symbol,
      name: stock.name,
      navPrice: stock.navPrice,
      navAgeMin: stock.navAgeMin,
      dexPrice: stock.dexPrice,
      premiumPct: stock.premiumPct,
      liquidity: stock.liquidity,
      volume24h: stock.volume24h,
      multiplier: stock.multiplier,
      supply: stock.totalSupply,
      paused: stock.paused,
      market: '',
    }),
    companyDetails ? [
      'Company details:',
      'Industry: ' + (companyDetails.industry ?? 'n/a'),
      'Market cap (USD millions): ' + (companyDetails.marketCapUSDm ?? 'n/a'),
      '52-week low: ' + (companyDetails.week52Low ?? 'n/a'),
      '52-week high: ' + (companyDetails.week52High ?? 'n/a'),
      'P/E ratio: ' + (companyDetails.peRatio ?? 'n/a'),
      'EPS (TTM): ' + (companyDetails.epsTTM ?? 'n/a'),
      'Beta: ' + (companyDetails.beta ?? 'n/a'),
      'Dividend yield: ' + (companyDetails.dividendYield ?? 'n/a'),
      'IPO/listed: ' + (companyDetails.ipo ?? 'n/a'),
      'Exchange: ' + (companyDetails.exchange ?? 'n/a'),
    ].join('\n') : 'Company details: not available yet.',
  ].join('\n\n') : null);

  useEffect(() => {
    let alive = true;
    setCompanyDetails(null);
    const hit = getCachedStocks()?.stocks.find((x) => x.address.toLowerCase() === address) ?? null;
    if (hit) {
      setStock(hit);
      setStatus('ready');
    }
    (async () => {
      try {
        const r = await fetch('/api/base-stocks', { cache: 'no-store' });
        const j: unknown = await r.json().catch(() => null);
        if (!r.ok || !isStocksData(j)) throw new Error('bad response');
        setCachedStocks(j);
        if (!alive) return;
        const found = j.stocks.find((x) => x.address.toLowerCase() === address) ?? null;
        setStock(found);
        setStatus(found ? 'ready' : 'missing');
      } catch {
        if (alive && !hit) setStatus('error');
      }
    })();
    return () => {
      alive = false;
    };
  }, [address]);

  useEffect(() => {
    if (stock) setWatched(loadWatch().includes(stock.address));
  }, [stock]);

  function toggleWatch() {
    if (!stock) return;
    const list = loadWatch();
    const next = list.includes(stock.address)
      ? list.filter((a) => a !== stock.address)
      : [...list, stock.address];
    saveWatch(next);
    setWatched(next.includes(stock.address));
  }

  const back = () => (window.history.length > 1 ? router.back() : router.push('/stocks'));

  if (!stock) {
    return (
      <main className="min-h-screen bg-[var(--bb-bg)] text-[var(--bb-text)]">
        <header className="flex items-center gap-3 border-b border-[var(--bb-border)] px-4 py-3">
          <button type="button" onClick={back} aria-label="Back to stocks" className="flex h-9 w-9 items-center justify-center rounded-lg">
            <ArrowLeft className="h-5 w-5" />
          </button>
        </header>
        <p className="p-6 text-[14px] text-[var(--bb-text-muted)]">
          {status === 'loading'
            ? 'Loading...'
            : status === 'error'
              ? 'Could not load this stock. Go back and try again.'
              : 'This stock is not in the list.'}
        </p>
      </main>
    );
  }

  const st = navState(stock);
  const price = stock.dexPrice ?? stock.navPrice;
  const change = stock.change24h;
  const up = (change ?? 0) >= 0;
  const showReference = stock.navPrice !== null && stock.navPrice !== stock.dexPrice;
  const supply =
    stock.totalSupply === null ? '--' : stock.totalSupply.toLocaleString(undefined, { maximumFractionDigits: 0 });

  const warnings: string[] = [];
  if (stock.liquidity < MIN_LIQ) {
    warnings.push(`Only ${fmtUsd(stock.liquidity)} is in this pool. A trade can move the price a lot.`);
  }
  if (st.tone === 'ok' && stock.premiumPct !== null && Math.abs(stock.premiumPct) > 3) {
    warnings.push(`The DEX price is ${gapText(stock)} away from the reference price.`);
  }

  return (
    <main className="min-h-screen bg-[var(--bb-bg)] pb-32 text-[var(--bb-text)]">
      <header className="sticky top-0 z-20 border-b border-[var(--bb-border)] bg-[var(--bb-bg)]/95 px-4 py-3 backdrop-blur">
        <div className="mx-auto flex max-w-xl items-center gap-3">
          <button
            type="button"
            onClick={back}
            aria-label="Back to stocks"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[var(--bb-text-muted)] hover:text-[var(--bb-text)]"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <Logo key={stock.address} s={stock} size={36} />
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 text-[16px] font-bold leading-5">
              {tick(stock)}
              <ShieldCheck className="h-4 w-4 text-[#7aa7ff]" aria-label="In Coinbase's official list" />
            </p>
            <p className="truncate text-[12px] text-[var(--bb-text-muted)]">{stock.name}</p>
          </div>
          <button
            type="button"
            aria-label={watched ? 'Remove from watchlist' : 'Add to watchlist'}
            onClick={toggleWatch}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
          >
            <Star className={'h-5 w-5 ' + (watched ? 'fill-amber-300 text-amber-300' : 'text-[var(--bb-text-muted)]')} />
          </button>
          {stock.pool && (
            <button
              type="button"
              aria-label="Price alert"
              onClick={() => setAlertOpen(true)}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[var(--bb-text-muted)]"
            >
              <Bell className="h-5 w-5" />
            </button>
          )}
        </div>
      </header>

      <div className="mx-auto max-w-xl px-4">
        <section className="pt-5">
          <div className="flex flex-wrap items-center gap-2">
            {st.tone !== 'ok' && (
              <span className="rounded-md bg-amber-500/15 px-2 py-1 text-[11px] font-bold text-amber-200">{st.label}</span>
            )}
          </div>

          <div className="mt-3 flex flex-wrap items-end gap-3">
            <p className="text-[34px] font-bold leading-none tracking-tight tabular-nums">{fmtPrice(price)}</p>
            <span
              className={`rounded-md px-2 py-1 text-[13px] font-bold tabular-nums ${up ? 'text-[var(--bb-up)]' : 'text-[var(--bb-down)]'}`}
              style={{ background: up ? 'rgba(52,211,153,0.12)' : 'rgba(248,113,113,0.12)' }}
            >
              {change == null ? '--' : `${up ? '+' : ''}${change.toFixed(2)}% 24h`}
            </span>
          </div>
          {showReference && (
            <p className="mt-2 text-[12px] text-[var(--bb-text-muted)]">
              Reference (NAV) <span className="font-semibold text-[var(--bb-text)]">{fmtPrice(stock.navPrice)}</span>
            </p>
          )}

          <div className="mt-5 grid grid-cols-3 gap-2">
            <StatCard label="Liquidity" value={fmtUsd(stock.liquidity)} />
            <StatCard label="24h volume" value={fmtUsd(stock.volume24h)} />
            <StatCard label="vs NAV" value={gapText(stock)} />
          </div>
        </section>

        <nav className="mt-6 flex gap-6 border-b border-[var(--bb-border)]" aria-label="Stock sections">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`-mb-px border-b-2 pb-3 text-[14px] font-semibold transition ${
                tab === t.id
                  ? 'border-[var(--bb-accent)] text-[var(--bb-text)]'
                  : 'border-transparent text-[var(--bb-text-muted)] hover:text-[var(--bb-text)]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </nav>

        <div className="mt-5">
          {tab === 'overview' && (
            <div className="space-y-6">
              {stock.pool ? (
                <PriceChart s={stock} />
              ) : (
                <p className="rounded-xl bg-[var(--bb-surface)] p-4 text-[14px] text-[var(--bb-text-muted)]">
                  No DEX pool for this stock yet, so there is no chart.
                </p>
              )}

              {warnings.length > 0 && (
                <ul className="space-y-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-[13px] text-amber-200">
                  {warnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              )}

              <StockAbout symbol={tick(stock)} onDetails={setCompanyDetails} />

              <dl className="grid grid-cols-2 gap-x-6">
                <div className="border-b border-[var(--bb-border)] py-3">
                  <dt className="text-[12px] text-[var(--bb-text-muted)]">NAV updated</dt>
                  <dd className="mt-1 text-[16px] font-semibold tabular-nums">{ageText(stock.navAgeMin)}</dd>
                </div>
                <div className="border-b border-[var(--bb-border)] py-3">
                  <dt className="text-[12px] text-[var(--bb-text-muted)]">Supply</dt>
                  <dd className="mt-1 text-[16px] font-semibold tabular-nums">{supply}</dd>
                </div>
              </dl>

              <AiRow className="mt-4">
                <AiButton label="Explain with AI" />
              </AiRow>
            </div>
          )}

          {tab === 'positions' && <StockPositions stock={stock} />}

          {tab === 'history' && (
            <StockHistory stock={stock} />
          )}

          {tab === 'risk' && (
            <div className="space-y-3">
              <ul className="space-y-2 text-[13px] leading-5 text-[var(--bb-text-muted)]">
                {RISKS.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
              <p className="text-[12px] text-[var(--bb-text-muted)]">
                This is information, not financial advice. You can lose money.
              </p>
            </div>
          )}
        </div>
      </div>

      <TradeFooter stock={stock} ack={ack} onAckChange={setAck} onTrade={() => setTradeOpen(true)} />

      {tradeOpen && (
        <EvmTradeSheet
          chainId="base"
          chainName="Base"
          nativeSymbol="ETH"
          token={{ address: stock.address, symbol: stock.symbol }}
          initialMode="BUY"
          onClose={() => setTradeOpen(false)}
          noOneTap
        />
      )}

      {stock.pool && (
        <SetAlertModal
          isOpen={alertOpen}
          onClose={() => setAlertOpen(false)}
          mint={stock.address}
          poolAddress={stock.pool}
          symbol={tick(stock)}
          currentPrice={stock.dexPrice}
        />
      )}
    </main>
  );
}
