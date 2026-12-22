import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchFeedPage } from './fetchFeedPage';
import { rankItems, RANK, type Relations } from './rank';
import { FEED_PAGE_SIZE, type FeedPage } from './types';

const POOL = 100;

type PoolEntry = {
  at: number;
  pool: FeedPage;
  rel: Relations;
  since: string;
  widened: boolean;
};

let cached: PoolEntry | null = null;

async function relations(supabase: SupabaseClient, me: string | null): Promise<Relations> {
  const following = new Set<string>();
  const mutuals = new Set<string>();
  if (!me) return { following, mutuals, me };
  try {
    const [a, b] = await Promise.all([
      supabase.from('follows').select('following_id').eq('follower_id', me),
      supabase.from('follows').select('follower_id').eq('following_id', me),
    ]);
    for (const r of (a.data ?? []) as { following_id: string }[]) following.add(r.following_id);
    for (const r of (b.data ?? []) as { follower_id: string }[]) {
      if (following.has(r.follower_id)) mutuals.add(r.follower_id);
    }
  } catch {}
  return { following, mutuals, me };
}

async function buildPool(supabase: SupabaseClient): Promise<PoolEntry> {
  // Load follow relations while the posts load, not after them.
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const relPromise = relations(supabase, session?.user?.id ?? null);
  const since = new Date(Date.now() - RANK.poolHours * 3_600_000).toISOString();
  let pool = await fetchFeedPage(supabase, { tab: 'forYou', cursor: null, pageSize: POOL, since });
  // Small community: if the recent window is thin, rank all posts instead of showing an empty feed.
  const widened = pool.items.length < FEED_PAGE_SIZE;
  if (widened) pool = await fetchFeedPage(supabase, { tab: 'forYou', cursor: null, pageSize: POOL });
  const rel = await relPromise;
  return { at: Date.now(), pool, rel, since, widened };
}

export async function fetchRankedFeedPage(
  supabase: SupabaseClient,
  opts: { cursor: string | null },
): Promise<FeedPage> {
  const { cursor } = opts;
  if (cursor?.startsWith('t:')) {
    return fetchFeedPage(supabase, { tab: 'forYou', cursor: cursor.slice(2) });
  }

  const offset = cursor?.startsWith('r:') ? Math.max(0, parseInt(cursor.slice(2), 10) || 0) : 0;
  // Keep one pool and one clock while scrolling, so posts don't repeat or go missing.
  const reuse = offset > 0 && !!cached;
  const entry = reuse && cached ? cached : (cached = await buildPool(supabase));

  const ranked = rankItems(entry.pool.items, entry.pool.counts, entry.rel, entry.at);
  const end = offset + FEED_PAGE_SIZE;
  const tail = entry.widened ? entry.pool.nextCursor : (entry.pool.nextCursor ?? entry.since);
  const nextCursor = end < ranked.length ? `r:${end}` : tail ? `t:${tail}` : null;

  return {
    items: ranked.slice(offset, end),
    nextCursor,
    // The first page already holds these; repeating them would undo later taps.
    reposted: reuse ? [] : entry.pool.reposted,
    bookmarked: reuse ? [] : entry.pool.bookmarked,
    counts: reuse ? {} : entry.pool.counts,
    userId: entry.pool.userId,
  };
}
