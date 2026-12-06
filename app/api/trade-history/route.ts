import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getUserFromRequest } from "@/lib/supabaseServer";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const user = await getUserFromRequest(request);
  if (!user) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return NextResponse.json({ error: "Not configured." }, { status: 500 });

  const chain = request.nextUrl.searchParams.get("chain");
  let q = createClient(url, key)
    .from("trade_history")
    .select("chain,side,token_address,token_symbol,amount,amount_unit,tx_hash,created_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(40);
  if (chain === "solana" || chain === "base" || chain === "bsc") q = q.eq("chain", chain);
  const { data, error } = await q;
  if (error) return NextResponse.json({ error: "Could not load trades." }, { status: 500 });
  return NextResponse.json({ trades: data ?? [] });
}
