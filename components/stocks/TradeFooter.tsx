'use client';

import type { Stock } from '@/lib/baseStocks';
import { tick } from '@/lib/stocks/format';

type Props = {
  stock: Stock;
  ack: boolean;
  onAckChange: (value: boolean) => void;
  onTrade: () => void;
};

export default function TradeFooter({ stock, ack, onAckChange, onTrade }: Props) {
  const canTrade = stock.dexPrice !== null && !stock.paused;

  return (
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
              {stock.paused
                ? 'Trading is paused for this token.'
                : 'Trade is not available yet: no DEX price for this stock.'}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <label className="flex items-start gap-2.5 text-[13px] leading-5 text-[var(--bb-text-muted)]">
              <input
                type="checkbox"
                checked={ack}
                onChange={(e) => onAckChange(e.target.checked)}
                className="mt-1 h-4 w-4 shrink-0"
              />
              <span>I am not in the U.S. or a restricted country, and I understand the risks above.</span>
            </label>
            <button
              type="button"
              disabled={!ack}
              onClick={onTrade}
              className="flex h-12 w-full items-center justify-center rounded-full bg-[var(--bb-accent)] text-[15px] font-bold text-white transition active:scale-[0.98] disabled:opacity-50"
            >
              Trade {tick(stock)}
            </button>
          </div>
        )}
      </div>
    </footer>
  );
}
