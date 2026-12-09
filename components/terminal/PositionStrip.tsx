"use client";

import { useEffect, useMemo, useState } from "react";
import { authedFetch } from "@/lib/authedFetch";
import { computePosition, pxFmt, unrealized, usdFmt } from "@/lib/position";

type Props = {
  chain: "solana" | "base" | "bsc";
  token: string;
  symbol: string;
  priceUsd: number | null;
  nativeUsd: number | null;
};

function Cell({ label, value, cls }: { label: string; value: string; cls?: string }) {
  return (
    <div className="min-w-0">
      <p className="truncate text-[10px] text-zinc-500">{label}</p>
      <p className={"truncate text-[12px] font-semibold tabular-nums " + (cls ?? "text-white")}>{value}</p>
    </div>
  );
}

export default function PositionStrip({ chain, token, symbol, priceUsd, nativeUsd }: Props) {
  const [rows, setRows] = useState<any[] | null>(null);

  useEffect(() => {
    if (!token) return;
    let alive = true;
    const load = async () => {
      try {
        const r = await authedFetch(`/api/trade-history?chain=${chain}&token=${token}`, { cache: "no-store" });
        const j = r.ok ? await r.json() : null;
        if (alive && Array.isArray(j?.trades)) setRows(j.trades);
      } catch {}
    };
    void load();
    const i = setInterval(load, 20000);
    return () => {
      alive = false;
      clearInterval(i);
    };
  }, [chain, token]);

  const pos = useMemo(() => (rows ? computePosition(rows, nativeUsd) : null), [rows, nativeUsd]);
  if (!pos || pos.qty <= 0 || !pos.usdOk || pos.avgUsd === null) return null;
  const u = unrealized(pos, priceUsd);
  const up = !!u && u.pnl >= 0;

  return (
    <div className="mx-auto mb-2 max-w-[1500px] rounded-xl border border-bb-border bg-bb-raised px-2.5 py-1.5">
      <div className="grid grid-cols-4 gap-1.5">
        <Cell label="Bought" value={usdFmt(pos.costUsd)} />
        <Cell label="Avg price" value={pxFmt(pos.avgUsd)} />
        <Cell label="Value now" value={u ? usdFmt(u.value) : "--"} />
        <Cell
          label="Profit / loss"
          value={u ? (up ? "+" : "-") + usdFmt(Math.abs(u.pnl)) + (u.pct !== null ? ` (${up ? "+" : ""}${u.pct.toFixed(1)}%)` : "") : "--"}
          cls={u ? (up ? "text-bb-up" : "text-bb-down") : "text-zinc-400"}
        />
      </div>
      <p className="mt-0.5 text-[10px] text-zinc-600">
        {symbol} bought in this app{pos.approxUsd ? " · older trades use today's price (est.)" : ""}
      </p>
    </div>
  );
}
