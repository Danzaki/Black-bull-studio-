import { NextRequest, NextResponse } from "next/server";
import { isAddress } from "viem";
import { limitRequest } from "@/lib/rateLimit";
import { getChain } from "@/lib/chains";

export const dynamic = "force-dynamic";

const ALCHEMY_NET: Record<string, string> = { bsc: "bnb-mainnet", base: "base-mainnet" };

function safeText(v: unknown, n: number): string {
  return typeof v === "string" ? v.replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, n) : "";
}
const lc = (x: unknown) => String(x ?? "").toLowerCase();

type Item = {
  hash: string;
  kind: "BUY" | "SELL" | "SWAP" | "SEND" | "RECEIVE";
  symbol: string;
  amount: number;
  otherSymbol: string;
  otherAmount: number | null;
  ts: string;
  note: string;
};

export async function GET(req: NextRequest) {
  const limited = limitRequest(req, "wallet-history", 30);
  if (limited) return limited;
  const chain = getChain(req.nextUrl.searchParams.get("chain"));
  const wallet = lc(req.nextUrl.searchParams.get("wallet"));

  const net = ALCHEMY_NET[chain.id];
  const key = process.env.ALCHEMY_API_KEY;
  if (!net) return NextResponse.json({ error: "Unsupported chain." }, { status: 400 });
  if (!key) return NextResponse.json({ error: "Server is missing ALCHEMY_API_KEY." }, { status: 500 });
  if (!isAddress(wallet)) return NextResponse.json({ error: "Invalid wallet address." }, { status: 400 });

  const url = `https://${net}.g.alchemy.com/v2/${key}`;
  const rpc = async (method: string, params: unknown[]) => {
    const r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(9000),
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    });
    const j = await r.json();
    if (j?.error) throw new Error(j.error.message || "rpc error");
    return j.result;
  };
  const page = (side: "fromAddress" | "toAddress") =>
    rpc("alchemy_getAssetTransfers", [
      {
        [side]: wallet,
        category: ["external", "erc20"],
        withMetadata: true,
        excludeZeroValue: true,
        maxCount: "0x3c",
        order: "desc",
      },
    ]);

  try {
    const [outR, inR] = await Promise.all([page("fromAddress"), page("toAddress")]);

    const byHash = new Map<string, any[]>();
    for (const t of [...(outR?.transfers ?? []), ...(inR?.transfers ?? [])]) {
      const h = String(t?.hash ?? "");
      if (!/^0x[0-9a-fA-F]{64}$/.test(h)) continue;
      const arr = byHash.get(h) ?? [];
      if (!(t.uniqueId && arr.some((x) => x.uniqueId === t.uniqueId))) arr.push(t);
      byHash.set(h, arr);
    }

    // Tokens sent to a contract (router or pool) are almost always a sale: check up to 25 recipients.
    const recipients = new Set<string>();
    for (const arr of Array.from(byHash.values())) {
      for (const t of arr) {
        if (t.category === "erc20" && lc(t.from) === wallet && t.to) recipients.add(lc(t.to));
      }
    }
    const isContract = new Map<string, boolean>();
    await Promise.all(
      Array.from(recipients)
        .slice(0, 25)
        .map(async (a) => {
          try {
            const c = await rpc("eth_getCode", [a, "latest"]);
            isContract.set(a, typeof c === "string" && c.length > 2);
          } catch {}
        }),
    );

    const nativeSym = chain.nativeSymbol;
    const items: Item[] = [];
    for (const [hash, arr] of Array.from(byHash.entries())) {
      const ts = String(arr[0]?.metadata?.blockTimestamp ?? "");
      const nativeOut = arr.find((t) => t.category === "external" && lc(t.from) === wallet && Number(t.value) > 0);
      const nativeIn = arr.find((t) => t.category === "external" && lc(t.to) === wallet && Number(t.value) > 0);
      const tokIn = arr.filter((t) => t.category === "erc20" && lc(t.to) === wallet);
      const tokOut = arr.filter((t) => t.category === "erc20" && lc(t.from) === wallet);
      const base = { hash, ts, note: "" };

      if (tokIn.length) {
        const got = tokIn[0];
        const sym = safeText(got.asset, 14) || "?";
        const amt = Number(got.value) || 0;
        if (nativeOut) {
          items.push({ ...base, kind: "BUY", symbol: sym, amount: amt, otherSymbol: nativeSym, otherAmount: Number(nativeOut.value) || 0 });
        } else if (tokOut.length) {
          items.push({
            ...base, kind: "SWAP", symbol: sym, amount: amt,
            otherSymbol: safeText(tokOut[0].asset, 14) || "?", otherAmount: Number(tokOut[0].value) || 0,
          });
        }
        // tokens that arrived with nothing paid are airdrops (often scams): skipped
      } else if (tokOut.length) {
        const out = tokOut[0];
        const sym = safeText(out.asset, 14) || "?";
        const amt = Number(out.value) || 0;
        if (nativeIn) {
          items.push({ ...base, kind: "SELL", symbol: sym, amount: amt, otherSymbol: nativeSym, otherAmount: Number(nativeIn.value) || 0 });
        } else if (isContract.get(lc(out.to))) {
          items.push({ ...base, kind: "SELL", symbol: sym, amount: amt, otherSymbol: nativeSym, otherAmount: null, note: "Amount received is not shown" });
        } else {
          items.push({ ...base, kind: "SEND", symbol: sym, amount: amt, otherSymbol: "", otherAmount: null });
        }
      } else if (nativeOut) {
        items.push({ ...base, kind: "SEND", symbol: nativeSym, amount: Number(nativeOut.value) || 0, otherSymbol: "", otherAmount: null });
      } else if (nativeIn) {
        items.push({ ...base, kind: "RECEIVE", symbol: nativeSym, amount: Number(nativeIn.value) || 0, otherSymbol: "", otherAmount: null });
      }
    }

    items.sort((a, b) => Date.parse(b.ts) - Date.parse(a.ts));
    return NextResponse.json({ chain: chain.id, wallet, items: items.slice(0, 40) });
  } catch {
    return NextResponse.json({ error: "Could not load history." }, { status: 502 });
  }
}
