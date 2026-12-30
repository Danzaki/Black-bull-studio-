'use client';

import SpaceCenter from '@/components/spaces/SpaceCenter';
import CallCenter from '@/components/chat/CallCenter';
import React, { useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getSupabaseClient } from '@/lib/supabaseClient';
import { useAuth } from '@/context/AuthContext';
import BlackBullLogo from '@/components/icons/BlackBullLogo';
import OfflineSync from '@/components/OfflineSync';
import TrendingList from '@/components/explore/TrendingList';
import AIHeaderButton from '@/components/ai/AIHeaderButton';
import { Home, Bell, MessageSquare, Compass, Plus, Activity, Sparkles, Search, TrendingUp } from 'lucide-react';

const NAV = [
  { label: 'Home', href: '/community', icon: Home },
  { label: 'Stocks', href: '/stocks', icon: TrendingUp },
  { label: 'Post', href: '/create-post', icon: Plus, create: true },
  { label: 'Spaces', href: '/spaces', icon: Activity },
  { label: 'Terminal', href: '/terminal', icon: Activity },
  { label: 'Studio', href: '/studio', icon: Sparkles },
];

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { userId, profile } = useAuth();
  const queryClient = useQueryClient();
  const prevPathRef = useRef(pathname);

  const { data: unread = 0 } = useQuery({
    queryKey: ['unread', userId],
    enabled: !!userId,
    staleTime: 30_000,
    refetchInterval: 60_000,
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { count } = await supabase
        .from('notifications')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', userId)
        .eq('read', false);
      return count ?? 0;
    },
  });

  const { data: unreadDm = 0 } = useQuery({
    queryKey: ['unread-dm', userId],
    enabled: !!userId,
    staleTime: 30_000,
    refetchInterval: 60_000,
    queryFn: async () => {
      const supabase = getSupabaseClient();
      const { count } = await supabase
        .from('direct_messages')
        .select('*', { count: 'exact', head: true })
        .eq('receiver_id', userId)
        .eq('read', false);
      return count ?? 0;
    },
  });

  useEffect(() => {
    if (!userId) return;
    const supabase = getSupabaseClient();
    const channel = supabase
      .channel('shell-unread-dm')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'direct_messages', filter: 'receiver_id=eq.' + userId },
        () => {
          void queryClient.invalidateQueries({ queryKey: ['unread-dm', userId] });
        }
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [userId, queryClient]);

  useEffect(() => {
    if (!userId) return;
    const supabase = getSupabaseClient();
    const channel = supabase
      .channel('shell-unread')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'notifications', filter: 'user_id=eq.' + userId },
        () => {
          void queryClient.invalidateQueries({ queryKey: ['unread', userId] });
        }
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [userId, queryClient]);

  useEffect(() => {
    const prev = prevPathRef.current;
    prevPathRef.current = pathname;
    if (prev !== pathname && prev.startsWith('/chat')) {
      void queryClient.invalidateQueries({ queryKey: ['unread-dm', userId] });
    }
    if (prev !== pathname && prev.startsWith('/notifications')) {
      void queryClient.invalidateQueries({ queryKey: ['unread', userId] });
    }
  }, [pathname, userId, queryClient]);

  useEffect(() => {
    const root = document.documentElement;
    if (pathname !== '/community') { root.removeAttribute('data-bb-hide'); return; }
    let last = window.scrollY;
    let acc = 0;
    let ticking = false;
    const update = () => {
      ticking = false;
      const y = Math.max(0, window.scrollY);
      const dy = y - last;
      last = y;
      if (y < 10) { root.removeAttribute('data-bb-hide'); acc = 0; return; }
      if ((dy > 0) !== (acc > 0)) acc = 0;
      acc += dy;
      const el = document.activeElement;
      if (el && /^(INPUT|TEXTAREA)$/.test(el.tagName)) return;
      if (acc > 24) root.setAttribute('data-bb-hide', '1');
      else if (acc < -12) root.removeAttribute('data-bb-hide');
    };
    const onScroll = () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => { window.removeEventListener('scroll', onScroll); root.removeAttribute('data-bb-hide'); };
  }, [pathname]);

  return (
    <div className="min-h-screen w-full bg-bbl-bg text-bbl-text flex flex-col [color-scheme:light]">
      <CallCenter />
      <SpaceCenter />
      <OfflineSync />
      <header className="bb-hide-up sticky top-0 z-50 flex h-12 items-center justify-between border-b border-bbl-border bg-bbl-bg/80 px-3 backdrop-blur-xl backdrop-saturate-150">
        <Link href="/menu" aria-label="Menu" className="flex h-10 w-10 items-center justify-center active:scale-90 transition-transform">
          {profile?.avatar_url ? (
            <img src={profile.avatar_url} alt="" className="h-8 w-8 rounded-full object-cover" />
          ) : (
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-bbl-accent text-sm font-bold text-white">
              {profile?.display_name ? profile.display_name[0].toUpperCase() : 'U'}
            </div>
          )}
        </Link>

        <Link href="/community" aria-label="Home" className="flex h-10 items-center">
          <BlackBullLogo className="h-6 w-auto text-bbl-accent" />
        </Link>

        <div className="flex items-center">
          <AIHeaderButton />
            <Link href="/search" aria-label="Search" className="flex h-10 w-10 items-center justify-center rounded-full active:bg-bbl-text/5">
            <Search className="h-5 w-5" />
          </Link>
          <Link href="/chat" aria-label="Chat" className="relative flex h-10 w-10 items-center justify-center rounded-full active:bg-bbl-text/5">
            <MessageSquare className="h-5 w-5" />
            {unreadDm > 0 && (
              <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-bbl-accent px-1 ring-2 ring-bbl-bg text-[10px] font-bold leading-none text-white">
                {unreadDm > 99 ? '99+' : unreadDm}
              </span>
            )}
          </Link>
          <Link href="/notifications" aria-label="Notifications" className="relative flex h-10 w-10 items-center justify-center rounded-full active:bg-bbl-text/5">
            <Bell className="h-5 w-5" />
            {unread > 0 && (
              <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-bbl-accent px-1 ring-2 ring-bbl-bg text-[10px] font-bold leading-none text-white">
                {unread > 99 ? '99+' : unread}
              </span>
            )}
          </Link>
        </div>
      </header>

      <div className="flex w-full flex-1 justify-center md:gap-4">
        <aside className="desktop-rail hidden w-[220px] shrink-0 md:block">
          <div className="sticky top-14 space-y-1 p-2">
            {NAV.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href || pathname.startsWith(item.href + '/');
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={'flex h-12 items-center gap-3 rounded-full px-4 text-[17px] transition-colors hover:bg-bbl-text/5 ' + (item.create ? 'bg-bbl-accent font-bold text-white hover:bg-bbl-accent/90' : active ? 'font-bold text-bbl-text' : 'text-bbl-text')}
                >
                  <Icon className={'h-6 w-6 ' + (!item.create && active ? 'text-bbl-accent' : '')} strokeWidth={active || item.create ? 2.6 : 1.9} />
                  {item.label}
                </Link>
              );
            })}
          </div>
        </aside>
        <main className="min-w-0 flex-1 pb-20 md:w-[600px] md:flex-none md:border-x md:border-bbl-border md:pb-0">{children}</main>
        <aside className="hidden w-[300px] shrink-0 xl:block">
          <div className="sticky top-14 p-2">
            <p className="px-2 pb-1 text-[17px] font-bold">Trending</p>
            <TrendingList limit={5} hideWhenEmpty />
          </div>
        </aside>
      </div>

      <nav className="fixed bottom-0 left-0 right-0 z-50 md:hidden border-t border-bbl-border bg-bbl-bg pb-[env(safe-area-inset-bottom)] backdrop-blur-xl backdrop-saturate-150">
        <div className="mx-auto flex max-w-md items-center">
          {NAV.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(item.href + '/');
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-label={item.label}
                className="relative flex h-14 flex-1 flex-col items-center justify-center gap-0.5 transition-transform active:scale-90"
              >
                {item.create ? (
                  <>
                    <span className="flex h-8 w-11 items-center justify-center rounded-xl bg-bbl-accent text-white">
                    <Icon className="h-5 w-5" strokeWidth={2.6} />
                  </span>
                    <span className="text-[11px] font-semibold text-bbl-muted">{item.label}</span>
                  </>
                ) : (
                  <>
                    <Icon className={'h-6 w-6 transition-colors ' + (active ? 'text-bbl-accent' : 'text-bbl-muted')} strokeWidth={active ? 2.6 : 1.9} />
                    <span data-k="nav-label" className={'text-[11px] font-semibold ' + (active ? 'text-bbl-accent' : 'text-bbl-muted')}>{item.label}</span>
                    {active && <span className="absolute bottom-1.5 h-1 w-1 rounded-full bg-bbl-accent" />}
                  </>
                )}
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
