import type { Post } from '@/types/community';
import type { FeedItem } from './types';

// Tuning knobs for the "For You" feed. Change the numbers here, nothing else.
export const RANK = {
  poolHours: 48,
  halfLifeHours: 8,
  replyWeight: 4,
  repostWeight: 2,
  likeWeight: 1,
  followBoost: 1.6,
  mutualBoost: 2.0,
  verifiedBoost: 1.2,
  diversityDecay: 0.7,
  pinMinutes: 60,
  freshHours: 2,
  freshBoost: 3,
} as const;

export type Relations = {
  following: Set<string>;
  mutuals: Set<string>;
  me?: string | null;
};

type Scored = { item: FeedItem; score: number; author: string };

const HOUR_MS = 3_600_000;
const PIN_BOOST = 1000;

function engagementSource(item: FeedItem): Post {
  return item.kind === 'quote' ? item.quotedPost : item.post;
}

function reposterId(item: FeedItem): string {
  return item.kind === 'repost' ? (item.repostedBy?.id ?? '') : '';
}

function relationMultiplier(ids: string[], rel: Relations): number {
  let mult = 1;
  for (const id of ids) {
    if (!id) continue;
    if (rel.mutuals.has(id)) mult = Math.max(mult, RANK.mutualBoost);
    else if (rel.following.has(id)) mult = Math.max(mult, RANK.followBoost);
  }
  return mult;
}

function scoreItem(
  item: FeedItem,
  counts: Record<string, number>,
  rel: Relations,
  now: number,
): Scored {
  const base = engagementSource(item);
  const author = String(item.post.user_id ?? '');
  const reposter = reposterId(item);

  const t = new Date(item.sortKey).getTime();
  const ageH = Number.isFinite(t) ? Math.max(0, (now - t) / HOUR_MS) : 999;
  const recency = Math.pow(0.5, ageH / RANK.halfLifeHours);
  const fresh =
    ageH < RANK.freshHours
      ? 1 + (RANK.freshBoost - 1) * (1 - ageH / RANK.freshHours)
      : 1;

  const engagement =
    RANK.replyWeight * (Number(base.comments_count) || 0) +
    RANK.repostWeight * (counts[base.id] ?? 0) +
    RANK.likeWeight * (Number(base.likes_count) || 0);

  const verified = item.post.profiles?.verified ? RANK.verifiedBoost : 1;
  const mine = !!rel.me && (author === rel.me || reposter === rel.me);
  const trusted = mine || rel.following.has(author) || rel.mutuals.has(author);
  const pinned = ageH * 60 <= RANK.pinMinutes && trusted;

  const score =
    recency *
    fresh *
    (1 + Math.log(1 + engagement)) *
    relationMultiplier([author, reposter], rel) *
    verified *
    (pinned ? PIN_BOOST : 1);

  return { item, score, author };
}

/** Ranks items, then re-orders greedily so one author cannot flood the feed. */
export function rankItems(
  items: FeedItem[],
  counts: Record<string, number>,
  rel: Relations,
  now: number = Date.now(),
): FeedItem[] {
  const pool = items.map((it) => scoreItem(it, counts, rel, now));
  const out: FeedItem[] = [];
  const seen = new Map<string, number>();

  while (pool.length > 0) {
    let bestIdx = 0;
    let bestScore = -1;
    pool.forEach((c, i) => {
      const s = c.score * Math.pow(RANK.diversityDecay, seen.get(c.author) ?? 0);
      if (s > bestScore) {
        bestScore = s;
        bestIdx = i;
      }
    });
    const [picked] = pool.splice(bestIdx, 1);
    seen.set(picked.author, (seen.get(picked.author) ?? 0) + 1);
    out.push(picked.item);
  }
  return out;
}
