import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { getUserFromRequest } from '@/lib/supabaseServer';
import { moderateContent } from '@/lib/moderateContent';
import { limitRequest } from '@/lib/rateLimit';

const fail = (error: string, status = 400, code = 'rejected') =>
  NextResponse.json({ error, code }, { status });
const str = (v: unknown) => (typeof v === 'string' && v ? v : null);

export async function POST(req: NextRequest) {
  const limited = limitRequest(req, 'publish', 30);
  if (limited) return limited;
  const user = await getUserFromRequest(req);
  if (!user) return fail('You must be signed in to post.', 401);

  const b = await req.json().catch(() => null);
  if (!b || (b.kind !== 'post' && b.kind !== 'comment')) return fail('Invalid request');

  const text = typeof b.text === 'string' ? b.text.trim() : '';
  const prompt = str(b.remixPrompt)?.slice(0, 500) ?? null;
  const images: string[] = Array.isArray(b.imageUrls)
    ? b.imageUrls.filter((u: unknown) => str(u)).slice(0, 10) : [];
  if (text.length > 5000) return fail('Text is too long.');
  if (!text && !images.length && !b.quotedPostId && !b.hasPoll) return fail('Nothing to post.');

  const mod = await moderateContent([text, prompt].filter(Boolean).join('\n'));
  if (mod.flagged) return fail('This violates our content guidelines.', 422, 'flagged');

  const db = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } }
  );

  const blocked = async (postId: string) => {
    const { data: p } = await db.from('posts').select('user_id').eq('id', postId).maybeSingle();
    if (!p) return true;
    const { data, error } = await db.rpc('is_blocked_between', { a: p.user_id, b: user.id });
    return error ? true : !!data;
  };

  const id = str(b.id) ?? crypto.randomUUID();
  let table = 'posts';
  let row: Record<string, unknown>;

  if (b.kind === 'post') {
    const quoted = str(b.quotedPostId);
    if (quoted && (await blocked(quoted))) return fail('You cannot quote this post.', 403);
    row = {
      id, user_id: user.id, content: text,
      image_url: images[0] ?? null, image_urls: images,
      token_mint: str(b.tokenMint), quoted_post_id: quoted, remix_prompt: prompt,
    };
  } else {
    const postId = str(b.postId);
    if (!postId || (await blocked(postId))) return fail('You cannot comment on this post.', 403);
    const parent = str(b.parentId);
    if (parent) {
      const { data: c } = await db.from('comments').select('post_id').eq('id', parent).maybeSingle();
      if (c?.post_id !== postId) return fail('Invalid reply.');
    }
    table = 'comments';
    row = {
      id, user_id: user.id, post_id: postId, parent_comment_id: parent,
      text, image_url: images[0] ?? null,
    };
  }

  const { data, error } = await db.from(table).insert(row).select('*').single();
  if (error) {
    if (error.code === '23505') return NextResponse.json({ data: { id } });
    console.error('publish:', error);
    return fail(error.message.includes('too fast') ? error.message : 'Could not publish.', 400, error.code);
  }
  return NextResponse.json({ data });
}
