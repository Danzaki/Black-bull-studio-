import { NextRequest, NextResponse } from "next/server";
import { limitRequest } from "@/lib/rateLimit";
import { getChain, type ChainId } from "@/lib/chains";

export const revalidate = 30;

const GECKO = "https://api.geckoterminal.com/api/v2";
const MAX_TOKENS = 30;

// Arc is young: "trending" alone is short and repeats tokens (one token, many pools),
// so its pool lists are merged and de-duplicated by token.
const MERGED_ENDPOINTS: Partial<Record<ChainId, string[]>> = {
  arc: ["trending_pools", "pools", "new_pools"],
};
const DEFAULT_ENDPOINTS = ["trending_pools"];

type Meta = { image: string | null; symbol: string | null };
type GeckoPool = {
  attributes?: Record<string, any>;
  relationships?: { base_token?: { data?: { id?: string } } };
};
type GeckoPage = {
  data?: GeckoPool[];
  included?: { id: string; attributes?: { image_url?: string; symbol?: string } }[];
};

async function fetchPage(network: string, endpoint: string): Promise<GeckoPage> {
  const r = await fetch(`${GECKO}/networks/${network}/${endpoint}?include=base_token`, {
    headers: { Accept: "application/json" },
    next: { revalidate: 30 },
  });
  if (!r.ok) throw new Error("upstream");
  return r.json();
}

function toToken(chainId: ChainId, pool: GeckoPool, meta: Map<string, Meta>) {
  const a = pool.attributes ?? {};
  const baseId = pool.relationships?.base_token?.data?.id ?? "";
  return {
    chain: chainId,
    pool: a.address as string,
    address: baseId.split("_")[1] ?? "",
    name: meta.get(baseId)?.symbol ?? String(a.name ?? "").split(" / ")[0],
    imageUrl: meta.get(baseId)?.image ?? null,
    priceUsd: Number(a.base_token_price_usd ?? 0),
    change24h: Number(a.price_change_percentage?.h24 ?? 0),
    change1h: Number(a.price_change_percentage?.h1 ?? 0),
    volume24h: Number(a.volume_usd?.h24 ?? 0),
    liquidity: Number(a.reserve_in_usd ?? 0),
    fdv: Number(a.fdv_usd ?? 0),
  };
}

export async function GET(req: NextRequest) {
  const limited = limitRequest(req, "trending", 120);
  if (limited) return limited;
  const chain = getChain(req.nextUrl.searchParams.get("chain"));
  const endpoints = MERGED_ENDPOINTS[chain.id] ?? DEFAULT_ENDPOINTS;
  const merged = endpoints.length > 1;

  try {
    const settled = await Promise.allSettled(endpoints.map((e) => fetchPage(chain.geckoNetwork, e)));
    const pages = settled.flatMap((s) => (s.status === "fulfilled" ? [s.value] : []));
    if (pages.length === 0) return NextResponse.json({ error: "upstream" }, { status: 502 });

    const meta = new Map<string, Meta>();
    for (const page of pages) {
      for (const i of page.included ?? []) {
        const img = i.attributes?.image_url;
        meta.set(i.id, {
          image: img && !String(img).includes("missing") ? img : null,
          symbol: i.attributes?.symbol ?? null,
        });
      }
    }

    const all = pages.flatMap((page) => (page.data ?? []).map((p) => toToken(chain.id, p, meta)));
    if (!merged) return NextResponse.json({ chain: chain.id, tokens: all });

    // One entry per token: keep the pool with the most liquidity.
    const byToken = new Map<string, (typeof all)[number]>();
    for (const t of all) {
      if (!t.address) continue;
      const key = t.address.toLowerCase();
      const prev = byToken.get(key);
      if (!prev || t.liquidity > prev.liquidity) byToken.set(key, t);
    }
    const tokens = [...byToken.values()].sort((a, b) => b.volume24h - a.volume24h).slice(0, MAX_TOKENS);
    return NextResponse.json({ chain: chain.id, tokens });
  } catch {
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }
}
