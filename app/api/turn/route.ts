import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export const dynamic = 'force-dynamic';

// Hands short-lived TURN credentials to signed-in users. The secret stays on the server.
export async function GET(req: Request) {
  const token = req.headers.get('authorization')?.replace('Bearer ', '');
  if (!token) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
  const { data } = await supabase.auth.getUser(token);
  if (!data.user) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const id = process.env.TURN_KEY_ID;
  const secret = process.env.TURN_KEY_API_TOKEN;
  if (!id || !secret) return NextResponse.json({ error: 'TURN not configured' }, { status: 503 });

  const res = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${id}/credentials/generate-ice-servers`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ ttl: 3600 }),
    cache: 'no-store',
  });
  if (!res.ok) return NextResponse.json({ error: 'TURN unavailable' }, { status: 502 });
  return NextResponse.json(await res.json(), { headers: { 'Cache-Control': 'no-store' } });
}
