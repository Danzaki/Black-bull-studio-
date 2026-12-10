'use client';

import { useState, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import { ChevronLeft } from 'lucide-react';
import { useChainOHLCV } from '@/hooks/useChainOHLCV';
import type { Timeframe } from '@/types/terminal';
import type { Stock } from '@/lib/baseStocks';
import { monogramHue, tick } from '@/lib/stocks/format';

const SolanaTradingChart = dynamic(() => import('@/components/terminal/SolanaTradingChart'), {
  ssr: false,
  loading: () => <div className="h-full animate-pulse bg-[var(--bb-surface)]" />,
});

const TIMEFRAMES: [Timeframe, string][] = [
  ['15m', '15M'],
  ['1h', '1H'],
  ['4h', '4H'],
  ['1d', '1D'],
];

export function Logo({ s, size }: { s: Stock; size: number }) {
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

export function PriceChart({ s }: { s: Stock }) {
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

export function Frame({ children, onBack, title }: { children: ReactNode; onBack: () => void; title: string }) {
  return (
    <main className="min-h-screen bg-[var(--bb-bg)] text-[var(--bb-text)]">
      <header className="sticky top-0 z-10 flex items-center gap-2 border-b border-[var(--bb-border)] bg-[var(--bb-bg)] px-3 py-3">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to stocks"
          className="flex h-9 w-9 items-center justify-center rounded-full"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <span className="text-[15px] font-semibold">{title}</span>
      </header>
      {children}
    </main>
  );
}
