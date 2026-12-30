'use client';

import { useEffect, useRef, useState } from 'react';
import { Room, RoomEvent, Track, type Participant, type RemoteTrack } from 'livekit-client';
import { Heart, Mic, MicOff, Share2 } from 'lucide-react';
import { getSupabaseClient } from '@/lib/supabaseClient';
import { notify } from '@/lib/notify';

type Space = { id: string; title: string };

async function api(body: object) {
  const { data } = await getSupabaseClient().auth.getSession();
  return fetch('/api/livekit', {
    method: 'POST',
    headers: { Authorization: `Bearer ${data.session?.access_token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

export default function SpacesPage() {
  const supabase = getSupabaseClient();
  const [spaces, setSpaces] = useState<Space[]>([]);
  const [title, setTitle] = useState('');
  const [space, setSpace] = useState<Space | null>(null);
  const [isHost, setIsHost] = useState(false);
  const [hostId, setHostId] = useState('');
  const [hearts, setHearts] = useState<number[]>([]);
  const [blocked, setBlocked] = useState(false);
  const [, setTick] = useState(0);
  const roomRef = useRef<Room | null>(null);
  const sounds = useRef<HTMLDivElement>(null);

  async function load() {
    const since = new Date(Date.now() - 4 * 3600_000).toISOString();
    const { data } = await supabase.from('spaces').select('id, title').is('ended_at', null).gte('created_at', since).order('created_at', { ascending: false });
    setSpaces((data ?? []) as Space[]);
  }

  useEffect(() => {
    void load();
    // A shared link opens its space directly.
    const id = new URLSearchParams(window.location.search).get('s');
    if (id)
      void supabase.from('spaces').select('id, title').eq('id', id).is('ended_at', null).maybeSingle()
        .then(({ data }: { data: Space | null }) => data && join(data));
    return () => void roomRef.current?.disconnect();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function leave() {
    void roomRef.current?.disconnect();
    roomRef.current = null;
    setSpace(null);
    void load();
  }

  function heart() {
    const id = Date.now() + Math.random();
    setHearts((h) => [...h.slice(-8), id]);
    setTimeout(() => setHearts((h) => h.filter((x) => x !== id)), 1500);
  }

  async function share() {
    const url = `${window.location.origin}/spaces?s=${space?.id}`;
    try {
      if (navigator.share) await navigator.share({ title: space?.title, url });
      else {
        await navigator.clipboard.writeText(url);
        notify('Link copied');
      }
    } catch {}
  }

  async function join(s: Space) {
    if (roomRef.current) return;
    const room = new Room();
    roomRef.current = room;
    const refresh = () => setTick((n) => n + 1);
    [
      RoomEvent.ParticipantConnected, RoomEvent.ParticipantDisconnected, RoomEvent.ActiveSpeakersChanged,
      RoomEvent.ParticipantAttributesChanged, RoomEvent.ParticipantPermissionsChanged,
      RoomEvent.TrackMuted, RoomEvent.TrackUnmuted, RoomEvent.LocalTrackPublished, RoomEvent.LocalTrackUnpublished,
    ].forEach((e) => room.on(e as any, refresh));
    room.on(RoomEvent.TrackSubscribed, (track: RemoteTrack) => {
      if (track.kind === Track.Kind.Audio) sounds.current?.appendChild(track.attach());
    });
    room.on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack) => track.detach().forEach((el) => el.remove()));
    room.on(RoomEvent.AudioPlaybackStatusChanged, () => setBlocked(!room.canPlaybackAudio));
    room.on(RoomEvent.DataReceived, () => heart());
    room.on(RoomEvent.Disconnected, () => {
      if (roomRef.current === room) leave();
    });
    try {
      const res = await api({ spaceId: s.id });
      if (!res.ok) throw new Error('server ' + res.status);
      const { url, token, isHost: host, hostId: owner } = await res.json();
      await room.connect(url, token);
      if (roomRef.current !== room) return void room.disconnect();
      setIsHost(host);
      setHostId(owner);
      setSpace(s);
      if (host) await room.localParticipant.setMicrophoneEnabled(true).catch(() => notify('Allow microphone access'));
      refresh();
    } catch (err) {
      notify("Couldn't join: " + (err as Error).message);
      if (roomRef.current === room) leave();
    }
  }

  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    const { data, error } = await supabase.from('spaces').insert({ title: title.trim() }).select('id, title').single();
    if (error || !data) return notify("Couldn't start the space");
    setTitle('');
    void join(data as Space);
  }

  const room = roomRef.current;
  const me = room?.localParticipant;
  const people: Participant[] = room && me ? [me, ...Array.from(room.remoteParticipants.values())] : [];
  const canSpeak = !!me?.permissions?.canPublish;
  const handUp = me?.attributes?.hand === '1';

  async function manage(action: 'speak' | 'listen' | 'remove' | 'end', identity?: string) {
    if (!space) return;
    const res = await api({ spaceId: space.id, action, identity });
    if (!res.ok) notify('Action failed');
    else if (action === 'end') leave();
  }

  return (
    <div className="min-h-screen bg-bbl-bg p-4 pb-24 text-bbl-text">
      <div ref={sounds} />
      <h1 className="text-xl font-bold">Spaces</h1>
      <form onSubmit={create} className="mt-3 flex gap-2">
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} placeholder="What do you want to talk about?" className="min-w-0 flex-1 rounded-full border border-bbl-border bg-bbl-surface px-4 py-2 outline-none" />
        <button className="rounded-full bg-bbl-accent px-4 font-bold text-black">Start</button>
      </form>
      {spaces.map((s) => (
        <button key={s.id} type="button" onClick={() => void join(s)} className="mt-3 block w-full rounded-2xl border border-bbl-border bg-bbl-surface p-4 text-left font-semibold">
          🔴 {s.title}
        </button>
      ))}

      {space && (
        <div className="fixed inset-0 z-[60] flex flex-col bg-black text-white">
          <div className="flex items-center justify-end gap-4 px-5 pt-4">
            <button type="button" aria-label="Share" onClick={() => void share()}><Share2 className="h-5 w-5" /></button>
            {isHost && <button type="button" onClick={() => void manage('end')} className="font-bold text-red-500">End</button>}
            <button type="button" onClick={leave} className="font-bold text-red-500">Leave</button>
          </div>
          <div className="px-5 py-3">
            <p className="text-xs font-bold text-violet-400">LIVE · {people.filter((p) => !p.permissions?.canPublish).length} listening</p>
            <h2 className="text-xl font-bold">{space.title}</h2>
          </div>
          {blocked && (
            <button type="button" onClick={() => void room?.startAudio()} className="bg-bbl-accent p-2 font-bold text-black">Tap to hear</button>
          )}
          <div className="grid flex-1 grid-cols-4 content-start gap-x-2 gap-y-5 overflow-y-auto px-3">
            {[...people]
              .sort((a, b) => Number(b.identity === hostId) - Number(a.identity === hostId) || Number(!!b.permissions?.canPublish) - Number(!!a.permissions?.canPublish))
              .map((p) => {
                const speaker = !!p.permissions?.canPublish;
                return (
                  <div key={p.identity} className="flex min-w-0 flex-col items-center text-center text-xs">
                    <div className={'relative flex h-16 w-16 items-center justify-center rounded-full bg-zinc-800 text-xl font-bold ring-2 ' + (p.isSpeaking ? 'ring-violet-500' : 'ring-transparent')}>
                      {(p.name || '?')[0].toUpperCase()}
                      {p.metadata && <img src={p.metadata} alt="" className="absolute inset-0 h-full w-full rounded-full object-cover" />}
                      {p.attributes?.hand === '1' && <span className="absolute -right-1 -top-1 text-lg">✋</span>}
                    </div>
                    <span className="mt-1 w-full truncate font-bold">{p.name}</span>
                    <span className="flex items-center gap-1 text-zinc-500">
                      {speaker && !p.isMicrophoneEnabled && <MicOff className="h-3 w-3 text-red-500" />}
                      {p.identity === hostId ? 'Host' : speaker ? 'Speaker' : 'Listener'}
                    </span>
                    {isHost && p !== me && (
                      <span className="mt-1 flex flex-col gap-1">
                        <button type="button" onClick={() => void manage(speaker ? 'listen' : 'speak', p.identity)} className="rounded-full border border-zinc-700 px-2">{speaker ? 'Remove mic' : 'Let speak'}</button>
                        <button type="button" onClick={() => window.confirm(`Remove ${p.name}?`) && void manage('remove', p.identity)} className="text-red-500">Remove</button>
                      </span>
                    )}
                  </div>
                );
              })}
          </div>
          <div className="pointer-events-none absolute bottom-28 right-6 flex flex-col-reverse">
            {hearts.map((h) => <span key={h} className="animate-bounce text-2xl">❤️</span>)}
          </div>
          <div className="flex items-center justify-between border-t border-zinc-800 px-8 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
            <div className="flex flex-col items-center gap-1">
              {canSpeak ? (
                <button type="button" aria-label="Mute or unmute" onClick={() => void me?.setMicrophoneEnabled(!me.isMicrophoneEnabled).catch(() => notify('Allow microphone access'))} className="flex h-14 w-14 items-center justify-center rounded-full border border-zinc-700">
                  {me?.isMicrophoneEnabled ? <Mic /> : <MicOff className="text-red-500" />}
                </button>
              ) : (
                <button type="button" aria-label="Request to speak" onClick={() => void me?.setAttributes({ hand: handUp ? '' : '1' })} className={'flex h-14 w-14 items-center justify-center rounded-full border ' + (handUp ? 'border-violet-500 text-violet-400' : 'border-zinc-700')}>
                  <Mic />
                </button>
              )}
              <span className="text-xs text-zinc-500">{canSpeak ? (me?.isMicrophoneEnabled ? 'Mic on' : 'Mic off') : handUp ? 'Requested' : 'Request'}</span>
            </div>
            <button type="button" aria-label="Send a heart" onClick={() => { heart(); void me?.publishData(new Uint8Array([1]), { reliable: false }); }}>
              <Heart className="h-7 w-7" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
