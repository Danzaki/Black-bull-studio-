"use client";

import { useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";
import { authedFetch } from "@/lib/authedFetch";

type Chain = "solana" | "base" | "bsc";

type Row = {
  id: string;
  buy: boolean;
  totalText: string;
  amount: number | null;
  priceUsd: number | null;
  ts: string | number;
  trader: string | null;
  hash: string | null;
  mine: boolean;
};

type Props = {
  chain: Chain;
  token: string;
  symbol: string;
  trades: any[];
  onSelectTrader?: (address: string) => void;
};

const EXPLORER: Record<Chain, string> = {
  solana: "https://solscan.io/tx/",
  base: "https://basescan.org/tx/",
  bsc: "https://bscscan.com/tx/",
};
const NATIVE: Record<Chain, string> = { solana: "SOL", base: "ETH", bsc: "BNB" };
const SUB = "₀₁₂₃₄₅₆₇₈₉";
const PAGE = 25;

function priceText(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n) || n <= 0) return "--";
  if (n >= 1) return "$" + n.toLocaleString("en-US", { maximumFractionDigits: 2 });
  if (n >= 0.0001) return "$" + Number(n.toPrecision(4)).toString();
  const zeros = Math.ceil(-Math.log10(n)) - 1;
  const digits = Math.round(n * Math.pow(10, zeros + 4)).toString().slice(0, 4);
  const sub = String(zeros).split("").map((d) => SUB[Number(d)]).join("");
  return "$0.0" + sub + digits;
}

function usdText(n: number | null): string {
  if (n == null || !Number.isFinite(n)) return "--";
  if (n >= 1e6) return "$" + (n / 1e6).toFixed(2) + "M";
  if (n >= 1e4) return "$" + (n / 1e3).toFixed(1) + "K";
  if (n >= 1) return "$" + n.toLocaleString("en-US", { maximumFractionDigits: 2 });
  return "$" + n.toFixed(3);
}

function amtText(n: number | null): string {
  if (n == null || !Number.isFinite(n)) return "--";
  if (n >= 1e9) return (n / 1e9).toFixed(2) + "B";
  if (n >= 1e6) return (n / 1e6).toFixed(2) + "M";
  if (n >= 1e3) return (n / 1e3).toFixed(2) + "K";
  return n.toLocaleString("en-US", { maximumFractionDigits: n < 1 ? 6 : 2 });
}

function ago(ts: string | number): string {
  const t = typeof ts === "number" ? ts : Date.parse(ts);
  if (!Number.isFinite(t)) return "";
  const s = Math.max(0, Math.round((Date.now() - t) / 1000));
  if (s < 60) return s + "s";
  const m = Math.round(s / 60);
  if (m < 60) return m + "m";
  const h = Math.round(m / 60);
  if (h < 48) return h + "h";
  return Math.round(h / 24) + "d";
}

const short = (a: string) => a.slice(0, 4) + "…" + a.slice(-4);

export default function TokenActivity({ chain, token, symbol, trades, onSelectTrader }: Props) {
  const [tab, setTab] = useState<"all" | "mine">("all");
  const [mine, setMine] = useState<any[] | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const [, tick] = useState(0);

  useEffect(() => {
    const i = setInterval(() => tick((x) => x + 1), 10000);
    return () => clearInterval(i);
  }, []);

  useEffect(() => {
    if (tab !== "mine" || !token) return;
    let alive = true;
    (async () => {
      try {
        const r = await authedFetch(`/api/trade-history?chain=${chain}&token=${token}`, { cache: "no-store" });
        const j = r.ok ? await r.json() : null;
        if (alive) setMine(Array.isArray(j?.trades) ? j.trades : []);
      } catch {
        if (alive) setMine([]);
      }
    })();
    return () => {
      alive = false;
    };
  }, [tab, chain, token]);

  useEffect(() => {
    setLimit(PAGE);
  }, [tab]);

  const allRows: Row[] = trades.map((t: any) => {
    const buy = t.kind === "buy";
    const vol = t.volumeUsd ?? null;
    return {
      id: String(t.id),
      buy,
      totalText: usdText(vol),
      amount: (buy ? t.toAmount : t.fromAmount) ?? null,
      priceUsd: t.priceUsd ?? null,
      ts: t.timestamp,
      trader: t.traderAddress ?? null,
      hash: t.txHash ?? null,
      mine: false,
    };
  });

  const mineRows: Row[] = (mine ?? []).map((m: any, i: number) => {
    const usdv = m.usd_value != null ? Number(m.usd_value) : null;
    const tokAmt = m.token_amount != null ? Number(m.token_amount) : null;
    const nat = m.native_amount != null ? Number(m.native_amount) : null;
    return {
      id: String(m.tx_hash ?? i),
      buy: m.side === "BUY",
      totalText: usdv != null ? usdText(usdv) : nat != null ? amtText(nat) + " " + NATIVE[chain] : "--",
      amount: tokAmt,
      priceUsd: usdv != null && tokAmt && tokAmt > 0 ? usdv / tokAmt : null,
      ts: m.created_at,
      trader: null,
      hash: m.tx_hash ?? null,
      mine: true,
    };
  });

  const list = tab === "all" ? allRows : mineRows;
  const loading = tab === "mine" && mine === null;
  const shown = list.slice(0, limit);

  return (
    <div className="overflow-hidden rounded-2xl border border-bb-border bg-bb-surface">
      <div className="flex items-center justify-between gap-2 border-b border-bb-border px-3 py-2.5">
        <div className="flex gap-1 rounded-lg bg-bb-raised p-1">
          {(["all", "mine"] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={"h-7 rounded-md px-3 text-[12px] font-semibold " + (tab === k ? "bg-bb-surface text-white" : "text-zinc-500")}
            >
              {k === "all" ? "All" : "Mine"}
            </button>
          ))}
        </div>
        <span className="text-[11px] text-zinc-500">{loading ? "Loading..." : list.length + " trades"}</span>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_88px] gap-2 px-3 py-2 text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
        <span>Type / Total / Age</span>
        <span className="text-right">Amount / Price</span>
        <span className="text-right">Trader</span>
      </div>

      <div className="divide-y divide-bb-border">
        {!loading && shown.length === 0 && (
          <p className="px-3 py-6 text-center text-sm text-zinc-500">
            {tab === "mine" ? "No trades in this app yet." : "No recent trades found."}
          </p>
        )}
        {shown.map((r) => (
          <div key={r.id + String(r.ts)} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_88px] items-center gap-2 px-3 py-2.5">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className={"rounded px-1.5 py-0.5 text-[10px] font-bold " + (r.buy ? "bg-bb-up/15 text-bb-up" : "bg-bb-down/15 text-bb-down")}>
                  {r.buy ? "Buy" : "Sell"}
                </span>
                <span className="truncate text-[13px] font-semibold tabular-nums text-white">{r.totalText}</span>
              </div>
              <p className="mt-0.5 text-[11px] text-zinc-500">{ago(r.ts)}</p>
            </div>
            <div className="min-w-0 text-right">
              <p className="truncate text-[13px] tabular-nums text-zinc-200">
                {amtText(r.amount)} <span className="text-zinc-500">{symbol}</span>
              </p>
              <p className={"truncate text-[11px] tabular-nums " + (r.buy ? "text-bb-up" : "text-bb-down")}>{priceText(r.priceUsd)}</p>
            </div>
            <div className="flex items-center justify-end gap-1.5">
              {r.mine ? (
                <span className="text-[11px] font-semibold text-bb-accent">You</span>
              ) : r.trader && onSelectTrader ? (
                <button
                  type="button"
                  onClick={() => onSelectTrader(r.trader as string)}
                  className="font-mono text-[11px] text-zinc-400 hover:underline"
                >
                  {short(r.trader)}
                </button>
              ) : (
                <span className="font-mono text-[11px] text-zinc-600">--</span>
              )}
              {r.hash && (
                <a href={EXPLORER[chain] + r.hash} target="_blank" rel="noopener noreferrer" aria-label="Open transaction" className="text-zinc-600">
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          </div>
        ))}
      </div>

      {shown.length < list.length && (
        <button
          type="button"
          onClick={() => setLimit((l) => l + PAGE)}
          className="w-full border-t border-bb-border py-2.5 text-[12px] font-semibold text-zinc-300 active:bg-bb-raised"
        >
          Load more ({list.length - shown.length} left)
        </button>
      )}
      {tab === "all" && <p className="border-t border-bb-border px-3 py-1.5 text-[10px] text-zinc-600">Recent trades from the market data source.</p>}
    </div>
  );
}
