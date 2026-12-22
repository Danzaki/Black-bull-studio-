import { createServerClient } from '@supabase/ssr';
import { NextRequest, NextResponse } from 'next/server';
import { moderateContent } from '@/lib/moderateContent';
import { limitRequest } from '@/lib/rateLimit';

export async function POST(request: NextRequest) {
  const limited = limitRequest(request, 'moderate', 20);
  if (limited) return limited;

  const newCookies: { name: string; value: string; options: any }[] = [];
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list) => { newCookies.push(...list); },
      },
    }
  );
  const { data: { user } } = await supabase.auth.getUser();

  const reply = (body: object, status = 200) => {
    const res = NextResponse.json(body, { status });
    newCookies.forEach((c) => res.cookies.set(c.name, c.value, c.options));
    return res;
  };

  if (!user) return reply({ error: 'Unauthorized' }, 401);

  const body = await request.json().catch(() => null);
  const text = body?.text;
  if (typeof text !== 'string' || text.length > 10000) {
    return reply({ error: 'Invalid text' }, 400);
  }

  return reply(await moderateContent(text));
}
