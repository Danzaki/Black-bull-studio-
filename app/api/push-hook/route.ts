import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { sendPushNotification } from '@/lib/firebaseAdmin';
import { makeActionToken } from '@/lib/pushToken';

export const dynamic = 'force-dynamic';

const TEXT: Record<string, string> = {
  like: 'liked your post',
  repost: 'reposted your post',
  comment: 'replied to your post',
  mention: 'mentioned you',
  quote: 'quoted your post',
  follow: 'followed you',
  message: 'sent you a message',
};
const skip = (reason: string) => NextResponse.json({ sent: false, reason });

// Called by the database for each new notification. It only sends a row that really
// exists, is recent, and has not been sent before, so calling it by hand does nothing new.
export async function POST(request: NextRequest) {
  const { id } = await request.json().catch(() => ({}) as { id?: string });
  if (!id) return NextResponse.json({ error: 'Missing id' }, { status: 400 });

  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  const recent = new Date(Date.now() - 5 * 60_000).toISOString();
  const { data: n, error } = await db
    .from('notifications')
    .update({ pushed_at: new Date().toISOString() })
    .eq('id', id)
    .is('pushed_at', null)
    .gte('created_at', recent)
    .select('user_id, actor_id, type, post_id')
    .maybeSingle();
  if (error) console.error('Push hook:', error.message);
  if (!n || !TEXT[n.type] || n.user_id === n.actor_id) return skip(error?.message ?? (n ? n.type : 'not claimed'));

  const [{ data: actor }, { data: rows }] = await Promise.all([
    db.from('profiles').select('username, display_name, avatar_url').eq('id', n.actor_id).maybeSingle(),
    db.from('push_tokens').select('token').eq('user_id', n.user_id),
  ]);
  const tokens = (rows ?? []).map((r: { token: string }) => r.token);
  if (!tokens.length) return skip('no tokens');

  // What the buttons act on: a reply, a quote post, or the post itself.
  let postId: string | null = n.post_id;
  let commentId: string | null = null;
  let snippet = '';
  let actions = '';
  if (n.type === 'message') actions = 'reply';
  else if (n.post_id && n.type !== 'follow') {
    if (n.type === 'comment') {
      const { data } = await db.from('comments').select('id, text').eq('post_id', n.post_id).eq('user_id', n.actor_id)
        .order('created_at', { ascending: false }).limit(1).maybeSingle();
      commentId = data?.id ?? null;
      snippet = data?.text ?? '';
      if (commentId) actions = 'reply,like,repost';
    } else if (n.type === 'quote') {
      const { data } = await db.from('posts').select('id, content').eq('quoted_post_id', n.post_id).eq('user_id', n.actor_id)
        .order('created_at', { ascending: false }).limit(1).maybeSingle();
      if (data) {
        postId = data.id;
        snippet = data.content ?? '';
        actions = 'reply,like,repost';
      }
    } else {
      const { data } = await db.from('posts').select('content').eq('id', n.post_id).maybeSingle();
      snippet = data?.content ?? '';
      if (n.type === 'mention') actions = 'reply,like,repost';
    }
  }

  const name = actor?.display_name || actor?.username || 'Someone';
  const url =
    n.type === 'message' ? '/chat'
    : n.type === 'follow' && actor?.username ? `/users/${actor.username}`
    : postId ? `/post/${postId}`
    : '/notifications';
  const image = String(actor?.avatar_url ?? '').startsWith('https://') ? actor!.avatar_url : undefined;
  const extra: Record<string, string> = { actions };
  if (actions) {
    extra.token = makeActionToken({ u: n.user_id, a: n.actor_id, t: n.type, p: postId, c: commentId });
  }

  // Message text stays private: it is never put in the notification.
  const result = await sendPushNotification(tokens, `${name} ${TEXT[n.type]}`, String(snippet).slice(0, 120) || 'Tap to view', url, image, extra);

  // Forget phones that no longer exist.
  const dead = tokens.filter((_, i) => result?.responses[i]?.error?.code === 'messaging/registration-token-not-registered');
  if (dead.length) await db.from('push_tokens').delete().in('token', dead);

  return NextResponse.json({ sent: true, ok: result?.successCount, errors: Array.from(new Set(result?.responses.map((r) => r.error?.code).filter(Boolean))) });
}
