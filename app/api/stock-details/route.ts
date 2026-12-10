import { NextRequest, NextResponse } from 'next/server';
import { getUserFromRequest } from '@/lib/supabaseServer';
import type { StockDetails } from '@/lib/stocks/details';

export const maxDuration = 20;

const BASE = 'https://finnhub.io/api/v1';
const TTL_MS = 60 * 60 * 1000;
const SYMBOL_RE = /^[A-Z][A-Z.]{0,9}$/;

type Profile = {
  name?: string;
  weburl?: string;
  finnhubIndustry?: string;
  exchange?: string;
  ipo?: string;
  marketCapitalization?: number;
};

type Metric = { metric?: Record<string, unknown> };

const cache = new Map<string, { at: number; data: StockDetails }>();

function str(v: unknown): string | null {
  return typeof v === 'string' && v.trim() ? v.trim() : null;
}

function num(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

async function finnhub<T>(path: string, params: Record<string, string>): Promise<T | null> {
  try {
    const qs = new URLSearchParams(params).toString();
    const res = await fetch(`${BASE}${path}?${qs}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export async function GET(request: NextRequest) {
  const user = await getUserFromRequest(request);
  if (!user) return NextResponse.json({ error: 'Not authenticated.' }, { status: 401 });

  const symbol = (request.nextUrl.searchParams.get('symbol') ?? '').toUpperCase();
  if (!SYMBOL_RE.test(symbol)) {
    return NextResponse.json({ error: 'Invalid symbol.' }, { status: 400 });
  }

  const key = process.env.FINNHUB_API_KEY;
  if (!key) return NextResponse.json({ error: 'Stock details are not configured.' }, { status: 503 });

  const hit = cache.get(symbol);
  if (hit && Date.now() - hit.at < TTL_MS) return NextResponse.json({ details: hit.data });

  const [profile, metric] = await Promise.all([
    finnhub<Profile>('/stock/profile2', { symbol, token: key }),
    finnhub<Metric>('/stock/metric', { symbol, metric: 'all', token: key }),
  ]);

  if (!profile && !metric) {
    return NextResponse.json({ details: null });
  }

  const m = metric?.metric ?? {};
  const details: StockDetails = {
    name: str(profile?.name),
    industry: str(profile?.finnhubIndustry),
    website: str(profile?.weburl),
    exchange: str(profile?.exchange),
    ipo: str(profile?.ipo),
    marketCapUSDm: num(profile?.marketCapitalization),
    week52High: num(m['52WeekHigh']),
    week52Low: num(m['52WeekLow']),
    peRatio: num(m['peBasicExclExtraTTM']),
    beta: num(m['beta']),
    dividendYield: num(m['dividendYieldIndicatedAnnual']),
    epsTTM: num(m['epsTTM']),
  };

  cache.set(symbol, { at: Date.now(), data: details });
  return NextResponse.json({ details });
}
