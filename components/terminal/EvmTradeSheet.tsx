"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ExternalLink, SlidersHorizontal, X, Zap } from "lucide-react";
import { computePosition, sellPnlUsd, usdFmt, pxFmt } from "@/lib/position";
import { getChain } from "@/lib/chains";
import { getSupabaseClient } from "@/lib/supabaseClient";

type Mode = "BUY" | "SELL";

interface Props {
  chainId: "bsc" | "base" | "arc";
  chainName: string;
  nativeSymbol: string;
  token: { address: string; symbol: string };
  initialMode: Mode;
  onClose: () => void;
  noOneTap?: boolean;
}

interface Quote {
  outAmount: string;
  impactPct: number | null;
  gasUsd: number | null;
  feeBps: number;
  balances: { native: number; token: number };
}

const BUY_PRESETS: Record<"bsc" | "base" | "arc", string[]> = {
  bsc: ["0.0002", "0.0005", "0.001", "0.005"],
  base: ["0.00005", "0.0001", "0.0005", "0.002"],
  arc: ["1", "5", "10", "25"],
};
const SELL_PCTS = [25, 50, 75, 100];
const fmtN = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: n < 0.001 ? 8 : n < 1 ? 6 : 4 });
const SLIPPAGES = [50, 100, 300, 1000];

async function authHeader(): Promise<Record<string, string>> {
  const { data } = await getSupabaseClient().auth.getSession();
  const t = data.session?.access_token;
  if (!t) throw new Error("Please sign in.");
  return { Authorization: `Bearer ${t}` };
}

export default function EvmTradeSheet({ chainId, chainName, nativeSymbol, token, initialMode, onClose, noOneTap }: Props) {
  const [mode, setMode] = useState<Mode>(initialMode);
  const [buyAmt, setBuyAmt] = useState(BUY_PRESETS[chainId][1]);
  const [pct, setPct] = useState(50);
  const [slippage, setSlippage] = useState(300);
  const [oneTap, setOneTap] = useState(!noOneTap);
  const [showSet, setShowSet] = useState(false);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteErr, setQuoteErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<{ hash: string } | null>(null);
  const reqId = useRef(0);
  const [confirmState, setConfirmState] = useState<"pending" | "confirmed" | "failed" | null>(null);

  useEffect(() => {
    try {
      if (localStorage.getItem("bb_one_tap") === "0") setOneTap(false);
    } catch {}
  }, []);

  function toggleOneTap() {
    const next = !oneTap;
    setOneTap(next);
    try {
      localStorage.setItem("bb_one_tap", next ? "1" : "0");
    } catch {}
  }

  const buyValid = /^\d*\.?\d+$/.test(buyAmt) && Number(buyAmt) > 0;
  const valid = mode === "BUY" ? buyValid : pct >= 1 && pct <= 100;

  const fetchQuote = useCallback(async () => {
    if (!valid) {
      setQuote(null);
      return;
    }
    const id = ++reqId.current;
    try {
      const q = new URLSearchParams({
        chain: chainId,
        side: mode,
        token: token.address,
        slippage: String(slippage),
      });
      if (mode === "BUY") q.set("amount", buyAmt);
      else q.set("pct", String(pct));
      const r = await fetch(`/api/evm-swap/quote?${q.toString()}`, { headers: await authHeader(), cache: "no-store" });
      const j = await r.json();
      if (id !== reqId.current) return;
      if (!r.ok) throw new Error(j.error || "Could not get a quote.");
      setQuote(j);
      setQuoteErr("");
    } catch (e) {
      if (id !== reqId.current) return;
      setQuote(null);
      setQuoteErr(e instanceof Error ? e.message : "Could not get a quote.");
    }
  }, [valid, chainId, mode, token.address, slippage, buyAmt, pct]);

  useEffect(() => {
    setQuote(null);
    const t = setTimeout(() => void fetchQuote(), 400);
    const i = setInterval(() => {
      if (!busy) void fetchQuote();
    }, 15000);
    return () => {
      clearTimeout(t);
      clearInterval(i);
    };
  }, [fetchQuote, busy]);

  async function watch(hash: string) {
    setConfirmState("pending");
    for (let i = 0; i < 40; i++) {
      await new Promise((r) => setTimeout(r, 1500));
      try {
        const r = await fetch(`/api/evm-swap/status?chain=${chainId}&hash=${hash}`, { headers: await authHeader(), cache: "no-store" });
        const j = await r.json();
        if (j.status === "confirmed") { setConfirmState("confirmed"); void fetchQuote(); return; }
        if (j.status === "failed") { setConfirmState("failed"); setError("Swap reverted on-chain."); return; }
      } catch {}
    }
  }

  async function execute(over?: { amount?: string; pct?: number }) {
    if (busy) return;
    setBusy(true);
    setError("");
    setDone(null);
    try {
      const body: Record<string, unknown> = {
        chain: chainId,
        side: mode,
        token: token.address,
        slippageBps: slippage,
      };
      body.symbol = token.symbol;
      if (mode === "BUY") body.amount = over?.amount ?? buyAmt;
      else body.pct = over?.pct ?? pct;
      const r = await fetch("/api/evm-swap", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(await authHeader()) },
        body: JSON.stringify(body),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Swap failed.");
      setDone({ hash: j.hash });
      void watch(j.hash);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Swap failed.");
    } finally {
      setBusy(false);
      void fetchQuote();
    }
  }

  const [rows, setRows] = useState<any[] | null>(null);
  const [nativeUsd, setNativeUsd] = useState<number | null>(null);
  const pos = useMemo(() => (rows ? computePosition(rows, nativeUsd) : null), [rows, nativeUsd]);
  useEffect(() => {
    let alive = true;
    fetch(`/api/chain/native-price?chain=${chainId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (alive && Number(j?.priceUsd) > 0) setNativeUsd(Number(j.priceUsd));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [chainId]);
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const r = await fetch(`/api/trade-history?chain=${chainId}&token=${token.address}`, { headers: await authHeader(), cache: "no-store" });
        const j = r.ok ? await r.json() : null;
        if (alive && Array.isArray(j?.trades)) setRows(j.trades);
      } catch {}
    })();
    return () => {
      alive = false;
    };
  }, [chainId, token.address]);

  function pickBuy(a: string) {
    setBuyAmt(a);
    setDone(null);
    setError("");
    if (oneTap && !noOneTap) void execute({ amount: a });
  }

  function pickPct(p: number) {
    setPct(p);
    setDone(null);
    setError("");
    if (oneTap && !noOneTap) void execute({ pct: p });
  }

  const outSymbol = mode === "BUY" ? token.symbol : nativeSymbol;
  const balanceLine =
    quote === null
      ? "--"
      : mode === "BUY"
      ? `${quote.balances.native.toFixed(4)} ${nativeSymbol}`
      : `${quote.balances.token.toLocaleString("en-US", { maximumFractionDigits: 4 })} ${token.symbol}`;
  const lowBalance = mode === "BUY" && quote !== null && buyValid && quote.balances.native < Number(buyAmt);

  const chip = (active: boolean, color: string) =>
    `h-9 rounded-lg border text-sm font-semibold tabular-nums transition active:scale-95 disabled:opacity-40 ${
      active ? color : "border-bb-border bg-bb-raised text-zinc-300"
    }`;
  const accent = mode === "BUY" ? "border-bb-up bg-bb-up/15 text-bb-up" : "border-bb-down bg-bb-down/15 text-bb-down";

  const sellInfo = (() => {
    if (mode !== "SELL" || !quote) return null;
    const recv = Number(quote.outAmount);
    const sold = (quote.balances.token * pct) / 100;
    if (!(recv > 0) || !(sold > 0)) return null;
    return { recv, u: pos && nativeUsd ? sellPnlUsd(pos, sold, recv * nativeUsd) : null };
  })();

  return createPortal(
    <div className="fixed inset-x-0 bottom-0 z-[9999] flex justify-center">
      <div className="max-h-[62vh] w-full max-w-lg overflow-y-auto overflow-x-hidden rounded-t-3xl border border-b-0 border-bb-border bg-bb-surface px-4 pt-2 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shadow-[0_-10px_40px_rgba(0,0,0,0.55)]">
        <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-zinc-700" />
        <div className="flex items-center justify-between gap-2">
          <h2 className="min-w-0 truncate text-sm font-bold text-white">
            {token.symbol} <span className="font-normal text-zinc-500">on {chainName}</span>
          </h2>
          <div className="flex shrink-0 items-center">
            <button type="button" onClick={() => setShowSet((v) => !v)} className="flex h-9 w-9 items-center justify-center rounded-lg text-zinc-400" aria-label="Settings">
              <SlidersHorizontal className="h-4 w-4" />
            </button>
            <button onClick={onClose} disabled={busy} className="flex h-9 w-9 items-center justify-center rounded-lg text-zinc-400 disabled:opacity-40" aria-label="Close">
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="mt-1 flex items-center gap-1 rounded-xl border border-bb-border bg-bb-raised p-1">
          <button
            onClick={() => setMode("BUY")}
            className={`h-9 flex-1 rounded-lg text-sm font-semibold ${mode === "BUY" ? "bg-bb-up text-black" : "text-zinc-400"}`}
          >
            BUY
          </button>
          <button
            onClick={() => setMode("SELL")}
            className={`h-9 flex-1 rounded-lg text-sm font-semibold ${mode === "SELL" ? "bg-bb-down text-black" : "text-zinc-400"}`}
          >
            SELL
          </button>
        </div>

        <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-zinc-400">
          <span className="min-w-0 truncate">
            {mode === "BUY" ? "AMOUNT IN " + (nativeSymbol) : "SELL " + token.symbol}
            {oneTap && !noOneTap && <span className="ml-1.5 text-bb-accent">⚡ 1-tap</span>}
          </span>
          <span className="shrink-0">BAL {balanceLine}</span>
        </div>

        {mode === "BUY" ? (
          <>
            <div className="mt-1.5 grid grid-cols-4 gap-1.5">
              {BUY_PRESETS[chainId].map((a) => (
                <button key={a} disabled={busy} onClick={() => pickBuy(a)} className={chip(buyAmt === a, accent)}>
                  {a}
                </button>
              ))}
            </div>
            <input
              value={buyAmt}
              onChange={(e) => {
                setBuyAmt(e.target.value.trim());
                setDone(null);
              }}
              inputMode="decimal"
              placeholder="Custom amount"
              className="mt-1.5 h-10 w-full rounded-lg border border-bb-border bg-bb-raised px-3 text-base font-semibold tabular-nums text-white outline-none placeholder:text-zinc-500 focus:border-bb-accent"
            />
          </>
        ) : (
          <div className="mt-1.5 grid grid-cols-4 gap-1.5">
            {SELL_PCTS.map((p) => (
              <button key={p} disabled={busy} onClick={() => pickPct(p)} className={chip(pct === p, accent)}>
                {p}%
              </button>
            ))}
          </div>
        )}

        {showSet && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5 rounded-lg border border-bb-border bg-bb-raised p-2">
            <span className="text-[11px] text-zinc-500">Slippage</span>
            {SLIPPAGES.map((s) => (
              <button
                key={s}
                onClick={() => setSlippage(s)}
                className={`h-7 rounded-md border px-2 text-[11px] font-semibold tabular-nums ${
                  slippage === s ? "border-bb-accent bg-bb-accent/15 text-bb-accent" : "border-bb-border bg-bb-surface text-zinc-400"
                }`}
              >
                {s / 100}%
              </button>
            ))}
            <button
              onClick={toggleOneTap}
              className={`ml-auto flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] font-semibold ${
                oneTap ? "border-bb-accent bg-bb-accent/15 text-bb-accent" : "border-bb-border bg-bb-surface text-zinc-400"
              }`}
            >
              <Zap className="h-3 w-3" /> 1-tap {oneTap ? "ON" : "OFF"}
            </button>
          </div>
        )}

        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-zinc-400">
          <span>You get <span className="font-semibold text-white">{quote ? `≈ ${Number(quote.outAmount).toLocaleString("en-US", { maximumFractionDigits: 6 })} ${outSymbol}` : "--"}</span></span>
          <span>Impact {quote?.impactPct != null ? `${quote.impactPct.toFixed(2)}%` : "--"}</span>
          <span>Fee {quote ? `${(quote.feeBps / 100).toFixed(2)}%` : "--"}</span>
          <span>Gas {quote?.gasUsd != null ? `~$${quote.gasUsd.toFixed(3)}` : "--"}</span>
          <span>Slip {`${slippage / 100}%`}</span>
        </div>

        {pos && pos.usdOk && pos.avgUsd !== null && (
          <p className="mt-1.5 text-[11px] text-zinc-500">
            Your position: {fmtN(pos.qty)} {token.symbol} · bought {usdFmt(pos.costUsd)} · avg {pxFmt(pos.avgUsd)}{pos.approxUsd ? " (est.)" : ""}
          </p>
        )}
        {sellInfo && (
          <div className="mt-1.5 rounded-lg border border-bb-border bg-bb-raised px-2.5 py-1.5 text-xs">
            <p className="text-zinc-300">
              You receive ≈ <span className="font-semibold text-white">{fmtN(sellInfo.recv)} {nativeSymbol}</span>
              {nativeUsd ? <span className="text-zinc-400"> (~{usdFmt(sellInfo.recv * nativeUsd)})</span> : null}
            </p>
            {sellInfo.u ? (
              <p className={sellInfo.u.pnl >= 0 ? "text-bb-up" : "text-bb-down"}>
                {sellInfo.u.pnl >= 0 ? "Profit" : "Loss"} ≈ {sellInfo.u.pnl >= 0 ? "+" : "-"}{usdFmt(Math.abs(sellInfo.u.pnl))}
                {sellInfo.u.pct !== null ? ` (${sellInfo.u.pct >= 0 ? "+" : ""}${sellInfo.u.pct.toFixed(1)}%)` : ""}
                {sellInfo.u.partial && <span className="text-zinc-500"> · only the part bought in this app</span>}
              </p>
            ) : (
              <p className="text-zinc-500">No buy record in this app, so profit or loss cannot be shown.</p>
            )}
          </div>
        )}
        {quoteErr && !busy && <p className="mt-1.5 text-xs text-bb-down">{quoteErr}</p>}
        {lowBalance && <p className="mt-1.5 text-xs text-bb-down">Not enough {nativeSymbol} in your wallet.</p>}
        {error && (
          <p role="alert" className="mt-2 rounded-lg border border-bb-down/30 bg-bb-down/10 p-2 text-xs text-bb-down">
            {error}
          </p>
        )}
        {busy && <p className="mt-2 rounded-lg border border-bb-border bg-bb-raised p-2 text-xs text-zinc-300">Sending…</p>}
        {done && (
          <div className="mt-2 rounded-lg border border-bb-up/30 bg-bb-up/10 p-2 text-xs text-bb-up">
            {confirmState === "confirmed" ? "Confirmed ✓" : confirmState === "failed" ? "Failed." : "Sent. Confirming…"}{" "}
            <a
              href={`${getChain(chainId).explorerUrl}/tx/${done.hash}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 underline"
            >
              View on explorer <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        )}

        <button
          onClick={() => void execute()}
          disabled={!valid || busy || lowBalance}
          className={`mt-3 h-11 w-full rounded-xl text-base font-bold text-black transition active:scale-[0.98] disabled:opacity-40 ${
            mode === "BUY" ? "bg-bb-up" : "bg-bb-down"
          }`}
        >
          {busy ? "Processing..." : mode === "BUY" ? `Buy with ${buyAmt || "0"} ${nativeSymbol}` : `Sell ${pct}%`}
        </button>
      </div>
    </div>,
    document.body
  );
}
