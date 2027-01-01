"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import StocksTab from "@/components/base/StocksTab";
import TrendingTokensWidget from "@/components/terminal/TrendingTokensWidget";
import { useChain } from "@/lib/chains/ChainContext";
import { getCachedStocks, setCachedStocks } from "@/lib/stocks/cache";
import { isStocksData } from "@/lib/stocks/format";
import type { StocksData } from "@/lib/baseStocks";
import type { TokenInfo } from "@/types/terminal";

type View = "tokens" | "stocks";
const KEY = "bb_terminal_view";

// StocksTab reads its colours from these variables; the terminal is always dark.
const DARK_TOKENS = {
  "--bx-bg": "5 5 5",
  "--bx-surface": "10 10 10",
  "--bx-border": "28 28 28",
  "--bx-text": "245 245 245",
  "--bx-muted": "140 140 140",
  "--bx-accent": "249 115 22",
} as React.CSSProperties;

function BaseStocks() {
  const router = useRouter();
  const [data, setData] = useState<StocksData | null>(() => getCachedStocks());
  const [err, setErr] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setBusy(true);
    setErr(false);
    try {
      const r = await fetch("/api/base-stocks", { cache: "no-store" });
      const j: unknown = await r.json().catch(() => null);
      if (!r.ok || !isStocksData(j)) throw new Error("bad response");
      setCachedStocks(j);
      setData(j);
    } catch {
      setErr(true);
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div style={DARK_TOKENS} className="text-bx-text">
      <StocksTab
        data={data}
        err={err}
        busy={busy}
        onRefresh={() => void load()}
        onCheck={(address) => router.push("/stocks/" + address)}
      />
    </div>
  );
}

export default function HomeMarket({ onSelectToken }: { onSelectToken: (token: TokenInfo) => void }) {
  const { chainId } = useChain();
  const [view, setView] = useState<View>("tokens");

  useEffect(() => {
    try {
      if (sessionStorage.getItem(KEY) === "stocks") setView("stocks");
    } catch {}
  }, []);

  function pick(next: View) {
    setView(next);
    try {
      sessionStorage.setItem(KEY, next);
    } catch {}
  }

  // Stocks exist only on Base.
  if (chainId !== "base") return <TrendingTokensWidget onSelectToken={onSelectToken} />;

  const tabs = (
    <div className="flex gap-5">
      {(["tokens", "stocks"] as const).map((v) => (
        <button
          key={v}
          type="button"
          aria-pressed={view === v}
          onClick={() => pick(v)}
          className={`border-b-2 py-2 text-[15px] font-bold ${view === v ? "border-bb-accent text-white" : "border-transparent text-zinc-500"}`}
        >
          {v === "tokens" ? "Tokens" : "Stocks"}
        </button>
      ))}
    </div>
  );

  if (view === "tokens") return <TrendingTokensWidget title={tabs} onSelectToken={onSelectToken} />;

  return (
    <div className="space-y-2">
      {tabs}
      <BaseStocks />
    </div>
  );
}
