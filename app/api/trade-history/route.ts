import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getUserFromRequest } from "@/lib/supabaseServer";

export const dynamic = "force-dynamic";

const ADDR = /^(0x[0-9a-fA-F]{40}|[1-9A-HJ-NP-Za-km-z]{32,44})$/;
const COLS = [
  "chain,side,token_address,token_symbol,amount,amount_unit,token_amount,native_amount,usd_value,tx_hash,created_at",
  "chain,side,token_address,token_symbol,amount,amount_unit,token_amount,native_amount,tx_hash,created_at",
  "chain,side,token_address,token_symbol,amount,amount_unit,tx_hash,created_at",
];

export async function GET(request: NextRequest) {
  const user = await getUserFromRequest(request);
  if (!user) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return NextResponse.json({ error: "Not configured." }, { status: 500 });

  const chain = request.nextUrl.searchParams.get("chain");
  const token = request.nextUrl.searchParams.get("token");
  const db: any = createClient(url, key);
  const build = (cols: string) => {
    let q = db
      .from("trade_history")
      .select(cols)
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(token ? 200 : 40);
    if (chain === "solana" || chain === "base" || chain === "bsc" || chain === "arc") q = q.eq("chain", chain);
    if (token && ADDR.test(token)) q = q.ilike("token_address", token);
    return q;
  };
  for (const cols of COLS) {
    const { data, error } = await build(cols);
    if (!error) return NextResponse.json({ trades: data ?? [] });
  }
  return NextResponse.json({ error: "Could not load trades." }, { status: 500 });
}
