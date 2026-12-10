'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronLeft } from 'lucide-react';
import StocksTab from '@/components/base/StocksTab';
import { getCachedStocks, setCachedStocks } from '@/lib/stocks/cache';
import type { StocksData } from '@/lib/baseStocks';

// Scoped dark palette: StocksTab reads --bx-* tokens, so we set them on this wrapper only.
const DARK_TOKENS = {
  '--bx-bg': '12 10 9',
  '--bx-surface': '28 25 23',
  '--bx-border': '52 47 43',
  '--bx-text': '245 245 244',
  '--bx-muted': '168 162 158',
  '--bx-accent': '249 115 22',
} as unknown as React.CSSProperties;

function isStocksData(v: unknown): v is StocksData {
  return typeof v === 'object' && v !== null && Array.isArray((v as { stocks?: unknown }).stocks);
}

export default function StocksListPage() {
  const router = useRouter();
  const [data, setData] = useState<StocksData | null>(() => getCachedStocks());
  const [err, setErr] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setBusy(true);
    setErr(false);
    try {
      const r = await fetch('/api/base-stocks', { cache: 'no-store' });
      const j: unknown = await r.json().catch(() => null);
      if (!r.ok || !isStocksData(j)) throw new Error('bad response');
      setCachedStocks(j);
      setData(j);
    } catch {
      setErr(true);
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <main className="min-h-screen bg-[rgb(12,10,9)]">
      <header className="sticky top-0 z-10 flex items-center gap-2 border-b border-white/10 bg-[rgb(12,10,9)] px-3 py-3">
        <button
          type="button"
          onClick={() => router.push('/community')}
          aria-label="Back"
          className="flex h-9 w-9 items-center justify-center rounded-full text-white"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <span className="text-[15px] font-semibold text-white">Stocks</span>
      </header>
      <div style={DARK_TOKENS} className="mx-auto max-w-xl px-4 pb-24 pt-4">
        <StocksTab
          data={data}
          err={err}
          busy={busy}
          onRefresh={() => void load()}
          onCheck={(address) => router.push('/stocks/' + address)}
        />
      </div>
    </main>
  );
}
