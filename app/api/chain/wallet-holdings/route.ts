import { NextRequest, NextResponse } from "next/server";
import { limitRequest } from "@/lib/rateLimit";
import { createPublicClient, formatEther, formatUnits, http, isAddress } from "viem";
import { CHAINS, getChain } from "@/lib/chains";
import { arc } from "@/lib/paymentChains";

export const dynamic = "force-dynamic";

const ALCHEMY_NET: Record<string, string> = { bsc: "bnb-mainnet", base: "base-mainnet" };
const WRAPPED: Record<string, string> = {
  bsc: "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c",
  base: "0x4200000000000000000000000000000000000006",
};
const GECKO = "https://api.geckoterminal.com/api/v2";

// Token names are written by their creators (often scammers): strip control characters and markup, cap length.
function safeText(v: unknown, n: number): string {
  return typeof v === "string" ? v.replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, n) : "";
}

function cleanImage(u: unknown): string | null {
  return typeof u === "string" && u.startsWith("http") && !u.includes("missing") ? u : null;
}

// Arc: USDC is the native token, so the wallet balance is the native balance and is worth $1 per unit.
// No token-list provider is wired for Arc yet, so only the native balance is returned.
async function arcHoldings(wallet: string) {
  if (!isAddress(wallet)) return NextResponse.json({ error: "Invalid wallet address." }, { status: 400 });
  try {
    const client = createPublicClient({ chain: arc, transport: http(CHAINS.arc.rpcUrl) });
    const balance = Number(formatEther(await client.getBalance({ address: wallet })));
    const native = { symbol: CHAINS.arc.nativeSymbol, balance, priceUsd: 1, valueUsd: balance };
    return NextResponse.json({
      chain: "arc", wallet, native, holdings: [], dust: [], unverified: [], totalValueUsd: balance, hiddenCount: 0,
    });
  } catch {
    return NextResponse.json({ error: "Failed to load wallet." }, { status: 502 });
  }
}

export async function GET(req: NextRequest) {
  const limited = limitRequest(req, "wallet-holdings", 40);
  if (limited) return limited;
  const chain = getChain(req.nextUrl.searchParams.get("chain"));
  const wallet = req.nextUrl.searchParams.get("wallet") ?? "";
  if (chain.id === "arc") return arcHoldings(wallet);

  const net = ALCHEMY_NET[chain.id];
  const key = process.env.ALCHEMY_API_KEY;
  if (!net) return NextResponse.json({ error: "Unsupported chain." }, { status: 400 });
  if (!key) return NextResponse.json({ error: "Server is missing ALCHEMY_API_KEY." }, { status: 500 });
  if (!isAddress(wallet)) return NextResponse.json({ error: "Invalid wallet address." }, { status: 400 });

  const url = `https://${net}.g.alchemy.com/v2/${key}`;
  const client = createPublicClient({ transport: http(url) });

  try {
    // 1) token balances + native balance
    const [balRes, nativeWei] = await Promise.all([
      fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "alchemy_getTokenBalances", params: [wallet, "erc20"] }),
      }).then((r) => r.json()),
      client.getBalance({ address: wallet as `0x${string}` }),
    ]);

    if (balRes.error) throw new Error(balRes.error.message || "balance lookup failed");

    const raw: { address: string; hex: string }[] = [];
    for (const t of balRes.result?.tokenBalances ?? []) {
      try {
        if (t.tokenBalance && BigInt(t.tokenBalance) > BigInt(0)) {
          raw.push({ address: String(t.contractAddress).toLowerCase(), hex: t.tokenBalance });
        }
      } catch {}
    }
    const candidates = raw.slice(0, 90);

    // 2) prices, names, images (only listed tokens get a price, which filters spam)
    const priced = new Map<string, any>();
    for (let i = 0; i < candidates.length; i += 30) {
      const chunk = candidates.slice(i, i + 30).map((c) => c.address).join(",");
      try {
        const r = await fetch(`${GECKO}/networks/${chain.geckoNetwork}/tokens/multi/${chunk}`, {
          headers: { Accept: "application/json" },
          cache: "no-store",
        });
        if (!r.ok) continue;
        for (const d of (await r.json()).data ?? []) {
          const a = d.attributes ?? {};
          priced.set(String(a.address).toLowerCase(), a);
        }
      } catch {}
    }

    const holdings = candidates
      .map((c) => {
        const a = priced.get(c.address);
        if (!a || !a.price_usd || a.decimals == null) return null;
        const balance = Number(formatUnits(BigInt(c.hex), Number(a.decimals)));
        const price = Number(a.price_usd);
        return {
          address: c.address,
          symbol: a.symbol ?? "?",
          name: a.name ?? a.symbol ?? "Unknown",
          imageUrl: cleanImage(a.image_url),
          decimals: Number(a.decimals),
          balance,
          priceUsd: price,
          valueUsd: balance * price,
        };
      })
      .filter((h): h is NonNullable<typeof h> => h !== null && h.valueUsd >= 0.01)
      .sort((a, b) => b.valueUsd - a.valueUsd);

    // 3) native coin value (price taken from the wrapped token)
    let nativePrice = 0;
    try {
      const nr = await fetch(`${GECKO}/networks/${chain.geckoNetwork}/tokens/${WRAPPED[chain.id]}`, {
        headers: { Accept: "application/json" },
        cache: "no-store",
      });
      if (nr.ok) nativePrice = Number((await nr.json()).data?.attributes?.price_usd ?? 0);
    } catch {}
    const nativeBalance = Number(formatEther(nativeWei));
    const native = {
      symbol: chain.nativeSymbol,
      balance: nativeBalance,
      priceUsd: nativePrice,
      valueUsd: nativeBalance * nativePrice,
    };

    const totalValueUsd = native.valueUsd + holdings.reduce((s, h) => s + h.valueUsd, 0);
    const heldAddrs = new Set(holdings.map((h) => h.address));

    // Listed tokens worth under $0.01: shown as small balances instead of being hidden.
    const dust = candidates
      .map((c) => {
        const a = priced.get(c.address);
        if (!a || !a.price_usd || a.decimals == null || heldAddrs.has(c.address)) return null;
        const balance = Number(formatUnits(BigInt(c.hex), Number(a.decimals)));
        const price = Number(a.price_usd);
        return {
          address: c.address,
          symbol: safeText(a.symbol, 14) || "?",
          name: safeText(a.name ?? a.symbol, 30) || "Unknown",
          imageUrl: cleanImage(a.image_url),
          decimals: Number(a.decimals),
          balance,
          priceUsd: price,
          valueUsd: balance * price,
        };
      })
      .filter((h): h is NonNullable<typeof h> => h !== null && h.balance > 0)
      .sort((a, b) => b.valueUsd - a.valueUsd)
      .slice(0, 30);
    const dustAddrs = new Set(dust.map((d) => d.address));

    // No price anywhere: unverified, often airdropped scam tokens. Flagged, no value is shown for them.
    const unpriced = candidates.filter((c) => !heldAddrs.has(c.address) && !dustAddrs.has(c.address)).slice(0, 12);
    const unverified = (
      await Promise.all(
        unpriced.map(async (c) => {
          try {
            const r = await fetch(url, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              cache: "no-store",
              signal: AbortSignal.timeout(6000),
              body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "alchemy_getTokenMetadata", params: [c.address] }),
            });
            const m = (await r.json())?.result;
            const dec = Number(m?.decimals);
            if (!Number.isFinite(dec) || dec < 0 || dec > 36) return null;
            return {
              address: c.address,
              symbol: safeText(m?.symbol, 14) || "?",
              name: safeText(m?.name, 30) || "Unknown",
              balance: Number(formatUnits(BigInt(c.hex), dec)),
              risk: "unverified" as const,
            };
          } catch {
            return null;
          }
        }),
      )
    ).filter((x): x is NonNullable<typeof x> => x !== null);

    const hiddenCount = Math.max(0, raw.length - holdings.length - dust.length - unverified.length);

    return NextResponse.json({ chain: chain.id, wallet, native, holdings, dust, unverified, totalValueUsd, hiddenCount });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Failed to load wallet." }, { status: 502 });
  }
}
