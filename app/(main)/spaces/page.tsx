'use client';

import { useEffect, useState } from 'react';
import { getSupabaseClient } from '@/lib/supabaseClient';
import { notify } from '@/lib/notify';

type Space = { id: string; title: string };

// The room itself lives in SpaceCenter, so it keeps playing while you move around.
const open = (s: Space) => window.dispatchEvent(new CustomEvent('bbs-space', { detail: s }));

export default function SpacesPage() {
  const supabase = getSupabaseClient();
  const [spaces, setSpaces] = useState<Space[]>([]);
  const [title, setTitle] = useState('');

  async function load() {
    const since = new Date(Date.now() - 4 * 3600_000).toISOString();
    const { data } = await supabase.from('spaces').select('id, title, created_at').is('ended_at', null).gte('created_at', since).order('created_at', { ascending: false }).limit(20);
    // Hide spaces with nobody inside. One that just started is kept while the host connects.
    const { data: auth } = await supabase.auth.getSession();
    const checked = await Promise.all(
      ((data ?? []) as (Space & { created_at: string })[]).map(async (s) => {
        if (Date.now() - Date.parse(s.created_at) < 60_000) return s;
        const res = await fetch('/api/livekit', {
          method: 'POST',
          headers: { Authorization: `Bearer ${auth.session?.access_token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ spaceId: s.id, action: 'peek' }),
        }).catch(() => null);
        if (!res?.ok) return s;
        return (await res.json()).count > 0 ? s : null;
      }),
    );
    setSpaces(checked.filter((s): s is Space & { created_at: string } => s !== null));
  }

  useEffect(() => {
    void load();
    const reload = () => void load();
    window.addEventListener('bbs-spaces-changed', reload);
    // A shared link opens its space directly.
    const id = new URLSearchParams(window.location.search).get('s');
    if (id)
      void supabase.from('spaces').select('id, title').eq('id', id).is('ended_at', null).maybeSingle()
        .then(({ data }: { data: Space | null }) => data && open(data));
    return () => window.removeEventListener('bbs-spaces-changed', reload);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    const { data, error } = await supabase.from('spaces').insert({ title: title.trim() }).select('id, title').single();
    if (error || !data) return notify("Couldn't start the space");
    setTitle('');
    void load();
    open(data as Space);
  }

  return (
    <div className="min-h-screen bg-bbl-bg p-4 pb-24 text-bbl-text">
      <h1 className="text-xl font-bold">Spaces</h1>
      <form onSubmit={create} className="mt-3 flex gap-2">
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} placeholder="What do you want to talk about?" className="min-w-0 flex-1 rounded-full border border-bbl-border bg-bbl-surface px-4 py-2 outline-none" />
        <button className="rounded-full bg-bbl-accent px-4 font-bold text-black">Start</button>
      </form>
      {spaces.map((s) => (
        <button key={s.id} type="button" onClick={() => open(s)} className="mt-3 block w-full rounded-2xl border border-bbl-border bg-bbl-surface p-4 text-left font-semibold">
          🔴 {s.title}
        </button>
      ))}
    </div>
  );
}
