import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { readActionToken } from '@/lib/pushToken';
import { moderateContent } from '@/lib/moderateContent';
import { limitRequest } from '@/lib/rateLimit';

export const dynamic = 'force-dynamic';

const done = () => NextResponse.json({ ok: true });
const fail = (status: number) => NextResponse.json({ ok: false }, { status });

// Like, Repost and Reply pressed on a phone notification.
export async function POST(req: NextRequest) {
  const limited = limitRequest(req, 'push-action', 30);
  if (limited) return limited;
  const body = await req.json().catch(() => null);
  const claim = typeof body?.token === 'string' ? readActionToken(body.token) : null;
  if (!claim) return fail(401);
  const { u, a, t, p, c } = claim;

  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false },
  });
  const { data: blocked, error: blockedError } = await db.rpc('is_blocked_between', { a, b: u });
  if (blockedError || blocked) return fail(403);

  async function notify(to: string | undefined, type: string, postId: string | null) {
    if (!to || to === u) return;
    const { error } = await db.from('notifications').insert({ user_id: to, actor_id: u, type, post_id: postId, read: false });
    if (error) console.error('push-action notify:', error.message);
  }
  const postOwner = async () =>
    (await db.from('posts').select('user_id').eq('id', p).maybeSingle()).data?.user_id as string | undefined;

  // Inserts once, so pressing a button twice changes nothing.
  async function once(table: string, row: Record<string, string>) {
    const query = db.from(table).select('user_id').match(row);
    const { data, error } = await (table === 'reposts' ? query.is('quote_content', null) : query).limit(1);
    if (error) throw error;
    if (data?.length) return false;
    const res = await db.from(table).insert(row);
    if (res.error && res.error.code !== '23505') throw res.error;
    return !res.error;
  }

  try {
    if (body.action === 'like' && p) {
      if (c) await once('comment_likes', { comment_id: c, user_id: u });
      else if (await once('likes', { post_id: p, user_id: u })) await notify(await postOwner(), 'like', p);
      return done();
    }
    if (body.action === 'repost' && p) {
      // A database trigger tells the post owner about a repost.
      if (c) await once('comment_reposts', { comment_id: c, user_id: u });
      else await once('reposts', { post_id: p, user_id: u });
      return done();
    }
    if (body.action === 'reply') {
      const text = String(body.text ?? '').trim().slice(0, 1000);
      if (!text) return fail(400);
      if ((await moderateContent(text)).flagged) return fail(422);
      if (t === 'message') {
        const { error } = await db.from('direct_messages').insert({ sender_id: u, receiver_id: a, content: text });
        if (error) throw error;
        await notify(a, 'message', null);
      } else {
        if (!p) return fail(400);
        const { error } = await db
          .from('comments')
          .insert({ id: crypto.randomUUID(), user_id: u, post_id: p, parent_comment_id: c, text });
        if (error) throw error;
        await notify(c ? a : await postOwner(), 'comment', p);
      }
      return done();
    }
    return fail(400);
  } catch (error: any) {
    console.error('push-action:', error?.message);
    return fail(500);
  }
}
