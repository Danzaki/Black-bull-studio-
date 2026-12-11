'use client';

import { useEffect, useState } from 'react';
import { authedFetch } from '@/lib/authedFetch';
import type { StockDetails } from '@/lib/stocks/details';

type Row = [string, string];

function marketCap(millions: number | null): string | null {
  if (millions === null) return null;
  if (millions >= 1_000_000) return `$${(millions / 1_000_000).toFixed(2)}T`;
  if (millions >= 1_000) return `$${(millions / 1_000).toFixed(1)}B`;
  return `$${millions.toFixed(0)}M`;
}

function fixed(v: number | null, digits = 2): string | null {
  return v === null ? null : v.toFixed(digits);
}

function isDetailsResponse(v: unknown): v is { details: StockDetails | null } {
  return typeof v === 'object' && v !== null && 'details' in v;
}

export default function StockAbout({
  symbol,
  onDetails,
}: {
  symbol: string;
  onDetails?: (details: StockDetails | null) => void;
}) {
  const [details, setDetails] = useState<StockDetails | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'unavailable'>('loading');

  useEffect(() => {
    let alive = true;
    setDetails(null);
    onDetails?.(null);
    (async () => {
      try {
        const res = await authedFetch(`/api/stock-details?symbol=${encodeURIComponent(symbol)}`, {
          cache: 'no-store',
        });
        const json: unknown = await res.json().catch(() => null);
        if (!alive) return;
        const d = res.ok && isDetailsResponse(json) ? json.details : null;
        setDetails(d);
        onDetails?.(d);
        setState(d ? 'ready' : 'unavailable');
      } catch {
        if (alive) {
          setDetails(null);
          onDetails?.(null);
          setState('unavailable');
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [symbol, onDetails]);

  if (state === 'loading') {
    return <p className="mt-6 text-[13px] text-[var(--bb-text-muted)]">Loading company details...</p>;
  }
  if (!details) return null;

  const rows: Row[] = [];
  const add = (label: string, value: string | null) => {
    if (value) rows.push([label, value]);
  };

  add('Industry', details.industry);
  add('Market cap', marketCap(details.marketCapUSDm));
  add(
    '52-week range',
    details.week52Low !== null && details.week52High !== null
      ? `$${fixed(details.week52Low)} – $${fixed(details.week52High)}`
      : null,
  );
  add('P/E ratio', fixed(details.peRatio, 1));
  add('EPS (TTM)', details.epsTTM !== null ? `$${fixed(details.epsTTM)}` : null);
  add('Beta', fixed(details.beta));
  add('Dividend yield', details.dividendYield !== null ? `${fixed(details.dividendYield)}%` : null);
  add('Listed', details.ipo);
  add('Exchange', details.exchange);

  if (rows.length === 0) return null;

  return (
    <section className="mt-6">
      <h2 className="text-[17px] font-bold">About the company</h2>
      <dl className="mt-3 grid grid-cols-2 gap-x-6">
        {rows.map(([label, value]) => (
          <div key={label} className="border-b border-[var(--bb-border)] py-3">
            <dt className="text-[12px] text-[var(--bb-text-muted)]">{label}</dt>
            <dd className="mt-1 text-[16px] font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {details.website && (
        <a
          href={details.website}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-3 inline-block text-[13px] text-[#7aa7ff] underline underline-offset-4"
        >
          Company website
        </a>
      )}
    </section>
  );
}
