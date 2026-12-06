import { createClient } from "@supabase/supabase-js";

export type TradeRecord = {
  userId: string;
  chain: "solana" | "base" | "bsc";
  side: "BUY" | "SELL";
  token: string;
  symbol?: unknown;
  amount: number | string;
  unit: string;
  hash?: string | null;
};

// Server only. Never throws: a failed record must not break a trade that already went through.
export async function recordTrade(t: TradeRecord): Promise<void> {
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) return;
    const amount = Number(t.amount);
    const symbol =
      typeof t.symbol === "string"
        ? t.symbol.replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, 20)
        : "";
    const { error } = await createClient(url, key).from("trade_history").insert({
      user_id: t.userId,
      chain: t.chain,
      side: t.side,
      token_address: String(t.token).slice(0, 64),
      token_symbol: symbol || null,
      amount: Number.isFinite(amount) ? amount : null,
      amount_unit: String(t.unit).slice(0, 10),
      tx_hash: t.hash ? String(t.hash).slice(0, 100) : null,
    });
    if (error) console.error("trade_history insert:", error.message);
  } catch (e) {
    console.error("trade_history:", e instanceof Error ? e.message : String(e));
  }
}
