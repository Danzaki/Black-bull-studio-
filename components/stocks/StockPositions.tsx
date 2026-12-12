'use client';

import { useEffect, useState } from 'react';
import { authedFetch } from '@/lib/authedFetch';
import { fmtPrice, type Stock } from '@/lib/baseStocks';
import { tick } from '@/lib/stocks/format';

type Holding = { balance: number; valueUsd: number | null };

type State =
  | { status: 'loading' }
  | { status: 'signed-out' }
  | { status: 'error' }
  | { status: 'ready'; holding: Holding | null };

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null;
}

function parseHolding(json: unknown, address: string): Holding | null {
  if (!isRecord(json) || !Array.isArray(json.holdings)) return null;
  for (const item of json.holdings as unknown[]) {
    if (!isRecord(item)) continue;
    if (String(item.address).toLowerCase() !== address.toLowerCase()) continue;
    const balance = Number(item.balance);
    if (!Number.isFinite(balance)) return null;
    return { balance, valueUsd: typeof item.valueUsd === 'number' ? item.valueUsd : null };
  }
  return null;
}

const NOTE =
  'rounded-xl border border-[var(--bb-border)] bg-[var(--bb-surface)] p-4 text-[13px] text-[var(--bb-text-muted)]';

function Box({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-xl border border-[var(--bb-border)] bg-[var(--bb-surface)] p-4">
      <p className="text-[12px] text-[var(--bb-text-muted)]">{label}</p>
      <p className="mt-1 truncate text-[20px] font-semibold tabular-nums">{value}</p>
    </div>
  );
}

export default function StockPositions({ stock }: { stock: Stock }) {
  const [state, setState] = useState<State>({ status: 'loading' });

  useEffect(() => {
    let alive = true;
    const set = (next: State) => {
      if (alive) setState(next);
    };

    (async () => {
      try {
        const w = await authedFetch('/api/evm-wallet', { cache: 'no-store' });
        if (!w.ok) return set({ status: w.status === 401 ? 'signed-out' : 'error' });
        const wallet: unknown = await w.json().catch(() => null);
        const address = isRecord(wallet) && typeof wallet.address === 'string' ? wallet.address : null;
        if (!address) return set({ status: 'error' });

        const r = await fetch('/api/base-stock-holdings?address=' + encodeURIComponent(address), {
          cache: 'no-store',
        });
        if (!r.ok) return set({ status: 'error' });
        const json: unknown = await r.json().catch(() => null);
        set({ status: 'ready', holding: parseHolding(json, stock.address) });
      } catch {
        set({ status: 'error' });
      }
    })();

    return () => {
      alive = false;
    };
  }, [stock.address]);

  if (state.status === 'loading') {
    return <div className="h-24 animate-pulse rounded-xl bg-[var(--bb-surface)]" />;
  }
  if (state.status === 'signed-out') {
    return <p className={NOTE}>Sign in to see what you hold.</p>;
  }
  if (state.status === 'error') {
    return <p className={NOTE}>Could not read your balance right now. Try again in a moment.</p>;
  }
  if (!state.holding) {
    return <p className={NOTE}>You do not hold {tick(stock)} in your Black Bull wallet.</p>;
  }

  const { balance, valueUsd } = state.holding;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <Box label="Tokens" value={balance.toLocaleString(undefined, { maximumFractionDigits: 6 })} />
        <Box label="Value" value={valueUsd === null ? '--' : fmtPrice(valueUsd)} />
      </div>
      <p className="text-[12px] text-[var(--bb-text-muted)]">
        Profit and loss is not shown yet because we do not store your buy price.
      </p>
    </div>
  );
}
