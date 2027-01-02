"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { getSupabaseClient } from "@/lib/supabaseClient";
import { PostCard } from "@/components/community/PostCard";
import type { Post } from "@/types/community";
import { invalidateFeedCache } from "@/lib/feedCache";
import { removePostFromFeed, keepFirstFeedPage } from "@/lib/feed/cache";
import PromotedPost from "@/components/community/PromotedPost";
import { useFeed } from "@/hooks/useFeed";
import { useFollowingIds } from "@/hooks/useFollowingIds";
import { useHiddenUsers } from "@/hooks/useHiddenUsers";
import { usePromoted } from "@/hooks/usePromoted";
import type { FeedItem, FeedTab } from "@/lib/feed/types";
import EmptyState from "@/components/ui/EmptyState";
import { Inbox } from "lucide-react";
import Link from "next/link";
import { useWindowVirtualizer, type VirtualItem } from "@tanstack/react-virtual";
import PullToRefresh from "@/components/community/PullToRefresh";

// Kept while the app is open, so coming back lands exactly where you left off.
const positions: Partial<Record<FeedTab, number>> = {};
let lastTab: FeedTab = "forYou";
let savedSizes: VirtualItem[] = [];
let savedMargin = 0;

function withPromos(
  items: FeedItem[],
  promos: { promotionId: string; post: Post }[],
): FeedItem[] {
  if (promos.length === 0) return items;
  const out: FeedItem[] = [];
  let slot = 0;
  items.forEach((it, i) => {
    out.push(it);
    if ((i + 1) % 5 === 0) {
      const p = promos[slot % promos.length];
      out.push({
        sortKey: "slot-" + slot,
        kind: "promo",
        post: p.post,
        promotionId: p.promotionId,
      });
      slot += 1;
    }
  });
  return out;
}

export default function CommunityPage() {
  const supabase = getSupabaseClient();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<FeedTab>(lastTab);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const latestSeenTimeRef = useRef<string | null>(null);
  const [newPostsCount, setNewPostsCount] = useState(0);

  // Bring back the tab and scroll place after the app was closed.
  const [restored, setRestored] = useState(false);
  useEffect(() => {
    try {
      const s = JSON.parse(localStorage.getItem('bbl-feed-pos') ?? 'null');
      if (s && Object.keys(positions).length === 0) {
        Object.assign(positions, s.positions);
        setActiveTab(s.tab);
        setRestored(true);
      }
    } catch {}
    const keep = () => {
      try { localStorage.setItem('bbl-feed-pos', JSON.stringify({ tab: lastTab, positions })); } catch {}
    };
    document.addEventListener('visibilitychange', keep);
    window.addEventListener('pagehide', keep);
    return () => {
      keep();
      document.removeEventListener('visibilitychange', keep);
      window.removeEventListener('pagehide', keep);
    };
  }, []);

  const {
    items: feedItems,
    reposted: repostedIds,
    bookmarked: bookmarkedIds,
    counts: repostCounts,
    userId: currentUserId,
    isPending: isLoading,
    isFetchingNextPage,
    hasNextPage,
    fetchNextPage,
    refetch,
  } = useFeed(activeTab);

  const followingIds = useFollowingIds(currentUserId);
  const followingRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    followingRef.current = new Set(followingIds);
  }, [followingIds]);

  const fetchPosts = useCallback(async () => {
    invalidateFeedCache();
    await refetch();
  }, [refetch]);

  useEffect(() => {
    latestSeenTimeRef.current = null;
    setNewPostsCount(0);
  }, [activeTab]);

  useEffect(() => {
    if (!latestSeenTimeRef.current && feedItems.length > 0) {
      latestSeenTimeRef.current = feedItems[0].sortKey;
    }
  }, [feedItems]);

  useEffect(() => {
    if (!sentinelRef.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && hasNextPage && !isFetchingNextPage)
          void fetchNextPage();
      },
      { rootMargin: "1200px" },
    );
    observer.observe(sentinelRef.current);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  const removeFromFeed = useCallback(
    (id: string) => removePostFromFeed(queryClient, id),
    [queryClient],
  );

  useEffect(() => {
    const channel = supabase
      .channel("community-new-posts")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "posts" },
        (payload: { new: { created_at: string; user_id: string } }) => {
          if (payload.new.user_id === currentUserId) return;
          if (!followingRef.current.has(payload.new.user_id)) return;
          if (
            !latestSeenTimeRef.current ||
            new Date(payload.new.created_at) >
              new Date(latestSeenTimeRef.current)
          ) {
            setNewPostsCount((prev) => prev + 1);
          }
        },
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [supabase, currentUserId]);

  useEffect(() => {
    const channel = supabase
      .channel("community-deleted-posts")
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "posts" },
        (payload: { old: { id?: string } }) => {
          const deletedId = payload.old?.id;
          if (!deletedId) return;
          removeFromFeed(deletedId);
          invalidateFeedCache();
        },
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [supabase, removeFromFeed]);

  useEffect(() => {
    function onDeleted(e: Event) {
      removeFromFeed((e as CustomEvent<string>).detail);
    }
    window.addEventListener("post-deleted", onDeleted);
    return () => window.removeEventListener("post-deleted", onDeleted);
  }, [removeFromFeed]);

  const hiddenFromQuery = useHiddenUsers(currentUserId);
  const [extraHidden, setExtraHidden] = useState<string[]>([]);
  const [localHidden] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem('bb_hidden_users') ?? '[]'); } catch { return []; }
  });
  const hiddenUsers = useMemo(
    () => {
      const s = new Set([...localHidden, ...hiddenFromQuery, ...extraHidden]);
      return s;
    },
    [localHidden, hiddenFromQuery, extraHidden, currentUserId],
  );
  useEffect(() => {
    if (!currentUserId) return;
    try { localStorage.setItem('bb_hidden_users', JSON.stringify(Array.from(new Set([...hiddenFromQuery, ...extraHidden])))); } catch {}
  }, [currentUserId, hiddenFromQuery, extraHidden]);

  useEffect(() => {
    function onHidden(e: Event) {
      const id = (e as CustomEvent<string>).detail;
      setExtraHidden((prev) => [...prev, id]);
      invalidateFeedCache();
    }
    window.addEventListener("user-hidden", onHidden);
    return () => window.removeEventListener("user-hidden", onHidden);
  }, []);

  const promoted = usePromoted();

  // Pull-to-refresh reloads only the first page, not every page already scrolled.
  const pullRefresh = useCallback(async () => {
    keepFirstFeedPage(queryClient, activeTab);
    await fetchPosts();
  }, [queryClient, activeTab, fetchPosts]);

  async function showNewPosts() {
    setNewPostsCount(0);
    latestSeenTimeRef.current = null;
    keepFirstFeedPage(queryClient, activeTab);
    window.scrollTo({ top: 0, behavior: "smooth" });
    await refetch();
  }

  const tabClass = (t: FeedTab) =>
    "flex-1 min-h-[40px] px-1 text-center text-[13px] font-semibold border-b-2 transition-colors duration-200 " +
    (activeTab === t
      ? "border-bbl-accent text-bbl-text"
      : "border-transparent text-bbl-muted hover:text-bbl-text/80 hover:bg-bbl-text/[0.04]");

  const visibleItems = withPromos(
    feedItems.filter((it) => !hiddenUsers.has(it.post.user_id)),
    promoted.filter((pr) => !hiddenUsers.has(pr.post.user_id)),
  );

  const listRef = useRef<HTMLDivElement>(null);
  const [margin, setMargin] = useState(savedMargin);
  const hasItems = visibleItems.length > 0;
  useLayoutEffect(() => {
    if (!listRef.current) return;
    savedMargin = listRef.current.getBoundingClientRect().top + window.scrollY;
    setMargin(savedMargin);
  }, [hasItems, activeTab]);
  const virtualizer = useWindowVirtualizer({
    count: visibleItems.length,
    estimateSize: () => 240,
    overscan: 6,
    scrollMargin: margin,
    initialMeasurementsCache: savedSizes,
    initialOffset: () => positions[activeTab] ?? 0,
    getItemKey: (i) => {
      const it = visibleItems[i];
      if (!it) return i;
      if (it.kind === "promo") return "promo-" + it.promotionId + "-" + it.sortKey;
      if (it.kind === "repost") return "repost-" + it.post.id + "-" + it.sortKey;
      return it.post.id;
    },
  });
  useEffect(
    () => () => {
      savedSizes = virtualizer.measurementsCache.slice();
    },
    [virtualizer],
  );

  // Restore first, then start recording, so the jump to top during navigation isn't saved.
  useLayoutEffect(() => {
    lastTab = activeTab;
    if (!hasItems) return;
    const target = positions[activeTab] ?? 0;
    let frame = 0;
    let tries = 0;
    const save = () => {
      if (window.location.pathname === "/community") positions[activeTab] = window.scrollY;
    };
    const restore = () => {
      if (target > 0) {
        window.scrollTo(0, target);
        if (Math.abs(window.scrollY - target) > 2 && ++tries < 20) {
          frame = requestAnimationFrame(restore);
          return;
        }
      }
      window.addEventListener("scroll", save, { passive: true });
    };
    frame = requestAnimationFrame(restore);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", save);
    };
  }, [activeTab, hasItems, restored]);

  // Tapping the current tab goes to the top; each tab keeps its own place.
  function selectTab(tab: FeedTab) {
    if (tab === activeTab) {
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    positions[activeTab] = window.scrollY;
    if (!positions[tab]) window.scrollTo(0, 0);
    setActiveTab(tab);
  }

  const renderItem = (item: FeedItem) => {
              if (item.kind === "promo") {
                return (
                  <PromotedPost
                    key={"promo-" + item.promotionId + "-" + item.sortKey}
                    promotionId={item.promotionId}
                    post={item.post}
                    supabase={supabase}
                    currentUserId={currentUserId}
                    fetchPosts={fetchPosts}
                  />
                );
              }
              if (item.kind === "quote") {
                return (
                  <PostCard
                    key={item.post.id}
                    post={item.post}
                    supabase={supabase}
                    currentUserId={currentUserId}
                    fetchPosts={fetchPosts}
                    quotedPost={item.quotedPost}
                    repostRowId={item.repostRowId}
                    initialReposted={repostedIds.has(item.post.id)}
                    initialBookmarked={bookmarkedIds.has(item.post.id)}
                    initialRepostsCount={repostCounts[item.post.id] ?? 0}
                    repostStateKnown
                  />
                );
              }
              return (
                <PostCard
                  key={
                    item.kind === "repost"
                      ? "repost-" + item.post.id + "-" + item.sortKey
                      : item.post.id
                  }
                  post={item.post}
                  supabase={supabase}
                  currentUserId={currentUserId}
                  fetchPosts={fetchPosts}
                  initialReposted={repostedIds.has(item.post.id)}
                  initialBookmarked={bookmarkedIds.has(item.post.id)}
                  initialRepostsCount={repostCounts[item.post.id] ?? 0}
                  repostStateKnown
                  repostedByLabel={
                    item.kind === "repost" ? item.repostedBy : undefined
                  }
                />
              );
  };

  return (
    <>
      <PullToRefresh onRefresh={pullRefresh} />
      <div className="w-full max-w-full bg-bbl-bg text-bbl-text overflow-x-clip">
        <div className="bb-hide-up flex border-b border-bbl-border sticky top-12 bg-bbl-bg/95 backdrop-blur-md z-40 w-full">
          <button
            onClick={() => selectTab("forYou")}
            className={tabClass("forYou")}
          >
            For You
          </button>
          <button
            onClick={() => selectTab("following")}
            className={tabClass("following")}
          >
            Following
          </button>
          <Link
            href="/base"
            className="relative flex flex-[1.25] items-center justify-center min-h-[40px] px-1 text-center text-[13px] font-semibold tracking-tight border-b-2 border-transparent text-bbl-muted transition-colors duration-200 hover:text-bbl-text/80 hover:bg-bbl-text/[0.04]"
          >
            <span className="relative whitespace-nowrap">
              Safety &amp; Stocks
            </span>
          </Link>
        </div>

        {newPostsCount > 0 && (
          <button
            onClick={() => void showNewPosts()}
            className="sticky top-[92px] z-40 mx-auto mt-2 flex items-center gap-1.5 rounded-full bg-bbl-accent px-3 py-1.5 text-[11px] font-bold text-black shadow-lg transition-all duration-200 hover:opacity-90 active:scale-95"
          >
            ↑ {newPostsCount} new {newPostsCount === 1 ? "post" : "posts"}
          </button>
        )}

        <div className="divide-y divide-bbl-text/5 w-full">
          {isLoading && feedItems.length === 0 ? (
            <div className="divide-y divide-bbl-text/5">
              {[1, 2, 3].map((i) => (
                <div key={i} className="px-3 py-2.5 animate-pulse">
                  <div className="flex gap-2.5">
                    <div className="h-10 w-10 shrink-0 rounded-full bg-bbl-text/5" />
                    <div className="flex-1 space-y-2 pt-1">
                      <div className="h-3 w-32 rounded bg-bbl-text/5" />
                      <div className="h-3 w-full rounded bg-bbl-text/5" />
                      <div className="h-3 w-3/4 rounded bg-bbl-text/5" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : feedItems.length === 0 ? (
            <EmptyState
              icon={<Inbox className="h-7 w-7" />}
              title="No posts yet"
              description="Be the first to publish something and get the conversation started."
              actionLabel="Create a post"
              actionHref="/create-post"
            />
          ) : (
            <div ref={listRef} style={{ height: virtualizer.getTotalSize(), position: "relative" }}>
              {virtualizer.getVirtualItems().map((v) => {
                const item = visibleItems[v.index];
                if (!item) return null;
                return (
                  <div
                    key={v.key}
                    data-index={v.index}
                    ref={virtualizer.measureElement}
                    style={{ position: "absolute", top: v.start - margin, left: 0, width: "100%" }}
                  >
                    {renderItem(item)}
                  </div>
                );
              })}
            </div>
          )}

          <div ref={sentinelRef} className="h-4" />
          {isFetchingNextPage && (
            <div className="p-4 space-y-3 animate-pulse">
              <div className="h-3 w-40 rounded bg-bbl-text/5" />
              <div className="h-3 w-full rounded bg-bbl-text/5" />
              <div className="h-3 w-2/3 rounded bg-bbl-text/5" />
            </div>
          )}
          {!hasNextPage && feedItems.length > 0 && (
            <div className="p-4 text-center text-bbl-muted text-xs">
              You&apos;re all caught up
            </div>
          )}
        </div>
      </div>
    </>
  );
}
