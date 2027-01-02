import { limitRequest } from '@/lib/rateLimit';
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const SOL_MINT = "So11111111111111111111111111111111111111112";

type Holding = {
  mint: string;
  symbol: string;
  name: string;
  balance: number;
  decimals: number;
  valueUsd: number;
  imageUrl?: string;
  logoURI?: string;
};

async function fromHelius(address: string, key: string): Promise<Holding[]> {
  const r = await fetch(`https://mainnet.helius-rpc.com/?api-key=${key}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: "holdings",
      method: "getAssetsByOwner",
      params: {
        ownerAddress: address,
        page: 1,
        limit: 200,
        displayOptions: { showFungible: true, showNativeBalance: true },
      },
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  });
  if (!r.ok) throw new Error("helius_http_" + r.status);
  const j = await r.json();
  if (j?.error) throw new Error("helius_rpc_error");

  const out: Holding[] = [];
  const native = j?.result?.nativeBalance;
  if (native && Number(native.lamports) > 0) {
    out.push({
      mint: SOL_MINT,
      symbol: "SOL",
      name: "Solana",
      balance: Number(native.lamports) / 1e9,
      decimals: 9,
      valueUsd: Number(native.total_price) || 0,
    });
  }
  const items: any[] = Array.isArray(j?.result?.items) ? j.result.items : [];
  for (const it of items) {
    if (it?.interface !== "FungibleToken" && it?.interface !== "FungibleAsset") continue;
    const ti = it?.token_info ?? {};
    const decimals = Number(ti.decimals) || 0;
    const balance = (Number(ti.balance) || 0) / Math.pow(10, decimals);
    if (!(balance > 0)) continue;
    const img = it?.content?.links?.image || undefined;
    out.push({
      mint: String(it.id),
      symbol: String(ti.symbol || it?.content?.metadata?.symbol || "UNKNOWN"),
      name: String(it?.content?.metadata?.name || ti.symbol || "Unknown Token"),
      balance,
      decimals,
      valueUsd: Number(ti?.price_info?.total_price) || 0,
      imageUrl: img,
      logoURI: img,
    });
  }
  return out;
}

async function fromBirdeye(address: string, key: string): Promise<Holding[]> {
  const r = await fetch(`https://public-api.birdeye.so/v1/wallet/token_list?wallet=${address}`, {
    headers: { "X-API-KEY": key, "x-chain": "solana" },
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  });
  if (!r.ok) throw new Error("birdeye_http_" + r.status);
  const resData = await r.json();
  const items: any[] = resData?.data?.items || [];
  return items.map((item: any) => ({
    mint: item.address,
    symbol: item.symbol || "UNKNOWN",
    name: item.name || item.symbol || "Unknown Token",
    balance: item.uiAmount || 0,
    decimals: item.decimals || 6,
    valueUsd: item.valueUsd || 0,
    imageUrl: item.logoURI || item.icon || undefined,
    logoURI: item.logoURI || item.icon || undefined,
  }));
}

export async function GET(request: Request) {
  const limited = limitRequest(request as any, 'wallet-holdings', 60);
  if (limited) return limited;
  const { searchParams } = new URL(request.url);
  const address = searchParams.get("address");
  if (!address) {
    return NextResponse.json({ error: "Wallet address is required" }, { status: 400 });
  }

  const reasons: string[] = [];

  const heliusKey = process.env.HELIUS_API_KEY ?? process.env.NEXT_PUBLIC_HELIUS_API_KEY;
  if (heliusKey) {
    try {
      return NextResponse.json({ holdings: await fromHelius(address, heliusKey), source: "helius" });
    } catch (e: any) {
      reasons.push(String(e?.message ?? "helius_failed").slice(0, 40));
    }
  } else {
    reasons.push("no_helius_key");
  }

  const birdeyeKey = process.env.BIRDEYE_API_KEY;
  if (birdeyeKey) {
    try {
      return NextResponse.json({ holdings: await fromBirdeye(address, birdeyeKey), source: "birdeye" });
    } catch (e: any) {
      reasons.push(String(e?.message ?? "birdeye_failed").slice(0, 40));
    }
  } else {
    reasons.push("no_birdeye_key");
  }

  return NextResponse.json({ holdings: [], reason: reasons.join(",") });
}
