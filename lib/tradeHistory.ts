import { createClient } from "@supabase/supabase-js";

export type TradeRecord = {
  userId: string;
  chain: "solana" | "base" | "bsc" | "arc";
  side: "BUY" | "SELL";
  token: string;
  symbol?: unknown;
  amount: number | string;
  unit: string;
  hash?: string | null;
  tokenAmount?: number | null;
  nativeAmount?: number | null;
  usdValue?: number | null;
};

const fin = (v: unknown): number | null => {
  const n = Number(v);
  return v !== null && v !== undefined && Number.isFinite(n) ? n : null;
};

// Server only. Never throws: a failed record must not break a trade that already went through.
export async function recordTrade(t: TradeRecord): Promise<void> {
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) return;
    const symbol =
      typeof t.symbol === "string"
        ? t.symbol.replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, 20)
        : "";
    const base = {
      user_id: t.userId,
      chain: t.chain,
      side: t.side,
      token_address: String(t.token).slice(0, 64),
      token_symbol: symbol || null,
      amount: fin(t.amount),
      amount_unit: String(t.unit).slice(0, 10),
      tx_hash: t.hash ? String(t.hash).slice(0, 100) : null,
    };
    const db: any = createClient(url, key);
    // newest columns first; if a column does not exist yet, fall back to the basic record
    const attempts: Record<string, unknown>[] = [
      { token_amount: fin(t.tokenAmount), native_amount: fin(t.nativeAmount), usd_value: fin(t.usdValue) },
      { token_amount: fin(t.tokenAmount), native_amount: fin(t.nativeAmount) },
      {},
    ];
    let last = "";
    for (const extra of attempts) {
      const { error } = await db.from("trade_history").insert({ ...base, ...extra });
      if (!error) return;
      last = error.message;
    }
    console.error("trade_history insert:", last);
  } catch (e) {
    console.error("trade_history:", e instanceof Error ? e.message : String(e));
  }
}
