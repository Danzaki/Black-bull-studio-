import { NextRequest, NextResponse } from "next/server";
import { createWalletClient, erc20Abi, formatEther, getAddress, http, isAddress, parseEther } from "viem";
import { base as baseChain } from "viem/chains";
import { getChain } from "@/lib/chains";
import { BASE_DATA_SUFFIX } from "@/lib/builderCode";
import { recordTrade } from "@/lib/tradeHistory";
import { getUserFromRequest } from "@/lib/supabaseServer";
import { ensureEvmWallet, loadEvmAccount } from "@/lib/evmCustodial";
import {
  FEE_RESERVE,
  NATIVE_TOKEN,
  clampSlippage,
  feeConfig,
  isEvmChain,
  maxTradeNative,
  publicClientFor,
  dexSwap,
  walletClientFor,
} from "@/lib/evmSwap";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function bad(error: string, status = 400) {
  return NextResponse.json({ error }, { status });
}

export async function POST(request: NextRequest) {
  const user = await getUserFromRequest(request);
  if (!user) return bad("Not authenticated.", 401);

  let body: { chain?: string; side?: string; token?: string; amount?: string; pct?: number; slippageBps?: number; symbol?: string };
  try {
    body = await request.json();
  } catch {
    return bad("Invalid body.");
  }

  const chainId = body.chain;
  if (!isEvmChain(chainId)) return bad("Unsupported chain.");
  const tokenRaw = String(body.token ?? "");
  if (!isAddress(tokenRaw)) return bad("Invalid token.");
  const side = body.side === "SELL" ? "SELL" : body.side === "BUY" ? "BUY" : null;
  if (!side) return bad("Invalid side.");
  const slippageBps = clampSlippage(Number(body.slippageBps ?? 100));

  try {
    const own = getAddress(await ensureEvmWallet(user.id));
    const account = await loadEvmAccount(user.id);
    if (!account) return bad("Wallet not found.", 404);

    const token = getAddress(tokenRaw);
    const pc = publicClientFor(chainId);
    const wc = walletClientFor(chainId, account);
    const wcAttr: typeof wc =
      chainId === "base" && process.env.BUILDER_CODE_SWAPS !== "off"
        ? (createWalletClient({ account, chain: baseChain, transport: http(getChain("base").rpcUrl), dataSuffix: BASE_DATA_SUFFIX }) as unknown as typeof wc)
        : wc;
    const fee = feeConfig();

    const [decimals, tokenBal, nativeBal] = await Promise.all([
      pc.readContract({ address: token, abi: erc20Abi, functionName: "decimals" }),
      pc.readContract({ address: token, abi: erc20Abi, functionName: "balanceOf", args: [own] }),
      pc.getBalance({ address: own }),
    ]);
    const tokenDec = Number(decimals);
    const reserve = parseEther(FEE_RESERVE[chainId]);
    if (nativeBal < reserve) return bad("Not enough native token for network fees.");

    if (side === "BUY") {
      const amt = String(body.amount ?? "");
      if (!/^\d{1,9}(\.\d{1,18})?$/.test(amt)) return bad("Invalid amount.");
      const amountIn = parseEther(amt);
      if (amountIn <= BigInt(0)) return bad("Invalid amount.");
      if (Number(formatEther(amountIn)) > maxTradeNative(chainId)) return bad("Amount exceeds the per-trade limit.");
      if (amountIn + reserve > nativeBal) return bad("Insufficient balance.");

      const feeAmt = (amountIn * BigInt(fee.bps)) / BigInt(10000);
      const swapIn = amountIn - feeAmt;
      const { priceRoute, txParams } = await dexSwap({
        chainId,
        src: NATIVE_TOKEN,
        dest: token,
        amount: swapIn,
        srcDecimals: 18,
        destDecimals: tokenDec,
        user: own,
        slippageBps,
        fee: null,
      });
      const value = BigInt(txParams.value);
      if (value !== swapIn) return bad("Quote mismatch. Try again.", 502);
      const to = txParams.to as `0x${string}`;
      const data = txParams.data as `0x${string}`;

      let gas: bigint;
      try {
        gas = await pc.estimateGas({ account, to, data, value });
      } catch (e) {
        const why = String((e as any)?.shortMessage ?? (e as any)?.message ?? e).replace(/\s+/g, " ").slice(0, 160);
        console.error("evm-swap estimateGas:", why);
        return bad(why.includes("0xcea9e31d") ? "The price moved, or this token takes a fee on every trade, so you would receive less than your slippage allows. Raise slippage (try 10%) and try again." : "This swap would fail (" + why + ")", 422);
      }
      const hash = await wcAttr.sendTransaction({ to, data, value, gas: (gas * BigInt(12)) / BigInt(10) });
      if (fee.address && feeAmt > BigInt(0)) {
        const { createClient } = await import("@supabase/supabase-js");
        const { error: insErr } = await createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
          .from("evm_swap_fees")
          .insert({ hash, user_id: user.id, chain: chainId, fee_wei: feeAmt.toString(), fee_address: fee.address });
        if (insErr) console.error("evm-swap fee row:", insErr.message);
      }
      await recordTrade({ userId: user.id, chain: chainId, side: "BUY", token: token, symbol: body.symbol, amount: amt, unit: getChain(chainId).nativeSymbol, hash, tokenAmount: priceRoute?.destAmount ? Number(priceRoute.destAmount) / Math.pow(10, tokenDec) : null, nativeAmount: Number(amt), usdValue: (() => { const s = Number(priceRoute?.srcUSD); const w = Number(formatEther(swapIn)); return Number.isFinite(s) && s > 0 && w > 0 ? (s / w) * Number(amt) : null; })() });
      return NextResponse.json({ success: true, hash, pending: true });
    }

    // SELL
    const pct = Math.floor(Number(body.pct ?? 0));
    if (!(pct >= 1 && pct <= 100)) return bad("Invalid percentage.");
    const amountIn = pct === 100 ? tokenBal : (tokenBal * BigInt(pct)) / BigInt(100);
    if (amountIn <= BigInt(0)) return bad("Nothing to sell.");

    const { priceRoute, txParams } = await dexSwap({
      chainId,
      src: token,
      dest: NATIVE_TOKEN,
      amount: amountIn,
      srcDecimals: tokenDec,
      destDecimals: 18,
      user: own,
      slippageBps,
      fee: chainId === "arc" ? null : fee,
    });
    const spender = getAddress(txParams.to);
    const to = spender;
    const data = txParams.data as `0x${string}`;

    const allowance = await pc.readContract({
      address: token,
      abi: erc20Abi,
      functionName: "allowance",
      args: [own, spender],
    });
    if (allowance < amountIn) {
      const approveHash = await wc.writeContract({
        address: token,
        abi: erc20Abi,
        functionName: "approve",
        args: [spender, amountIn],
      });
      const ar = await pc.waitForTransactionReceipt({ hash: approveHash, timeout: 40_000 });
      if (ar.status !== "success") return bad("Approval failed.", 502);
    }

    let gas: bigint;
    try {
      gas = await pc.estimateGas({ account, to, data, value: BigInt(0) });
    } catch (e) {
      const why = String((e as any)?.shortMessage ?? (e as any)?.message ?? e).replace(/\s+/g, " ").slice(0, 160);
      console.error("evm-swap estimateGas:", why);
      return bad(why.includes("0xcea9e31d") ? "The price moved, or this token takes a fee on every trade, so you would receive less than your slippage allows. Raise slippage (try 10%) and try again." : "This swap would fail (" + why + ")", 422);
    }
    const hash = await wcAttr.sendTransaction({ to, data, value: BigInt(0), gas: (gas * BigInt(12)) / BigInt(10) });
    await recordTrade({ userId: user.id, chain: chainId, side: "SELL", token: token, symbol: body.symbol, amount: Number(amountIn) / Math.pow(10, tokenDec), unit: "TOKEN", hash, tokenAmount: Number(amountIn) / Math.pow(10, tokenDec), nativeAmount: priceRoute?.destAmount ? Number(priceRoute.destAmount) / 1e18 : null, usdValue: Number(priceRoute?.destUSD) > 0 ? Number(priceRoute.destUSD) : null });
    return NextResponse.json({ success: true, hash, pending: true });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error("evm-swap:", msg);
    return bad((msg.startsWith("velora:") || msg.startsWith("kyber:")) ? "No route found for this amount." : "Swap failed.", 502);
  }
}
