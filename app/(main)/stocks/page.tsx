'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import StocksTab from '@/components/base/StocksTab';
import type { StocksData } from '@/lib/baseStocks';

function isStocksData(v: unknown): v is StocksData {
  return typeof v === 'object' && v !== null && Array.isArray((v as { stocks?: unknown }).stocks);
}

export default function StocksPage() {
  const router = useRouter();
  const [data, setData] = useState<StocksData | null>(null);
  const [err, setErr] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setBusy(true);
    setErr(false);
    try {
      const r = await fetch('/api/base-stocks', { cache: 'no-store' });
      const j: unknown = await r.json().catch(() => null);
      if (!r.ok || !isStocksData(j)) throw new Error('bad response');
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
    <StocksTab
      data={data}
      err={err}
      busy={busy}
      onRefresh={() => void load()}
      onCheck={() => router.push('/base')}
    />
  );
}
