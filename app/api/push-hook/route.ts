import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { sendPushNotification } from '@/lib/firebaseAdmin';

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
  if (!n || !TEXT[n.type] || n.user_id === n.actor_id) return NextResponse.json({ sent: false, reason: error?.message ?? (n ? n.type : 'not claimed') });

  const [{ data: actor }, { data: rows }, { data: post }] = await Promise.all([
    db.from('profiles').select('username, display_name, avatar_url').eq('id', n.actor_id).maybeSingle(),
    db.from('push_tokens').select('token').eq('user_id', n.user_id),
    n.post_id ? db.from('posts').select('content').eq('id', n.post_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const tokens = (rows ?? []).map((r: { token: string }) => r.token);
  if (!tokens.length) return NextResponse.json({ sent: false, reason: 'no tokens' });

  const name = actor?.display_name || actor?.username || 'Someone';
  const url =
    n.type === 'message' ? '/chat'
    : n.type === 'follow' && actor?.username ? `/users/${actor.username}`
    : n.post_id ? `/post/${n.post_id}`
    : '/notifications';
  // Message text stays private: it is never put in the notification.
  const snippet = n.type === 'message' ? '' : String(post?.content ?? '').slice(0, 120);
  const image = String(actor?.avatar_url ?? '').startsWith('https://') ? actor!.avatar_url : undefined;

  const result = await sendPushNotification(tokens, `${name} ${TEXT[n.type]}`, snippet || 'Tap to view', url, image);

  // Forget phones that no longer exist.
  const dead = tokens.filter((_, i) => result?.responses[i]?.error?.code === 'messaging/registration-token-not-registered');
  if (dead.length) await db.from('push_tokens').delete().in('token', dead);

  return NextResponse.json({ sent: true });
}
