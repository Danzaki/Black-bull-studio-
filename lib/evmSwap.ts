import { createPublicClient, createWalletClient, getAddress, http, isAddress } from "viem";
import type { Account } from "viem";
import { base, bsc } from "viem/chains";
import { arc } from "@/lib/paymentChains";
import { getChain } from "@/lib/chains";

export type EvmChainId = "bsc" | "base" | "arc";
export const NATIVE_TOKEN = "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE";
const VIEM = { bsc, base, arc } as const;

export function isEvmChain(v: unknown): v is EvmChainId {
  return v === "bsc" || v === "base" || v === "arc";
}

export function publicClientFor(chainId: EvmChainId) {
  return createPublicClient({ chain: VIEM[chainId], transport: http(getChain(chainId).rpcUrl) });
}

export function walletClientFor(chainId: EvmChainId, account: Account) {
  return createWalletClient({ account, chain: VIEM[chainId], transport: http(getChain(chainId).rpcUrl) });
}

export function clampSlippage(bps: number): number {
  if (!Number.isFinite(bps)) return 100;
  return Math.min(2000, Math.max(10, Math.floor(bps)));
}

export interface FeeConfig {
  address: `0x${string}` | null;
  bps: number;
}

export function feeConfig(): FeeConfig {
  const raw = process.env.EVM_FEE_ADDRESS ?? "";
  const n = Math.floor(Number(process.env.EVM_FEE_BPS ?? 100));
  const bps = Number.isFinite(n) ? Math.min(300, Math.max(0, n)) : 0;
  if (!isAddress(raw) || bps === 0) return { address: null, bps: 0 };
  return { address: getAddress(raw), bps };
}

export function maxTradeNative(chainId: EvmChainId): number {
  const def = chainId === "bsc" ? 1 : chainId === "arc" ? 25 : 0.25;
  const envMax = chainId === "bsc" ? process.env.EVM_MAX_TRADE_BNB : chainId === "arc" ? process.env.EVM_MAX_TRADE_USDC : process.env.EVM_MAX_TRADE_ETH;
  const n = Number(envMax);
  return Number.isFinite(n) && n > 0 ? n : def;
}

export const FEE_RESERVE: Record<EvmChainId, string> = { bsc: "0.0002", base: "0.00003", arc: "0.05" };

interface VeloraOpts {
  chainId: EvmChainId;
  src: string;
  dest: string;
  amount: bigint;
  srcDecimals: number;
  destDecimals: number;
  user: string;
  slippageBps: number;
  fee: FeeConfig | null;
}

// One call returns a price route and a ready transaction. We never trust the
// response blindly: router, chain and sender are checked before anything is signed.
export async function veloraSwap(o: VeloraOpts): Promise<{ priceRoute: any; txParams: any }> {
  const url = new URL("https://api.velora.xyz/swap");
  const p = url.searchParams;
  p.set("srcToken", o.src);
  p.set("destToken", o.dest);
  p.set("amount", o.amount.toString());
  p.set("srcDecimals", String(o.srcDecimals));
  p.set("destDecimals", String(o.destDecimals));
  p.set("side", "SELL");
  p.set("network", String(VIEM[o.chainId].id));
  p.set("userAddress", o.user);
  p.set("slippage", String(o.slippageBps));
  p.set("version", "6.2");
  if (o.fee?.address && o.fee.bps > 0) {
    p.set("partnerAddress", o.fee.address);
    p.set("partnerFeeBps", String(o.fee.bps));
    p.set("isDirectFeeTransfer", "true");
  }

  const r = await fetch(url, { headers: { Accept: "application/json" }, cache: "no-store" });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j?.priceRoute || !j?.txParams) {
    throw new Error(`velora: ${j?.error ?? r.status}`);
  }
  const { priceRoute, txParams } = j;
  if (String(txParams.to).toLowerCase() !== String(priceRoute.contractAddress).toLowerCase()) {
    throw new Error("velora: unexpected router");
  }
  if (Number(txParams.chainId) !== VIEM[o.chainId].id) throw new Error("velora: wrong chain");
  if (String(txParams.from).toLowerCase() !== o.user.toLowerCase()) throw new Error("velora: wrong sender");
  return { priceRoute, txParams };
}

// ---------------------------------------------------------------------------
// Arc: Velora has no route there, so Arc swaps go through KyberSwap.
// kyberSwap returns the same { priceRoute, txParams } shape as veloraSwap.
// ---------------------------------------------------------------------------
const KYBER_API = "https://aggregator-api.kyberswap.com";
// KyberSwap MetaAggregationRouterV2 as returned by the API on Arc. Any other router is refused before signing.
const KYBER_ROUTER = "0x6131B5fae19EA4f9D964eAc0408E4408b66337b5";
const KYBER_SLUG: Partial<Record<EvmChainId, string>> = { arc: "arc" };
const KYBER_TIMEOUT_MS = 10_000;
const KYBER_HEADERS = { Accept: "application/json", "Content-Type": "application/json", "x-client-id": "blackbull" };

async function kyberJson(url: string, init?: RequestInit) {
  const r = await fetch(url, { ...init, headers: KYBER_HEADERS, cache: "no-store", signal: AbortSignal.timeout(KYBER_TIMEOUT_MS) });
  const j = await r.json().catch(() => null);
  if (!r.ok || j?.code !== 0 || !j?.data) throw new Error(`kyber: ${j?.message ?? r.status}`);
  return j.data;
}

export async function kyberSwap(o: VeloraOpts): Promise<{ priceRoute: any; txParams: any }> {
  const slug = KYBER_SLUG[o.chainId];
  if (!slug) throw new Error("kyber: unsupported chain");
  const base = `${KYBER_API}/${slug}/api/v1`;

  const query = new URLSearchParams({ tokenIn: o.src, tokenOut: o.dest, amountIn: o.amount.toString() });
  const route = await kyberJson(`${base}/routes?${query}`);
  const summary = route.routeSummary;
  if (!summary) throw new Error("kyber: no route");
  if (
    String(summary.tokenIn).toLowerCase() !== o.src.toLowerCase() ||
    String(summary.tokenOut).toLowerCase() !== o.dest.toLowerCase()
  ) {
    throw new Error("kyber: unexpected tokens");
  }

  const built = await kyberJson(`${base}/route/build`, {
    method: "POST",
    body: JSON.stringify({
      routeSummary: summary,
      sender: o.user,
      recipient: o.user,
      slippageTolerance: o.slippageBps,
      source: "blackbull",
    }),
  });
  if (String(built.routerAddress).toLowerCase() !== KYBER_ROUTER.toLowerCase()) throw new Error("kyber: unexpected router");
  if (String(built.amountIn) !== o.amount.toString()) throw new Error("kyber: amount mismatch");
  const value = o.src.toLowerCase() === NATIVE_TOKEN.toLowerCase() ? o.amount.toString() : "0";
  if (String(built.transactionValue ?? "0") !== value) throw new Error("kyber: unexpected value");

  return {
    priceRoute: {
      destAmount: String(built.amountOut),
      srcUSD: built.amountInUsd,
      destUSD: built.amountOutUsd,
      gasCostUSD: built.gasUsd,
    },
    txParams: { to: built.routerAddress, data: built.data, value, chainId: VIEM[o.chainId].id, from: o.user },
  };
}

export function dexSwap(o: VeloraOpts): Promise<{ priceRoute: any; txParams: any }> {
  return o.chainId === "arc" ? kyberSwap(o) : veloraSwap(o);
}
