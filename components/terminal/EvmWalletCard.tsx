"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, ArrowDownLeft, ArrowUpRight, Check, Copy, RefreshCw, Search, Zap } from "lucide-react";
import { useChain } from "@/lib/chains/ChainContext";
import { getSupabaseClient } from "@/lib/supabaseClient";
import EvmWalletModal from "./EvmWalletModal";

const usd = (n: number) =>
  n.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });

const NATIVE: Record<string, string> = { bsc: "BNB", base: "ETH", arc: "USDC" };

const EXPLORER: Record<string, string> = { base: "https://basescan.org/tx/", bsc: "https://bscscan.com/tx/", arc: "https://explorer.arc.io/tx/" };

function ago(iso: string) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "";
  const m = Math.max(0, Math.round((Date.now() - t) / 60000));
  if (m < 1) return "just now";
  if (m < 60) return m + "m ago";
  if (m < 1440) return Math.round(m / 60) + "h ago";
  return Math.round(m / 1440) + "d ago";
}
const fmt = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: n < 1 ? 6 : 4 });

const action =
  "flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-bb-border bg-bb-raised text-[12px] font-semibold text-zinc-200 active:scale-[0.97]";

async function authHeader(): Promise<Record<string, string>> {
  const { data } = await getSupabaseClient().auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error("Please sign in.");
  return { Authorization: `Bearer ${token}` };
}

export default function EvmWalletCard() {
  const { chain } = useChain();
  const [address, setAddress] = useState<string | null>(null);
  const [walletError, setWalletError] = useState("");
  const [holdings, setHoldings] = useState<any | null>(null);
  const [holdingsLoading, setHoldingsLoading] = useState(true);
  const [tab, setTab] = useState<"tokens" | "history">("tokens");
  const [hist, setHist] = useState<any[] | null>(null);
  const [histErr, setHistErr] = useState("");
  const [showSmall, setShowSmall] = useState(true);
  const [showUnv, setShowUnv] = useState(false);
  const [trades, setTrades] = useState<any[]>([]);
  const [copied, setCopied] = useState(false);
  const [modal, setModal] = useState<"deposit" | "withdraw" | null>(null);
  const [query, setQuery] = useState("");
  const [stocks, setStocks] = useState<any[]>([]);

  const loadWallet = useCallback(async () => {
    setWalletError("");
    try {
      const r = await fetch("/api/evm-wallet", { headers: await authHeader(), cache: "no-store" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Wallet unavailable.");
      setAddress(j.address);
    } catch (e) {
      setWalletError(e instanceof Error ? e.message : "Wallet unavailable.");
    }
  }, []);

  useEffect(() => {
    void loadWallet();
  }, [loadWallet]);

  useEffect(() => {
    if (!address) return;
    let alive = true;
    async function load() {
      try {
        const r = await fetch(`/api/chain/wallet-holdings?chain=${chain.id}&wallet=${address}`, {
          cache: "no-store",
        });
        const j = await r.json();
        if (alive && r.ok) setHoldings(j);
      } catch {
      } finally {
        if (alive) setHoldingsLoading(false);
      }
    }
    setHoldings(null);
    setHoldingsLoading(true);
    void load();
    const id = setInterval(load, 30_000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [address, chain.id]);

  useEffect(() => {
    if (!address || chain.id !== "base") {
      setStocks([]);
      return;
    }
    let alive = true;
    authHeader().then((h) => fetch(`/api/base-stock-holdings?address=${address}`, { headers: h, cache: "no-store" }))
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (alive && j?.holdings) setStocks(j.holdings); })
      .catch(() => {});
    return () => { alive = false; };
  }, [address, chain.id]);

  const shown = useMemo(() => {
    const list: any[] = holdings?.holdings ?? [];
    const q = query.trim().toLowerCase();
    return q ? list.filter((h) => String(h.symbol).toLowerCase().includes(q)) : list;
  }, [holdings, query]);

  useEffect(() => {
    if (tab !== "history" || !address) return;
    let alive = true;
    setHist(null);
    setHistErr("");
    fetch(`/api/chain/wallet-history?chain=${chain.id}&wallet=${address}`, { cache: "no-store" })
      .then((r) => r.json().then((j) => ({ ok: r.ok, j })))
      .then(({ ok, j }) => {
        if (!alive) return;
        if (!ok) setHistErr(String(j?.error ?? "Could not load history"));
        else setHist(Array.isArray(j?.items) ? j.items : []);
      })
      .catch(() => {
        if (alive) setHistErr("Could not load history");
      });
    return () => {
      alive = false;
    };
  }, [tab, address, chain.id]);

  useEffect(() => {
    if (tab !== "history") return;
    let alive = true;
    authHeader()
      .then((h) => fetch(`/api/trade-history?chain=${chain.id}`, { headers: h, cache: "no-store" }))
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (alive && Array.isArray(j?.trades)) setTrades(j.trades);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [tab, chain.id]);

  const tradeHashes = new Set(trades.map((x: any) => String(x.tx_hash ?? "")));

  function copy() {
    if (!address) return;
    void navigator.clipboard.writeText(address);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  if (walletError) {
    return (
      <div className="rounded-2xl border border-bb-border bg-bb-surface p-6 text-center">
        <p className="text-sm text-bb-down">{walletError}</p>
        <button type="button" onClick={() => void loadWallet()} className="mt-3 text-xs text-zinc-400 underline">
          Retry
        </button>
      </div>
    );
  }

  if (!address) {
    return (
      <div className="flex items-center justify-center gap-2 rounded-2xl border border-bb-border bg-bb-surface p-6 text-sm text-zinc-500">
        <RefreshCw className="h-4 w-4 animate-spin" /> Loading wallet...
      </div>
    );
  }

  const symbol = NATIVE[chain.id] ?? "";
  const nativeBal: number | null = holdings?.native?.balance ?? null;

  return (
    <>
      <section className="rounded-xl border border-bb-border bg-bb-surface px-3 py-2.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[10px] font-medium uppercase tracking-wide text-zinc-500">Total balance</p>
            <p className="text-2xl font-bold tabular-nums leading-tight text-white">
              {holdingsLoading ? "..." : usd(holdings?.totalValueUsd ?? 0)}
            </p>
            <p className="text-[11px] tabular-nums text-zinc-400">
              {nativeBal !== null ? `${nativeBal.toFixed(4)} ${symbol}` : "..."}
            </p>
          </div>
          <button
            type="button"
            onClick={copy}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-bb-border bg-bb-raised px-2 py-1 font-mono text-[10px] text-zinc-300"
            aria-label="Copy wallet address"
          >
            {address.slice(0, 4)}...{address.slice(-4)}
            {copied ? <Check className="h-3 w-3 text-bb-accent" /> : <Copy className="h-3 w-3" />}
          </button>
        </div>

        <div className="mt-2.5 flex gap-1.5">
          <button type="button" onClick={() => setModal("deposit")} className={action}>
            <ArrowDownLeft className="h-4 w-4 text-bb-accent" /> Receive
          </button>
          <button type="button" onClick={() => setModal("withdraw")} className={action}>
            <ArrowUpRight className="h-4 w-4 text-bb-accent" /> Send
          </button>
          <Link href="/terminal/search" className={action}>
            <Zap className="h-4 w-4 text-bb-accent" /> Trade
          </Link>
        </div>
      </section>

      {stocks.length > 0 && (
        <section className="mt-2 rounded-xl border border-bb-border bg-bb-surface px-3 py-2">
          <div className="flex items-center justify-between">
            <p className="text-[10px] font-medium uppercase tracking-wide text-zinc-500">My stocks</p>
            <p className="text-[12px] font-semibold tabular-nums text-white">
              {usd(stocks.reduce((n, x) => n + (x.valueUsd ?? 0), 0))}
            </p>
          </div>
          {(() => { return null; })()}
          <div className="mt-1 divide-y divide-bb-border">
            {stocks.map((h) => (
              <Link
                key={h.address}
                href={`/terminal/evm-token/base/${h.address}?symbol=${encodeURIComponent(h.symbol)}`}
                className="flex items-center justify-between py-2 active:bg-bb-raised"
              >
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-semibold text-white">{String(h.symbol).replace(/c$/, "")}</p>
                  <p className="truncate text-[11px] text-zinc-500">
                    {Number(h.balance).toLocaleString("en-US", { maximumFractionDigits: 4 })} · {h.name}
                  </p>
                  {h.shares != null && (
                    <p className="truncate text-[11px] text-zinc-500">
                      ≈ {Number(h.shares).toLocaleString("en-US", { maximumFractionDigits: 4 })} shares
                      {(() => { const t = stocks.reduce((n, x) => n + (x.valueUsd ?? 0), 0); return t > 0 && h.valueUsd ? ' · ' + ((h.valueUsd / t) * 100).toFixed(1) + '%' : ''; })()}
                    </p>
                  )}
                </div>
                <span className="shrink-0 text-[13px] font-semibold tabular-nums text-white">
                  {h.valueUsd !== null && h.valueUsd !== undefined ? usd(h.valueUsd) : "--"}
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      <div className="mt-2 flex gap-1 rounded-lg bg-bb-raised p-1">
        {(["tokens", "history"] as const).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={"h-8 flex-1 rounded-md text-[12px] font-semibold " + (tab === k ? "bg-bb-surface text-white" : "text-zinc-500")}
          >
            {k === "tokens" ? "Tokens" : "History"}
          </button>
        ))}
      </div>

      <section className={"mt-2 " + (tab === "tokens" ? "" : "hidden")}>
        <div className="flex items-center gap-2 rounded-lg bg-bb-raised px-2.5">
          <Search className="h-3.5 w-3.5 text-zinc-500" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search your tokens"
            className="h-9 min-w-0 flex-1 bg-transparent text-base text-white placeholder:text-zinc-600 outline-none"
          />
        </div>

        <div className="mt-1 divide-y divide-bb-border">
          {holdingsLoading ? (
            <div className="bb-skeleton h-12 w-full" />
          ) : shown.length === 0 ? (
            <p className="py-6 text-center text-sm text-zinc-500">{query ? "No match." : "No tokens yet."}</p>
          ) : (
            shown.map((h) => (
              <Link
                key={h.address}
                href={`/terminal/evm-token/${chain.id}/${h.address}`}
                className="flex items-center justify-between px-1 py-2 active:bg-bb-raised"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  {h.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={h.imageUrl} alt={h.symbol} loading="lazy" decoding="async" className="h-8 w-8 shrink-0 rounded-lg object-cover" />
                  ) : (
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-bb-raised text-xs font-bold text-zinc-400">
                      {String(h.symbol)[0]?.toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-semibold text-white">{h.symbol}</p>
                    <p className="text-[11px] tabular-nums text-zinc-500">
                      {Number(h.balance).toLocaleString("en-US", { maximumFractionDigits: 4 })}
                    </p>
                  </div>
                </div>
                <span className="shrink-0 text-[13px] font-semibold tabular-nums text-white">
                  {h.valueUsd !== null && h.valueUsd !== undefined ? usd(h.valueUsd) : "--"}
                </span>
              </Link>
            ))
          )}
        </div>
      </section>

      <div className={tab === "tokens" ? "" : "hidden"}>
        {(holdings?.dust?.length ?? 0) > 0 && (
          <section className="mt-3">
            <button
              type="button"
              onClick={() => setShowSmall((v) => !v)}
              className="flex w-full items-center justify-between px-1 text-[10px] font-medium uppercase tracking-wide text-zinc-500"
            >
              <span>Small balances ({holdings.dust.length})</span>
              <span>{showSmall ? "Hide" : "Show"}</span>
            </button>
            {showSmall && (
              <div className="mt-1 divide-y divide-bb-border">
                {holdings.dust.map((h: any) => (
                  <Link
                    key={h.address}
                    href={`/terminal/evm-token/${chain.id}/${h.address}`}
                    className="flex items-center justify-between px-1 py-2 active:bg-bb-raised"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-semibold text-white">{h.symbol}</p>
                      <p className="text-[11px] tabular-nums text-zinc-500">{fmt(Number(h.balance))}</p>
                    </div>
                    <span className="shrink-0 text-[12px] tabular-nums text-zinc-400">&lt; $0.01</span>
                  </Link>
                ))}
              </div>
            )}
          </section>
        )}

        {(holdings?.unverified?.length ?? 0) > 0 && (
          <section className="mt-3 rounded-xl border border-amber-500/30 bg-amber-500/5 px-3 py-2">
            <button type="button" onClick={() => setShowUnv((v) => !v)} className="flex w-full items-center justify-between">
              <span className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-400">
                <AlertTriangle className="h-3.5 w-3.5" /> Unverified tokens ({holdings.unverified.length})
              </span>
              <span className="text-[11px] text-zinc-400">{showUnv ? "Hide" : "Show"}</span>
            </button>
            {showUnv && (
              <>
                <p className="mt-1 text-[11px] text-zinc-400">
                  No trusted price. These are often sent to wallets by scammers. Do not trade them, and never connect your wallet or approve anything on a site they point you to.
                </p>
                <div className="mt-1 divide-y divide-bb-border">
                  {holdings.unverified.map((h: any) => (
                    <div key={h.address} className="flex items-center justify-between gap-2 py-2">
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-semibold text-zinc-300">{h.symbol}</p>
                        <p className="text-[11px] tabular-nums text-zinc-500">{fmt(Number(h.balance))}</p>
                      </div>
                      <span className="shrink-0 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-400">
                        Unverified
                      </span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </section>
        )}
      </div>

      {tab === "history" && trades.length > 0 && (
        <section className="mt-2">
          <p className="px-1 text-[10px] font-medium uppercase tracking-wide text-zinc-500">Trades in this app</p>
          <div className="mt-1 divide-y divide-bb-border">
            {trades.map((t: any) => (
              <a
                key={String(t.tx_hash ?? t.created_at)}
                href={(EXPLORER[chain.id] ?? "") + String(t.tx_hash ?? "")}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between gap-2 px-1 py-2 active:bg-bb-raised"
              >
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-semibold text-white">
                    <span className={t.side === "BUY" ? "text-bb-up" : "text-bb-down"}>{t.side === "BUY" ? "Bought" : "Sold"}</span>{" "}
                    {t.token_symbol || String(t.token_address).slice(0, 6)}
                  </p>
                  <p className="truncate text-[11px] tabular-nums text-zinc-500">
                    {t.amount != null
                      ? (t.side === "BUY" ? "Spent " : "Sold ") + fmt(Number(t.amount)) + " " + (t.amount_unit === "TOKEN" ? t.token_symbol || "" : t.amount_unit)
                      : ""}
                  </p>
                </div>
                <span className="shrink-0 text-[11px] text-zinc-500">{ago(t.created_at)}</span>
              </a>
            ))}
          </div>
          <p className="mt-3 px-1 text-[10px] font-medium uppercase tracking-wide text-zinc-500">Wallet activity</p>
        </section>
      )}

      {tab === "history" && (
        <section className="mt-2">
          {histErr ? (
            <p className="py-6 text-center text-sm text-bb-down">{histErr}</p>
          ) : hist === null ? (
            <div className="bb-skeleton h-12 w-full" />
          ) : hist.length === 0 ? (
            <p className="py-6 text-center text-sm text-zinc-500">No trades yet.</p>
          ) : (
            <div className="divide-y divide-bb-border">
              {hist.filter((t: any) => !tradeHashes.has(String(t.hash))).map((t: any) => {
                const label = t.kind === "BUY" ? "Bought" : t.kind === "SELL" ? "Sold" : t.kind === "SWAP" ? "Swapped" : t.kind === "SEND" ? "Sent" : "Received";
                const color = t.kind === "BUY" || t.kind === "RECEIVE" ? "text-bb-up" : t.kind === "SELL" ? "text-bb-down" : "text-zinc-300";
                return (
                  <a
                    key={t.hash + t.kind}
                    href={(EXPLORER[chain.id] ?? "") + t.hash}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between gap-2 px-1 py-2 active:bg-bb-raised"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-semibold text-white">
                        <span className={color}>{label}</span> {t.symbol}
                      </p>
                      <p className="truncate text-[11px] tabular-nums text-zinc-500">
                        {fmt(Number(t.amount))}
                        {t.otherAmount != null ? " for " + fmt(Number(t.otherAmount)) + " " + t.otherSymbol : ""}
                      </p>
                      {t.note && <p className="text-[10px] text-zinc-600">{t.note}</p>}
                    </div>
                    <span className="shrink-0 text-[11px] text-zinc-500">{ago(t.ts)}</span>
                  </a>
                );
              })}
            </div>
          )}
        </section>
      )}

      {modal && (
        <EvmWalletModal
          tab={modal}
          onClose={() => setModal(null)}
          chainId={chain.id as "bsc" | "base" | "arc"}
          chainName={chain.name}
          symbol={symbol}
          address={address}
          nativeBalance={nativeBal}
          holdings={holdings?.holdings ?? []}
        />
      )}
    </>
  );
}
