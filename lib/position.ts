export type TradeRow = {
  side: "BUY" | "SELL";
  token_amount: number | null;
  native_amount: number | null;
  usd_value?: number | null;
  created_at: string;
};

export type Position = {
  qty: number;
  cost: number;
  avg: number | null;
  realized: number;
  usable: number;
  skipped: number;
  costUsd: number;
  avgUsd: number | null;
  realizedUsd: number;
  usdOk: boolean;
  approxUsd: boolean;
};

export function usdFmt(n: number): string {
  const a = Math.abs(n);
  if (a >= 0.01 || a === 0) {
    return n.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  return (n < 0 ? "-" : "") + "$" + a.toFixed(4);
}

export function pxFmt(n: number): string {
  if (!(n > 0)) return "$0";
  if (n >= 1) return "$" + n.toLocaleString("en-US", { maximumFractionDigits: 2 });
  const d = Math.min(12, 2 - Math.floor(Math.log10(n)));
  return "$" + n.toFixed(d);
}

// Average-cost method over the trades made in this app. Rows without exact amounts are skipped.
// USD cost uses the value saved at trade time; older rows fall back to today's price of the native coin (marked approximate).
export function computePosition(rows: TradeRow[], nativeUsd?: number | null): Position {
  const sorted = [...rows].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
  let qty = 0;
  let cost = 0;
  let realized = 0;
  let costUsd = 0;
  let realizedUsd = 0;
  let usable = 0;
  let skipped = 0;
  let usdOk = true;
  let approxUsd = false;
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
    const uv = Number(r.usd_value);
    let u: number | null = Number.isFinite(uv) && uv > 0 ? uv : null;
    if (u === null && nativeUsd && nativeUsd > 0) {
      u = n * nativeUsd;
      approxUsd = true;
    }
    if (u === null) usdOk = false;
    if (r.side === "BUY") {
      qty += t;
      cost += n;
      costUsd += u ?? 0;
    } else if (qty > 0) {
      const sold = Math.min(t, qty);
      const avg = cost / qty;
      const avgU = costUsd / qty;
      realized += n * (sold / t) - avg * sold;
      realizedUsd += (u ?? 0) * (sold / t) - avgU * sold;
      cost -= avg * sold;
      costUsd -= avgU * sold;
      qty -= sold;
    }
  }
  return {
    qty, cost, avg: qty > 0 ? cost / qty : null, realized, usable, skipped,
    costUsd, avgUsd: qty > 0 ? costUsd / qty : null, realizedUsd, usdOk, approxUsd,
  };
}

export function sellPnlUsd(pos: Position, tokensSold: number, receiveUsd: number) {
  if (!pos.usdOk || pos.avgUsd === null || pos.qty <= 0 || !(tokensSold > 0) || !(receiveUsd >= 0)) return null;
  const tracked = Math.min(tokensSold, pos.qty);
  const costPart = pos.avgUsd * tracked;
  const pnl = receiveUsd * (tracked / tokensSold) - costPart;
  return { pnl, pct: costPart > 0 ? (pnl / costPart) * 100 : null, partial: tokensSold > pos.qty * 1.0001 };
}

export function unrealized(pos: Position, priceUsd: number | null) {
  if (!pos.usdOk || pos.qty <= 0 || pos.avgUsd === null || !priceUsd || !(priceUsd > 0)) return null;
  const value = pos.qty * priceUsd;
  const pnl = value - pos.costUsd;
  return { value, pnl, pct: pos.costUsd > 0 ? (pnl / pos.costUsd) * 100 : null };
}
