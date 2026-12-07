export type TradeRow = {
  side: "BUY" | "SELL";
  token_amount: number | null;
  native_amount: number | null;
  created_at: string;
};

export type Position = {
  qty: number;
  cost: number;
  avg: number | null;
  realized: number;
  usable: number;
  skipped: number;
};

// Average-cost method over the trades made in this app. Rows without exact amounts are skipped.
export function computePosition(rows: TradeRow[]): Position {
  const sorted = [...rows].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
  let qty = 0;
  let cost = 0;
  let realized = 0;
  let usable = 0;
  let skipped = 0;
  for (const r of sorted) {
    if (r.token_amount == null || r.native_amount == null) {
      skipped++;
      continue;
    }
    const t = Number(r.token_amount);
    const n = Number(r.native_amount);
    if (!(t > 0) || !(n >= 0)) {
      skipped++;
      continue;
    }
    usable++;
    if (r.side === "BUY") {
      qty += t;
      cost += n;
    } else if (qty > 0) {
      const sold = Math.min(t, qty);
      const avg = cost / qty;
      realized += n * (sold / t) - avg * sold;
      cost -= avg * sold;
      qty -= sold;
    }
  }
  return { qty, cost, avg: qty > 0 ? cost / qty : null, realized, usable, skipped };
}

export function sellPnl(pos: Position, tokensSold: number, receiveNative: number) {
  if (pos.avg === null || pos.qty <= 0 || !(tokensSold > 0)) return null;
  const tracked = Math.min(tokensSold, pos.qty);
  const costPart = pos.avg * tracked;
  const pnl = receiveNative * (tracked / tokensSold) - costPart;
  return {
    pnl,
    pct: costPart > 0 ? (pnl / costPart) * 100 : null,
    partial: tokensSold > pos.qty * 1.0001,
  };
}
