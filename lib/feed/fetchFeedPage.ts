import type { SupabaseClient } from '@supabase/supabase-js';
import type { Post, Profile } from '@/types/community';
import { FEED_PAGE_SIZE, type FeedItem, type FeedPage, type FeedTab } from './types';

type PostRow = Post & {
  quoted_post_id?: string | null;
  reposts_count?: number;
  quotes_count?: number;
};

type RepostRow = {
  id: string;
  post_id: string;
  user_id: string;
  quote_content: string | null;
  created_at: string;
  posts: PostRow | null;
};

type FetchOptions = {
  tab: FeedTab;
  cursor: string | null;
  pageSize?: number;
  since?: string;
};

type Engagement = {
  liked: Set<string>;
  reposted: Set<string>;
  bookmarked: Set<string>;
};

const POST_SELECT = '*, profiles(*)';
const REPOST_SELECT = 'id, post_id, user_id, quote_content, created_at, posts(*, profiles(*))';
const REPOST_LIMIT = 50;

const EMPTY_PAGE: FeedPage = {
  items: [],
  nextCursor: null,
  reposted: [],
  bookmarked: [],
  counts: {},
  userId: null,
};

function rows<T>(data: unknown): T[] {
  return Array.isArray(data) ? (data as T[]) : [];
}

async function loadHiddenIds(supabase: SupabaseClient, userId: string | null): Promise<string[]> {
  if (!userId) return [];
  try {
    const [blocks, mutes] = await Promise.all([
      supabase.from('user_blocks').select('blocked_id').eq('blocker_id', userId),
      supabase.from('user_mutes').select('muted_id').eq('muter_id', userId),
    ]);
    return [
      ...rows<{ blocked_id: string }>(blocks.data).map((r) => r.blocked_id),
      ...rows<{ muted_id: string }>(mutes.data).map((r) => r.muted_id),
    ];
  } catch {
    return [];
  }
}

async function loadFollowingIds(supabase: SupabaseClient, userId: string): Promise<string[]> {
  const { data } = await supabase.from('follows').select('following_id').eq('follower_id', userId);
  const ids = rows<{ following_id: string }>(data).map((r) => r.following_id);
  return Array.from(new Set([...ids, userId]));
}

async function loadQuotedPosts(
  supabase: SupabaseClient,
  basePosts: PostRow[],
): Promise<Record<string, PostRow>> {
  const ids = Array.from(
    new Set(basePosts.map((p) => p.quoted_post_id).filter((id): id is string => !!id)),
  );
  const byId: Record<string, PostRow> = {};
  if (ids.length === 0) return byId;
  const { data } = await supabase.from('posts').select(POST_SELECT).in('id', ids);
  for (const q of rows<PostRow>(data)) byId[q.id] = q;
  return byId;
}

async function loadReposterProfiles(
  supabase: SupabaseClient,
  repostRows: RepostRow[],
): Promise<Record<string, Profile>> {
  const ids = Array.from(new Set(repostRows.map((r) => r.user_id).filter(Boolean)));
  const byId: Record<string, Profile> = {};
  if (ids.length === 0) return byId;
  const { data } = await supabase.from('profiles').select('*').in('id', ids);
  for (const p of rows<Profile>(data)) byId[p.id] = p;
  return byId;
}

function collectPostIds(
  basePosts: PostRow[],
  repostRows: RepostRow[],
  quotedById: Record<string, PostRow>,
): string[] {
  const ids = new Set<string>(basePosts.map((p) => p.id));
  for (const r of repostRows) if (r.posts) ids.add(r.posts.id);
  for (const id of Object.keys(quotedById)) ids.add(id);
  return Array.from(ids);
}

async function loadEngagement(
  supabase: SupabaseClient,
  postIds: string[],
  userId: string | null,
): Promise<Engagement> {
  const result: Engagement = { liked: new Set(), reposted: new Set(), bookmarked: new Set() };
  if (!userId || postIds.length === 0) return result;

  const [likes, reposts, bookmarks] = await Promise.all([
    supabase.from('likes').select('post_id').in('post_id', postIds).eq('user_id', userId),
    supabase
      .from('reposts')
      .select('post_id')
      .in('post_id', postIds)
      .eq('user_id', userId)
      .is('quote_content', null),
    supabase.from('bookmarks').select('post_id').in('post_id', postIds).eq('user_id', userId),
  ]);

  for (const r of rows<{ post_id: string }>(likes.data)) result.liked.add(r.post_id);
  for (const r of rows<{ post_id: string }>(reposts.data)) result.reposted.add(r.post_id);
  for (const r of rows<{ post_id: string }>(bookmarks.data)) result.bookmarked.add(r.post_id);
  return result;
}

/** Repost + quote totals come from counters on the posts table (kept by DB triggers). */
function countsFrom(postRows: PostRow[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const p of postRows) counts[p.id] = (p.reposts_count ?? 0) + (p.quotes_count ?? 0);
  return counts;
}

function toPost(row: PostRow, liked: Set<string>): Post {
  return {
    id: row.id,
    content: row.content,
    created_at: row.created_at,
    user_id: row.user_id,
    views_count: row.views_count ?? 0,
    image_url: row.image_url ?? null,
    image_urls: row.image_urls ?? [],
    token_mint: row.token_mint ?? null,
    profiles: row.profiles ?? null,
    likes_count: row.likes_count ?? 0,
    comments_count: row.comments_count ?? 0,
    user_has_liked: liked.has(row.id),
  };
}

function quoteStub(repost: RepostRow, content: string, author: Profile | null): Post {
  return {
    id: `quote-${repost.id}`,
    content,
    created_at: repost.created_at,
    user_id: repost.user_id,
    views_count: 0,
    image_url: null,
    profiles: author,
    likes_count: 0,
    comments_count: 0,
    user_has_liked: false,
  };
}

function buildItems(
  basePosts: PostRow[],
  repostRows: RepostRow[],
  quotedById: Record<string, PostRow>,
  reposters: Record<string, Profile>,
  liked: Set<string>,
): FeedItem[] {
  const items: FeedItem[] = [];

  for (const p of basePosts) {
    const quoted = p.quoted_post_id ? quotedById[p.quoted_post_id] : undefined;
    if (quoted) {
      items.push({
        sortKey: p.created_at,
        kind: 'quote',
        post: toPost(p, liked),
        quotedPost: toPost(quoted, liked),
      });
    } else {
      items.push({ sortKey: p.created_at, kind: 'post', post: toPost(p, liked) });
    }
  }

  for (const r of repostRows) {
    if (!r.posts) continue;
    const reposter = reposters[r.user_id] ?? null;
    if (r.quote_content) {
      items.push({
        sortKey: r.created_at,
        kind: 'quote',
        repostRowId: r.id,
        post: quoteStub(r, r.quote_content, reposter),
        quotedPost: toPost(r.posts, liked),
      });
    } else {
      items.push({
        sortKey: r.created_at,
        kind: 'repost',
        repostedBy: reposter,
        post: toPost(r.posts, liked),
      });
    }
  }
  return items;
}

function isHidden(item: FeedItem, hidden: Set<string>): boolean {
  if (hidden.has(item.post.user_id)) return true;
  if (item.kind === 'quote' && hidden.has(item.quotedPost.user_id)) return true;
  if (item.kind === 'repost' && item.repostedBy && hidden.has(item.repostedBy.id)) return true;
  return false;
}

export async function fetchFeedPage(supabase: SupabaseClient, opts: FetchOptions): Promise<FeedPage> {
  const { tab, cursor, since } = opts;
  const pageSize = opts.pageSize ?? FEED_PAGE_SIZE;

  const {
    data: { session },
  } = await supabase.auth.getSession();
  const userId = session?.user?.id ?? null;
  if (tab === 'following' && !userId) return { ...EMPTY_PAGE, userId };

  const [hiddenIds, followingIds] = await Promise.all([
    loadHiddenIds(supabase, userId),
    tab === 'following' && userId ? loadFollowingIds(supabase, userId) : Promise.resolve([] as string[]),
  ]);

  let postsQuery = supabase
    .from('posts')
    .select(POST_SELECT)
    .or('hidden.is.null,hidden.eq.false')
    .order('created_at', { ascending: false })
    .limit(pageSize);
  let repostsQuery = supabase
    .from('reposts')
    .select(REPOST_SELECT)
    .order('created_at', { ascending: false })
    .limit(REPOST_LIMIT);

  if (cursor) postsQuery = postsQuery.lt('created_at', cursor);
  if (hiddenIds.length) postsQuery = postsQuery.not('user_id', 'in', `(${hiddenIds.join(',')})`);
  if (tab === 'following') {
    postsQuery = postsQuery.in('user_id', followingIds);
    repostsQuery = repostsQuery.in('user_id', followingIds);
  }
  if (since) {
    postsQuery = postsQuery.gte('created_at', since);
    repostsQuery = repostsQuery.gte('created_at', since);
  }

  const [postsRes, repostsRes] = await Promise.all([
    postsQuery,
    cursor ? Promise.resolve({ data: [], error: null }) : repostsQuery,
  ]);
  if (postsRes.error) throw new Error(postsRes.error.message);

  const basePosts = rows<PostRow>(postsRes.data);
  const repostRows = rows<RepostRow>(repostsRes.data);
  const nextCursor =
    basePosts.length === pageSize ? basePosts[basePosts.length - 1].created_at : null;

  const [quotedById, reposters] = await Promise.all([
    loadQuotedPosts(supabase, basePosts),
    loadReposterProfiles(supabase, repostRows),
  ]);
  const engagement = await loadEngagement(
    supabase,
    collectPostIds(basePosts, repostRows, quotedById),
    userId,
  );

  const allRows: PostRow[] = [
    ...basePosts,
    ...repostRows.flatMap((r) => (r.posts ? [r.posts] : [])),
    ...Object.values(quotedById),
  ];
  const hidden = new Set(hiddenIds);
  const items = buildItems(basePosts, repostRows, quotedById, reposters, engagement.liked)
    .filter((item) => !isHidden(item, hidden))
    .sort((a, b) => new Date(b.sortKey).getTime() - new Date(a.sortKey).getTime());

  return {
    items,
    nextCursor,
    reposted: Array.from(engagement.reposted),
    bookmarked: Array.from(engagement.bookmarked),
    counts: countsFrom(allRows),
    userId,
  };
}
