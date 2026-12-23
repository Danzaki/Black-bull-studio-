'use client';

import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Search as SearchIcon, X } from 'lucide-react';
import { getSupabaseClient } from '@/lib/supabaseClient';
import { UserListItem, type ListedUser } from '@/components/community/UserListItem';
import { PostCard } from '@/components/community/PostCard';
import { getHiddenIds } from '@/lib/hiddenUsers';
import { useQuotedMap } from '@/lib/useQuotedMap';
import type { Post } from '@/types/community';
import EmptyState from '@/components/ui/EmptyState';
import { PostListSkeleton } from '@/components/ui/Skeletons';
import ExploreContent from '@/components/search/ExploreContent';
import RecentSearches from '@/components/search/RecentSearches';
import {
  addRecentQuery,
  addRecentUser,
  clearRecent,
  loadRecentQueries,
  loadRecentUsers,
  removeRecentQuery,
  type RecentUser,
} from '@/lib/search/recent';

type Tab = 'people' | 'posts';

function safeTerm(q: string): string {
  return q.replace(/[,()%*\\]/g, '').trim();
}

function toRecentUser(u: ListedUser): RecentUser {
  return {
    id: u.id,
    username: u.username ?? '',
    display_name: u.display_name ?? '',
    avatar_url: u.avatar_url ?? null,
    verified: !!u.verified,
  };
}

// The last search, so it is still there after opening a result and coming back.
const last = {
  term: '',
  tab: 'people' as Tab,
  me: null as string | null,
  users: [] as ListedUser[],
  following: new Set<string>(),
  posts: [] as Post[],
};

function SearchPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const supabase = useMemo(() => getSupabaseClient(), []);

  const [input, setInput] = useState(searchParams.get('q') ?? last.term);
  const [term, setTerm] = useState((searchParams.get('q') ?? last.term).trim());
  const [focused, setFocused] = useState(false);
  const [tab, setTab] = useState<Tab>(
    searchParams.get('tab') === 'posts' ? 'posts' : searchParams.get('q') ? 'people' : last.tab,
  );
  const [reloadKey, setReloadKey] = useState(0);

  const [currentUserId, setCurrentUserId] = useState<string | null>(last.me);
  const [users, setUsers] = useState<ListedUser[]>(last.users);
  const [followingIds, setFollowingIds] = useState<Set<string>>(last.following);
  const [posts, setPosts] = useState<Post[]>(last.posts);
  const [loading, setLoading] = useState(false);

  const [recentQueries, setRecentQueries] = useState<string[]>([]);
  const [recentUsers, setRecentUsers] = useState<RecentUser[]>([]);

  useEffect(() => {
    last.tab = tab;
  }, [tab]);

  const inputRef = useRef<HTMLInputElement>(null);
  const requestId = useRef(0);
  const quotedMap = useQuotedMap(supabase, posts);

  useEffect(() => {
    setRecentQueries(loadRecentQueries());
    setRecentUsers(loadRecentUsers());
  }, []);

  // Wait for the user to stop typing before querying.
  useEffect(() => {
    const t = setTimeout(() => setTerm(input.trim()), 250);
    return () => clearTimeout(t);
  }, [input]);

  useEffect(() => {
    const mine = ++requestId.current;
    if (!term) {
      last.term = '';
      setUsers([]);
      setPosts([]);
      setLoading(false);
      return;
    }

    setLoading(term !== last.term);
    const q = safeTerm(term);

    (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      const me = user?.id ?? null;
      const hidden = new Set(await getHiddenIds(supabase, me));

      const [peopleRes, postsRes] = await Promise.all([
        supabase
          .from('profiles')
          .select('id, username, display_name, avatar_url, bio, verified')
          .or(`username.ilike.%${q}%,display_name.ilike.%${q}%`)
          .limit(20),
        supabase
          .from('posts')
          .select('*, profiles(*)')
          .ilike('content', `%${q}%`)
          .or('hidden.is.null,hidden.eq.false')
          .order('created_at', { ascending: false })
          .limit(30),
      ]);

      if (mine !== requestId.current) return;

      const foundUsers = ((peopleRes.data ?? []) as ListedUser[]).filter((u) => !hidden.has(u.id));
      const foundPosts = ((postsRes.data ?? []) as unknown as Post[]).filter(
        (p) => !hidden.has(p.user_id),
      );

      let following = new Set<string>();
      if (me && foundUsers.length > 0) {
        const { data: rows } = await supabase
          .from('follows')
          .select('following_id')
          .eq('follower_id', me)
          .in('following_id', foundUsers.map((u) => u.id));
        following = new Set(((rows ?? []) as { following_id: string }[]).map((r) => r.following_id));
      }

      if (mine !== requestId.current) return;
      setCurrentUserId(me);
      setUsers(foundUsers);
      setPosts(foundPosts);
      setFollowingIds(following);
      setLoading(false);
      Object.assign(last, { term, me, users: foundUsers, following, posts: foundPosts });
    })();
  }, [term, reloadKey, supabase]);

  function commit(raw: string) {
    const t = raw.trim();
    if (!t) return;
    addRecentQuery(t);
    setRecentQueries(loadRecentQueries());
    setInput(t);
    setTerm(t);
    setFocused(false);
    inputRef.current?.blur();
  }

  function cancel() {
    setInput('');
    setTerm('');
    setFocused(false);
    inputRef.current?.blur();
  }

  function openUser(u: RecentUser) {
    addRecentUser(u);
    setRecentUsers(loadRecentUsers());
    router.push(`/users/${u.username}`);
  }

  const hasResults = term.length > 0;
  const showRecent = !hasResults && focused;
  const showExplore = !hasResults && !focused;

  return (
    <main className="min-h-screen bg-bbl-bg">
      <header className="sticky top-0 z-10 flex items-center gap-3 bg-bbl-bg px-4 py-3">
        <form
          className="flex-1"
          onSubmit={(e) => {
            e.preventDefault();
            commit(input);
          }}
        >
          <div className="flex items-center gap-2 rounded-full bg-bbl-text/[0.06] px-4 py-2.5">
            <SearchIcon className="h-4 w-4 text-bbl-muted" />
            <input
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onFocus={() => setFocused(true)}
              placeholder="Search"
              enterKeyHint="search"
              className="w-full bg-transparent text-[15px] text-bbl-text outline-none placeholder:text-bbl-muted"
            />
            {input && (
              <button
                type="button"
                aria-label="Clear text"
                onClick={() => {
                  setInput('');
                  inputRef.current?.focus();
                }}
              >
                <X className="h-4 w-4 text-bbl-muted" />
              </button>
            )}
          </div>
        </form>
        {(focused || input) && (
          <button type="button" onClick={cancel} className="text-[15px] font-semibold text-bbl-text">
            Cancel
          </button>
        )}
      </header>

      {showExplore && (
        <ExploreContent onMoreNews={() => inputRef.current?.focus()} />
      )}

      {showRecent && (
        <RecentSearches
          users={recentUsers}
          queries={recentQueries}
          onOpenUser={openUser}
          onPickQuery={commit}
          onRemoveQuery={(q) => {
            removeRecentQuery(q);
            setRecentQueries(loadRecentQueries());
          }}
          onClearAll={() => {
            clearRecent();
            setRecentQueries([]);
            setRecentUsers([]);
          }}
        />
      )}

      {hasResults && (
        <>
          <div className="flex border-b border-bbl-border">
            {(['people', 'posts'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={`flex-1 border-b-2 py-2 text-center text-[13px] font-bold transition ${
                  tab === t
                    ? 'border-bbl-accent text-bbl-text'
                    : 'border-transparent text-bbl-muted hover:text-bbl-text'
                }`}
              >
                {t === 'people' ? 'People' : 'Posts'}
              </button>
            ))}
          </div>

          {tab === 'people' ? (
            loading ? (
              <PostListSkeleton count={3} />
            ) : users.length === 0 ? (
              <div className="p-8 text-center text-sm text-bbl-muted">
                No people found for &quot;{term}&quot;.
              </div>
            ) : (
              <div>
                {users.map((u) => (
                  <div key={u.id} onClickCapture={() => addRecentUser(toRecentUser(u))}>
                    <UserListItem
                      user={u}
                      supabase={supabase}
                      currentUserId={currentUserId}
                      initialIsFollowing={followingIds.has(u.id)}
                    />
                  </div>
                ))}
              </div>
            )
          ) : loading ? (
            <PostListSkeleton count={3} />
          ) : posts.length === 0 ? (
            <EmptyState
              icon={<SearchIcon className="h-7 w-7" />}
              title="No results"
              description={`Nothing found for "${term}". Try a different keyword.`}
            />
          ) : (
            <div className="divide-y divide-bbl-border">
              {posts.map((post) => (
                <PostCard
                  key={post.id}
                  post={post}
                  supabase={supabase}
                  currentUserId={currentUserId}
                  fetchPosts={() => setReloadKey((n) => n + 1)}
                  quotedPost={quotedMap[post.id] ?? null}
                />
              ))}
            </div>
          )}
        </>
      )}
    </main>
  );
}

export default function SearchPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-bbl-bg" />}>
      <SearchPageInner />
    </Suspense>
  );
}
