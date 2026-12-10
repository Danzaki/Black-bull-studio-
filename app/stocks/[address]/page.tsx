'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import { Bell, ShieldCheck, Star } from 'lucide-react';
import { ageText, fmtPrice, fmtUsd, navState, type Stock } from '@/lib/baseStocks';
import { getCachedStocks, setCachedStocks } from '@/lib/stocks/cache';
import { gapText, isStocksData, MIN_LIQ, RISKS, tick } from '@/lib/stocks/format';
import { loadWatch, saveWatch } from '@/lib/stockWatch';
import { Frame, Logo, PriceChart } from '@/components/stocks/StockParts';
import TradeFooter from '@/components/stocks/TradeFooter';
import StockAbout from '@/components/stocks/StockAbout';

const EvmTradeSheet = dynamic(() => import('@/components/terminal/EvmTradeSheet'), {
  ssr: false,
  loading: () => null,
});
const SetAlertModal = dynamic(() => import('@/components/terminal/SetAlertModal'), {
  ssr: false,
  loading: () => null,
});

export default function StockPage() {
  const router = useRouter();
  const params = useParams<{ address: string }>();
  const address = String(params?.address ?? '').toLowerCase();

  const [stock, setStock] = useState<Stock | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'missing' | 'error'>('loading');
  const [ack, setAck] = useState(false);
  const [watched, setWatched] = useState(false);
  const [alertOpen, setAlertOpen] = useState(false);
  const [tradeOpen, setTradeOpen] = useState(false);

  useEffect(() => {
    let alive = true;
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
  const showReference = stock.navPrice !== null && stock.navPrice !== stock.dexPrice;
  const change = stock.change24h;
  const changeTone =
    change == null ? 'text-[var(--bb-text-muted)]' : change >= 0 ? 'text-[var(--bb-up)]' : 'text-[var(--bb-down)]';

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

  return (
    <Frame onBack={back} title={tick(stock)}>
      <div className="mx-auto max-w-xl px-4 pb-44 pt-5">
        <div className="flex items-center gap-3">
          <Logo s={stock} size={48} />
          <div className="min-w-0 flex-1">
            <h1 className="flex items-center gap-1.5 text-[22px] font-bold leading-6 tracking-tight">
              {tick(stock)}
              <button
                type="button"
                aria-label={watched ? 'Remove from watchlist' : 'Add to watchlist'}
                onClick={toggleWatch}
                className="flex h-7 w-7 items-center justify-center"
              >
                <Star
                  className={'h-[18px] w-[18px] ' + (watched ? 'fill-amber-300 text-amber-300' : 'text-[var(--bb-text-muted)]')}
                />
              </button>
              {stock.pool && (
                <button
                  type="button"
                  aria-label="Price alert"
                  onClick={() => setAlertOpen(true)}
                  className="flex h-7 w-7 items-center justify-center"
                >
                  <Bell className="h-[18px] w-[18px] text-[var(--bb-text-muted)]" />
                </button>
              )}
              <ShieldCheck className="h-[18px] w-[18px] text-[#7aa7ff]" aria-label="In Coinbase's official list" />
            </h1>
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

        <StockAbout symbol={tick(stock)} />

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
    </Frame>
  );
}
