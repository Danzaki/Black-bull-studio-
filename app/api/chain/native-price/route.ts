import { NextRequest, NextResponse } from "next/server";
import { getChain } from "@/lib/chains";

export const dynamic = "force-dynamic";

const WRAPPED: Record<string, string> = {
  bsc: "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c",
  base: "0x4200000000000000000000000000000000000006",
};

export async function GET(req: NextRequest) {
  const chain = getChain(req.nextUrl.searchParams.get("chain"));
  if (chain.id === "arc") return NextResponse.json({ priceUsd: 1 }); // USDC is Arc's native token
  const w = WRAPPED[chain.id];
  if (!w) return NextResponse.json({ error: "Unsupported chain." }, { status: 400 });
  try {
    const r = await fetch(`https://api.geckoterminal.com/api/v2/networks/${chain.geckoNetwork}/tokens/${w}`, {
      headers: { Accept: "application/json" },
      next: { revalidate: 60 },
      signal: AbortSignal.timeout(7000),
    });
    const j = r.ok ? await r.json() : null;
    const p = Number(j?.data?.attributes?.price_usd);
    if (!(p > 0)) return NextResponse.json({ error: "No price." }, { status: 502 });
    return NextResponse.json({ priceUsd: p });
  } catch {
    return NextResponse.json({ error: "No price." }, { status: 502 });
  }
}
