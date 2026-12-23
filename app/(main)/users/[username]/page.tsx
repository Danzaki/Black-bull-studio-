'use client';

import { useEffect, useState, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { getSupabaseClient } from '@/lib/supabaseClient';
import { PostCard } from '@/components/community/PostCard';
import { useQuotedMap } from '@/lib/useQuotedMap';
import { CommentCard, type CommentWithProfile } from '@/components/community/CommentCard';
import { Calendar, ArrowLeft, Megaphone, Pin, MapPin, Link as LinkIcon, MessageCircle, MoreHorizontal } from 'lucide-react';
import type { Post, Profile } from '@/types/community';
import { useAuth } from '@/context/AuthContext';
import { authedFetch } from '@/lib/authedFetch';
import { useFollow } from '@/hooks/useFollow';
import EmptyState from '@/components/ui/EmptyState';
import { FileText } from 'lucide-react';
import EditProfileModal from '@/components/profile/EditProfileModal';

type TabKey = 'posts' | 'replies' | 'likes' | 'bookmarks';

function orderPinned<T extends { id: string }>(list: T[], pinnedId: string | null): T[] {
  if (!pinnedId) return list;
  const hit = list.find((p) => p.id === pinnedId);
  return hit ? [hit, ...list.filter((p) => p.id !== pinnedId)] : list;
}

export default function PublicProfilePage() {
  const params = useParams();
  const router = useRouter();
  const usernameParam = params?.username;
  const username =
    typeof usernameParam === 'string'
      ? decodeURIComponent(usernameParam).replace(/^@/, '')
      : '';

  const supabase = getSupabaseClient();

  const [profile, setProfile] = useState<Profile | null>(null);
  const [editOpen, setEditOpen] = useState(false);

  const [pinnedId, setPinnedId] = useState<string | null>(null);

  useEffect(() => {
    const uid = profile?.id;
    if (!uid) return;
    let cancelled = false;
    async function loadPinned() {
      const { data } = await supabase
        .from('profiles')
        .select('pinned_post_id')
        .eq('id', uid)
        .maybeSingle();
      if (!cancelled) setPinnedId((data as unknown as { pinned_post_id?: string | null } | null)?.pinned_post_id ?? null);
    }
    void loadPinned();
    window.addEventListener('pin-changed', loadPinned);
    return () => {
      cancelled = true;
      window.removeEventListener('pin-changed', loadPinned);
    };
  }, [supabase, profile?.id]);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const { profile: authProfile } = useAuth();
  const [initialFollowing, setInitialFollowing] = useState(false);
  const [followersCount, setFollowersCount] = useState(0);
  const [followingCount, setFollowingCount] = useState(0);

  const [activeTab, setActiveTab] = useState<TabKey>('posts');

  const [posts, setPosts] = useState<Post[]>([]);
  const quotedMapAll = useQuotedMap(supabase, posts);
  const [replies, setReplies] = useState<CommentWithProfile[]>([]);
  const [likedPosts, setLikedPosts] = useState<Post[]>([]);
  const quotedMapLikes = useQuotedMap(supabase, likedPosts);
  const [bookmarkedPosts, setBookmarkedPosts] = useState<Post[]>([]);
  const quotedMapBookmarks = useQuotedMap(supabase, bookmarkedPosts);

  const [repliesLoaded, setRepliesLoaded] = useState(false);
  const [likesLoaded, setLikesLoaded] = useState(false);
  const [bookmarksLoaded, setBookmarksLoaded] = useState(false);

  const [loadingReplies, setLoadingReplies] = useState(false);
  const [loadingLikes, setLoadingLikes] = useState(false);
  const [loadingBookmarks, setLoadingBookmarks] = useState(false);

  const [loading, setLoading] = useState(true);
  const [loadingPosts, setLoadingPosts] = useState(true);
  const [error, setError] = useState('');

  const hydratePosts = useCallback(async (ids: string[], viewerId: string | null): Promise<Post[]> => {
    if (ids.length === 0) return [];

    const [{ data: rawPosts }, likesRes, commentsRes] = await Promise.all([
      supabase.from('posts').select('*, profiles(*)').in('id', ids),
      supabase.from('likes').select('post_id, user_id').in('post_id', ids),
      supabase.from('comments').select('post_id').in('post_id', ids),
    ]);

    const likesByPost: Record<string, number> = {};
    const likedByMe = new Set<string>();
    for (const row of (likesRes.data ?? []) as { post_id: string; user_id: string }[]) {
      likesByPost[row.post_id] = (likesByPost[row.post_id] ?? 0) + 1;
      if (viewerId && row.user_id === viewerId) likedByMe.add(row.post_id);
    }

    const commentsByPost: Record<string, number> = {};
    for (const row of (commentsRes.data ?? []) as { post_id: string }[]) {
      commentsByPost[row.post_id] = (commentsByPost[row.post_id] ?? 0) + 1;
    }

    const byId: Record<string, Record<string, any>> = {};
    for (const p of rawPosts ?? []) byId[p.id] = p;

    return ids
      .filter((id) => byId[id])
      .map((id) => {
        const p = byId[id];
        return {
          id: p.id,
          content: p.content,
          created_at: p.created_at,
          user_id: p.user_id,
          views_count: p.views_count ?? 0,
          image_url: p.image_url ?? null,
        image_urls: p.image_urls ?? [],
        token_mint: p.token_mint ?? null,
          profiles: p.profiles ?? null,
          likes_count: likesByPost[p.id] ?? 0,
          comments_count: commentsByPost[p.id] ?? 0,
          user_has_liked: likedByMe.has(p.id),
        } as Post;
      });
  }, [supabase]);

  const fetchUserPosts = useCallback(async (profileId: string, viewerId: string | null) => {
    const { data } = await supabase
      .from('posts')
      .select('id')
      .eq('user_id', profileId)
      .order('created_at', { ascending: false })
      .limit(50);

    const ids = (data ?? []).map((p: { id: string }) => p.id);
    const hydrated = await hydratePosts(ids, viewerId);
    try {
      const linkRes: any = ids.length
        ? await supabase.from('posts').select('id, quoted_post_id').in('id', ids).not('quoted_post_id', 'is', null)
        : { data: [] };
      const repRes: any = await supabase
        .from('reposts')
        .select('post_id, created_at')
        .eq('user_id', profileId)
        .is('quote_content', null)
        .order('created_at', { ascending: false })
        .limit(50);
      const links = (linkRes.data ?? []) as { id: string; quoted_post_id: string }[];
      const reps = (repRes.data ?? []) as { post_id: string; created_at: string }[];
      const extraIds = Array.from(new Set([...links.map((l) => l.quoted_post_id), ...reps.map((r) => r.post_id)]));
      const extra = extraIds.length ? await hydratePosts(extraIds, viewerId) : [];
      const byId: Record<string, Post> = {};
      for (const p of extra) byId[p.id] = p;
      const quotedOf: Record<string, string> = {};
      for (const l of links) quotedOf[l.id] = l.quoted_post_id;
      const own = hydrated.map((p) => ({ ...p, __key: 'p-' + p.id, __sort: p.created_at, __quoted: byId[quotedOf[p.id]] ?? null }));
      const rep = reps
        .filter((r) => byId[r.post_id])
        .map((r) => ({ ...byId[r.post_id], __key: 'r-' + r.post_id + '-' + r.created_at, __sort: r.created_at, __repost: true }));
      const all = [...own, ...rep].sort((a, b) => new Date(b.__sort).getTime() - new Date(a.__sort).getTime());
      setPosts(all as unknown as Post[]);
      return;
    } catch {}
    setPosts(hydrated);
  }, [supabase, hydratePosts]);

  const fetchReplies = useCallback(async (profileId: string) => {
    setLoadingReplies(true);
    const { data } = await supabase
      .from('comments')
      .select(`
        id, post_id, parent_comment_id, text, created_at, user_id, image_url,
        profiles ( username, display_name, avatar_url, verified )
      `)
      .eq('user_id', profileId)
      .order('created_at', { ascending: false })
      .limit(50);

    const list: CommentWithProfile[] = (data ?? []).map((c: Record<string, any>) => ({
      id: c.id,
      post_id: c.post_id,
      parent_comment_id: c.parent_comment_id,
      text: c.text,
      created_at: c.created_at,
      user_id: c.user_id,
      image_url: c.image_url ?? null,
      profiles: Array.isArray(c.profiles) ? c.profiles[0] ?? null : c.profiles ?? null,
    }));
    setReplies(list);
    setLoadingReplies(false);
    setRepliesLoaded(true);
  }, [supabase]);

  const fetchLikedPosts = useCallback(async (profileId: string, viewerId: string | null) => {
    setLoadingLikes(true);
    const { data } = await supabase
      .from('likes')
      .select('post_id, created_at')
      .eq('user_id', profileId)
      .order('created_at', { ascending: false })
      .limit(50);

    const ids = (data ?? []).map((r: { post_id: string }) => r.post_id);
    const hydrated = await hydratePosts(ids, viewerId);
    setLikedPosts(hydrated);
    setLoadingLikes(false);
    setLikesLoaded(true);
  }, [supabase, hydratePosts]);

  const fetchBookmarkedPosts = useCallback(async (profileId: string, viewerId: string | null) => {
    setLoadingBookmarks(true);
    const { data } = await supabase
      .from('bookmarks')
      .select('post_id, created_at')
      .eq('user_id', profileId)
      .order('created_at', { ascending: false })
      .limit(50);

    const ids = (data ?? []).map((r: { post_id: string }) => r.post_id);
    const hydrated = await hydratePosts(ids, viewerId);
    setBookmarkedPosts(hydrated);
    setLoadingBookmarks(false);
    setBookmarksLoaded(true);
  }, [supabase, hydratePosts]);

  useEffect(() => {
    if (!username) {
      setError('Username was not found in the URL.');
      setLoading(false);
      return;
    }

    async function loadProfile() {
      setLoading(true);
      setLoadingPosts(true);
      setError('');

      const { data: { user } } = await supabase.auth.getUser();
      setCurrentUserId(user?.id ?? null);

      const { data, error: profileError } = await supabase
        .from('profiles')
        .select('*')
        .ilike('username', username)
        .maybeSingle();

      if (profileError) {
        setError(profileError.message);
        setLoading(false);
        return;
      }

      if (!data) {
        setError('Profile not found.');
        setLoading(false);
        return;
      }

      const profileData = data as Profile;
      setProfile(profileData);

      const { count: followers } = await supabase
        .from('follows')
        .select('*', { count: 'exact', head: true })
        .eq('following_id', profileData.id);

      const { count: following } = await supabase
        .from('follows')
        .select('*', { count: 'exact', head: true })
        .eq('follower_id', profileData.id);

      setFollowersCount(followers ?? 0);
      setFollowingCount(following ?? 0);

      if (user && user.id !== profileData.id) {
        const { data: followData } = await supabase
          .from('follows')
          .select('id')
          .eq('follower_id', user.id)
          .eq('following_id', profileData.id)
          .maybeSingle();
        setInitialFollowing(!!followData);
      }

      setLoading(false);
      void fetchUserPosts(profileData.id, user?.id ?? null).finally(() => setLoadingPosts(false));
    }

    loadProfile();
  }, [username, supabase, fetchUserPosts]);

  useEffect(() => {
    if (!profile) return;
    if (activeTab === 'replies' && !repliesLoaded) void fetchReplies(profile.id);
    if (activeTab === 'likes' && !likesLoaded) void fetchLikedPosts(profile.id, currentUserId);
    if (activeTab === 'bookmarks' && !bookmarksLoaded) void fetchBookmarkedPosts(profile.id, currentUserId);
  }, [activeTab, profile, currentUserId, repliesLoaded, likesLoaded, bookmarksLoaded, fetchReplies, fetchLikedPosts, fetchBookmarkedPosts]);

  const { isFollowing, loading: followLoading, toggle } = useFollow({
    targetId: profile?.id ?? '',
    currentUserId,
    initialIsFollowing: initialFollowing,
    onChange: (now) =>
      setFollowersCount((count) => (now ? count + 1 : Math.max(0, count - 1))),
    onFollowed: async () => {
      if (!profile || !currentUserId) return;
      try {
        await supabase.from('notifications').insert({
          user_id: profile.id,
          actor_id: currentUserId,
          type: 'follow',
          post_id: null,
          read: false,
        });
        authedFetch('/api/send-notification', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            userId: profile.id,
            title: 'New follower',
            body: `${authProfile?.display_name || authProfile?.username || 'Someone'} started following you`,
            url: `/users/${authProfile?.username || ''}`,
          }),
        }).catch((err) => console.error('Push notification error:', err));
      } catch (e) {
        console.error('Follow notification failed:', e);
      }
    },
  });

  const [blockState, setBlockState] = useState<'none' | 'iBlocked' | 'blockedMe'>('none');
  useEffect(() => {
    if (!profile || !currentUserId || currentUserId === profile.id) { setBlockState('none'); return; }
    let off = false;
    (async () => {
      try {
        const mine: any = await supabase.from('user_blocks').select('blocked_id').eq('blocker_id', currentUserId).eq('blocked_id', profile.id).maybeSingle();
        if (off) return;
        if (mine.data) { setBlockState('iBlocked'); return; }
        const any: any = await supabase.rpc('is_blocked_between', { a: currentUserId, b: profile.id });
        if (!off) setBlockState(any.data === true ? 'blockedMe' : 'none');
      } catch {
        if (!off) setBlockState('none');
      }
    })();
    return () => { off = true; };
  }, [supabase, profile, currentUserId]);

  const [profileMenu, setProfileMenu] = useState(false);
  const [toast, setToast] = useState('');
  function flash(m: string) { setToast(m); setTimeout(() => setToast(''), 2200); }
  async function hideProfile(kind: 'block' | 'mute') {
    if (!profile || !currentUserId) return;
    setProfileMenu(false);
    const { error: e } = kind === 'block'
      ? await supabase.from('user_blocks').upsert({ blocker_id: currentUserId, blocked_id: profile.id }, { ignoreDuplicates: true })
      : await supabase.from('user_mutes').upsert({ muter_id: currentUserId, muted_id: profile.id }, { ignoreDuplicates: true });
    if (e) { flash('Could not save: ' + e.message); return; }
    try {
      const cur: string[] = JSON.parse(localStorage.getItem('bb_hidden_users') ?? '[]');
      if (!cur.includes(profile.id)) localStorage.setItem('bb_hidden_users', JSON.stringify([...cur, profile.id]));
    } catch {}
    window.dispatchEvent(new CustomEvent('user-hidden', { detail: profile.id }));
    if (kind === 'block') setBlockState('iBlocked'); else flash('Muted @' + profile.username);
  }
  async function shareProfile() {
    if (!profile) return;
    setProfileMenu(false);
    const url = window.location.origin + '/users/' + profile.username;
    if (navigator.share) { try { await navigator.share({ url }); } catch {} return; }
    try { await navigator.clipboard.writeText(url); flash('Link copied'); } catch {}
  }

  async function unblockProfile() {
    if (!profile || !currentUserId) return;
    const { error: e } = await supabase.from('user_blocks').delete().eq('blocker_id', currentUserId).eq('blocked_id', profile.id);
    if (e) return;
    try {
      const cur: string[] = JSON.parse(localStorage.getItem('bb_hidden_users') ?? '[]');
      localStorage.setItem('bb_hidden_users', JSON.stringify(cur.filter((x) => x !== profile.id)));
    } catch {}
    setBlockState('none');
  }

  async function handleFollow() {
    if (!profile || !currentUserId || currentUserId === profile.id) return;
    await toggle();
  }

  function tabButtonClass(tab: TabKey) {
    return `min-h-[40px] flex-1 text-center text-[13px] font-semibold border-b-2 transition ${
      activeTab === tab ? 'border-bbl-accent text-bbl-text' : 'border-transparent text-bbl-muted'
    }`;
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-2xl min-h-screen bg-bbl-bg text-bbl-text border-x border-bbl-border animate-pulse">
        <div className="h-24 w-full bg-bbl-text/5" />
        <div className="px-3">
          <div className="-mt-10 h-20 w-20 rounded-full border-[3px] border-bbl-bg bg-bbl-text/10" />
          <div className="mt-3 h-4 w-40 rounded bg-bbl-text/5" />
          <div className="mt-2 h-3 w-24 rounded bg-bbl-text/5" />
          <div className="mt-3 h-3 w-full rounded bg-bbl-text/5" />
          <div className="mt-2 h-3 w-2/3 rounded bg-bbl-text/5" />
        </div>
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="mx-auto max-w-2xl min-h-screen bg-bbl-bg text-bbl-text border-x border-bbl-border p-8 text-center">
        <h1 className="text-lg font-bold leading-tight">Profile not found</h1>
        <p className="mt-2 text-sm text-bbl-muted">{error || 'This profile does not exist.'}</p>
        <Link href="/community" className="mt-4 inline-block rounded-full bg-bbl-accent px-6 py-3 text-sm font-semibold text-white">
          Back to community
        </Link>
      </div>
    );
  }

  const isOwnProfile = currentUserId === profile.id;
  const displayName = profile.display_name || profile.username;

  if (!isOwnProfile && blockState !== 'none') {
    return (
      <div className="mx-auto min-h-screen max-w-2xl border-x border-bbl-border bg-bbl-bg text-bbl-text">
        <div className="sticky top-0 z-30 flex h-12 items-center gap-2 bg-bbl-bg/95 px-2 backdrop-blur-md">
          <Link href="/community" aria-label="Back" className="flex h-11 w-11 items-center justify-center rounded-full active:bg-bbl-text/5">←</Link>
          <span className="text-[17px] font-bold">{displayName}</span>
        </div>
        <div className="px-6 py-16 text-center">
          <p className="text-lg font-bold">
            {blockState === 'iBlocked' ? 'You blocked @' + profile.username : '@' + profile.username + ' blocked you'}
          </p>
          <p className="mt-2 text-sm text-bbl-muted">
            {blockState === 'iBlocked' ? 'You cannot see their posts, and they cannot message, follow or reply to you.' : 'You cannot view their posts or follow them.'}
          </p>
          {blockState === 'iBlocked' ? (
            <button type="button" onClick={() => void unblockProfile()} className="mt-6 h-10 rounded-full border border-bbl-border px-6 text-sm font-bold active:scale-95">
              Unblock
            </button>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl min-h-screen bg-bbl-bg text-bbl-text border-x border-bbl-border">
      <div className="sticky top-0 z-30 flex items-center gap-2 bg-bbl-bg/95 backdrop-blur-md px-2 h-12">
        <button onClick={() => router.back()} aria-label="Back" className="flex h-10 w-10 items-center justify-center rounded-full active:bg-bbl-text/5">
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div>
          <h1 className="text-base font-bold leading-tight">{displayName}</h1>
          <p className="text-xs text-bbl-muted">{posts.filter((p) => !(p as any).__repost).length} posts</p>
        </div>
      </div>

      {editOpen && isOwnProfile && currentUserId && (
        <EditProfileModal
          profile={profile}
          userId={currentUserId}
          supabase={supabase}
          onClose={() => setEditOpen(false)}
          onSaved={(updated) => setProfile(updated)}
        />
      )}

      <div className="h-32 w-full bg-gradient-to-r from-bbl-accent to-bbl-accent/60 relative" style={profile.cover_url ? { backgroundImage: `url(${profile.cover_url})`, backgroundSize: 'cover', backgroundPosition: 'center' } : undefined}>
        <div className="absolute -bottom-10 left-3">
          <div className="h-20 w-20 rounded-full border-[3px] border-bbl-bg bg-bbl-surface overflow-hidden">
            {profile.avatar_url ? (
              <img src={profile.avatar_url} alt="Avatar" className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full w-full items-center justify-center bg-bbl-accent text-2xl font-bold text-white">
                {(displayName || 'U').charAt(0).toUpperCase()}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="flex justify-end px-3 py-2">
        {isOwnProfile ? (
          <div className="w-full">
            <div className="flex justify-end pl-[88px]">
              <button
                onClick={() => setEditOpen(true)}
                className="flex h-9 items-center rounded-full border border-bbl-border px-4 text-[13px] font-semibold active:bg-bbl-text/5"
              >
                Edit Profile
              </button>
            </div>
            <div className="mt-2 flex gap-2">
              {!(profile as any).verified && (
                <Link
                  href="/get-verified"
                  className="flex h-9 flex-1 items-center justify-center rounded-full bg-bbl-accent text-[13px] font-semibold text-white transition active:scale-95"
                >
                  Get Verified
                </Link>
              )}
              <Link
                href="/promote"
                className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-full border border-bbl-border text-sm font-semibold transition active:scale-95"
              >
                <Megaphone className="h-4 w-4" />
                Promote
              </Link>
            </div>
          </div>
        ) : currentUserId ? (
          <div className="relative flex items-center gap-2">
            <Link href={'/chat?to=' + profile.id} aria-label="Message" className="flex h-9 w-9 items-center justify-center rounded-full border border-bbl-border active:bg-bbl-text/5">
              <MessageCircle className="h-4 w-4" />
            </Link>
            <button type="button" aria-label="More" onClick={() => setProfileMenu((v) => !v)} className="flex h-9 w-9 items-center justify-center rounded-full border border-bbl-border active:bg-bbl-text/5">
              <MoreHorizontal className="h-4 w-4" />
            </button>
            {profileMenu && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setProfileMenu(false)} />
                <div className="absolute right-0 top-11 z-50 w-48 overflow-hidden rounded-2xl border border-bbl-border bg-bbl-surface shadow-2xl">
                  <button type="button" onClick={() => void shareProfile()} className="flex min-h-[44px] w-full items-center px-4 text-left text-sm active:bg-bbl-text/5">Share profile</button>
                  <button type="button" onClick={() => void hideProfile('mute')} className="flex min-h-[44px] w-full items-center px-4 text-left text-sm active:bg-bbl-text/5">Mute @{profile.username}</button>
                  <button type="button" onClick={() => void hideProfile('block')} className="flex min-h-[44px] w-full items-center px-4 text-left text-sm text-bbl-like active:bg-bbl-text/5">Block @{profile.username}</button>
                </div>
              </>
            )}
          <button
            onClick={handleFollow}
            disabled={followLoading}
            className={`h-9 rounded-full px-4 text-[13px] font-semibold transition active:scale-95 disabled:opacity-50 ${
              isFollowing
                ? 'border border-bbl-border text-bbl-text'
                : 'bg-bbl-accent text-white'
            }`}
          >
            {followLoading ? 'Please wait...' : isFollowing ? 'Following' : 'Follow'}
          </button>
          </div>
        ) : null}
      {toast ? <div className="fixed bottom-24 left-1/2 z-[80] -translate-x-1/2 rounded-full bg-bbl-text px-4 py-2 text-sm font-semibold text-bbl-bg">{toast}</div> : null}
      </div>

      <div className="px-3 pb-2">
        <h2 className="text-lg font-bold">{displayName}</h2>
        <p className="text-bbl-muted text-[13px] mb-1.5">@{profile.username}</p>

        {profile.bio && (
          <p className="text-[14px] text-bbl-text mb-2 whitespace-pre-wrap">{profile.bio}</p>
        )}

        <div className="flex items-center gap-3 text-[12px] text-bbl-muted mb-2 flex-wrap">
          {profile.location && (<div className="flex items-center gap-1"><MapPin className="h-4 w-4" /> {profile.location}</div>)}
          {profile.website && (<a href={profile.website} target="_blank" rel="noopener noreferrer nofollow" onClick={(e) => e.stopPropagation()} className="flex items-center gap-1 text-bbl-accent hover:underline min-w-0"><LinkIcon className="h-4 w-4 shrink-0" /> <span className="truncate">{profile.website.replace(/^https?:\/\//i, '').replace(/\/$/, '')}</span></a>)}
          
          {(profile as any).created_at && (<div className="flex items-center gap-1"><Calendar className="h-4 w-4" /> Joined {new Date((profile as any).created_at).toLocaleDateString("en-US", { month: "long", year: "numeric" })}</div>)}
        </div>

        <div className="flex gap-4 text-sm">
          <Link href={`/users/${profile.username}/following`} className="">
            <span className="font-bold text-bbl-text">{followingCount}</span> <span className="text-bbl-muted">Following</span>
          </Link>
          <Link href={`/users/${profile.username}/followers`} className="">
            <span className="font-bold text-bbl-text">{followersCount}</span> <span className="text-bbl-muted">Followers</span>
          </Link>
        </div>

        {error ? <p className="mt-3 text-sm text-bbl-like">{error}</p> : null}
      </div>

      <div className="sticky top-12 z-20 flex border-b border-bbl-border bg-bbl-bg/95 backdrop-blur-md mt-2">
        <button onClick={() => setActiveTab('posts')} className={tabButtonClass('posts')}>Posts</button>
        <button onClick={() => setActiveTab('replies')} className={tabButtonClass('replies')}>Replies</button>
        <button onClick={() => setActiveTab('likes')} className={tabButtonClass('likes')}>Likes</button>
        {isOwnProfile && <button onClick={() => setActiveTab('bookmarks')} className={tabButtonClass('bookmarks')}>Bookmarks</button>}
      </div>

      <div className="divide-y divide-bbl-border">
        {activeTab === 'posts' && (
          loadingPosts && posts.length === 0 ? (
            <div className="flex justify-center py-10">
              <div className="h-6 w-6 animate-spin rounded-full border-2 border-bbl-accent border-t-transparent" />
            </div>
          ) : posts.length === 0 ? (
            <EmptyState
              icon={<FileText className="h-7 w-7" />}
              title="No posts yet"
              description="This user hasn't posted anything yet."
            />
          ) : (
            orderPinned(posts, pinnedId).map((post) => (
              <div key={(post as any).__key ?? post.id}>
                {post.id === pinnedId && (
                  <div className="flex items-center gap-1.5 px-3 pt-2 text-[11px] font-semibold text-bbl-muted">
                    <Pin className="h-3 w-3" /> Pinned
                  </div>
                )}
                <PostCard
                key={post.id}
                post={post}
                supabase={supabase}
                currentUserId={currentUserId}
                fetchPosts={() => fetchUserPosts(profile.id, currentUserId)}
                quotedPost={(post as any).__quoted ?? null}
                repostedByLabel={(post as any).__repost ? (profile as any) : null}
              />
              </div>
            ))
          )
        )}

        {activeTab === 'replies' && (
          loadingReplies ? (
            <div className="p-8 text-center text-bbl-muted text-sm">Loading replies...</div>
          ) : replies.length === 0 ? (
            <div className="p-8 text-center text-bbl-muted">No replies yet.</div>
          ) : (
            replies.map((r) => (
              <CommentCard key={r.id} comment={r} supabase={supabase} currentUserId={currentUserId} />
            ))
          )
        )}

        {activeTab === 'likes' && (
          loadingLikes ? (
            <div className="p-8 text-center text-bbl-muted text-sm">Loading likes...</div>
          ) : likedPosts.length === 0 ? (
            <div className="p-8 text-center text-bbl-muted">No liked posts yet.</div>
          ) : (
            likedPosts.map((post) => (
              <PostCard
                key={post.id}
                post={post}
                supabase={supabase}
                currentUserId={currentUserId}
                fetchPosts={() => fetchLikedPosts(profile.id, currentUserId)}
                quotedPost={quotedMapLikes[post.id] ?? null}
              />
            ))
          )
        )}

        {activeTab === 'bookmarks' && (
          loadingBookmarks ? (
            <div className="p-8 text-center text-bbl-muted text-sm">Loading bookmarks...</div>
          ) : bookmarkedPosts.length === 0 ? (
            <div className="p-8 text-center text-bbl-muted">No bookmarks yet.</div>
          ) : (
            bookmarkedPosts.map((post) => (
              <PostCard
                key={post.id}
                post={post}
                supabase={supabase}
                currentUserId={currentUserId}
                fetchPosts={() => fetchBookmarkedPosts(profile.id, currentUserId)}
                quotedPost={quotedMapBookmarks[post.id] ?? null}
                initialBookmarked={true}
              />
            ))
          )
        )}
      </div>
    </div>
  );
}
