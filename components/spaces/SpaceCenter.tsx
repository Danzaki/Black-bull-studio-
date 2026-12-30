'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Room, RoomEvent, Track, type Participant, type RemoteTrack } from 'livekit-client';
import { AudioLines, ChevronDown, Heart, Mic, MicOff, Share2 } from 'lucide-react';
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

export default function SpaceCenter() {
  const supabase = getSupabaseClient();
  const pathname = usePathname();
  const [live, setLive] = useState<Space | null>(null);
  const [mini, setMini] = useState(false);
  const [preview, setPreview] = useState<{ count: number; faces: { name: string; avatar: string }[] }>({ count: 0, faces: [] });
  const [space, setSpace] = useState<Space | null>(null);
  const [isHost, setIsHost] = useState(false);
  const [hostId, setHostId] = useState('');
  const [hearts, setHearts] = useState<number[]>([]);
  const [blocked, setBlocked] = useState(false);
  const [, setTick] = useState(0);
  const roomRef = useRef<Room | null>(null);
  const sounds = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onJoin = (e: Event) => void join((e as CustomEvent<Space>).detail);
    window.addEventListener('bbs-space', onJoin);
    return () => {
      window.removeEventListener('bbs-space', onJoin);
      void roomRef.current?.disconnect();
      roomRef.current = null;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Show what is live on Home. Spaces with nobody inside are skipped.
  useEffect(() => {
    if (pathname !== '/community' || space) return;
    let off = false;
    async function check() {
      const since = new Date(Date.now() - 4 * 3600_000).toISOString();
      const { data } = await supabase.from('spaces').select('id, title').is('ended_at', null).gte('created_at', since)
        .order('created_at', { ascending: false }).limit(5);
      for (const s of (data ?? []) as Space[]) {
        const res = await api({ spaceId: s.id, action: 'peek' }).catch(() => null);
        if (!res?.ok) continue;
        const info = await res.json();
        if (off) return;
        if (info.count > 0) {
          setPreview(info);
          setLive(s);
          return;
        }
      }
      if (!off) setLive(null);
    }
    setLive(null);
    void check();
    const t = setInterval(() => void check(), 30000);
    return () => {
      off = true;
      clearInterval(t);
    };
  }, [pathname, space]); // eslint-disable-line react-hooks/exhaustive-deps

  function leave() {
    void roomRef.current?.disconnect();
    roomRef.current = null;
    setSpace(null);
    window.dispatchEvent(new Event('bbs-spaces-changed'));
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
    setMini(false);
    if (roomRef.current) return;
    const room = new Room();
    roomRef.current = room;
    setIsHost(false);
    setHostId('');
    setSpace(s);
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
      if (host) await room.localParticipant.setMicrophoneEnabled(true).catch(() => notify('Allow microphone access'));
      refresh();
    } catch (err) {
      notify("Couldn't join: " + (err as Error).message);
      if (roomRef.current === room) leave();
    }
  }

  const room = roomRef.current;
  const me = room?.localParticipant;
  const people: Participant[] = room && me ? [me, ...Array.from(room.remoteParticipants.values())].filter((p) => p.identity) : [];
  const canSpeak = !!me?.permissions?.canPublish;
  const handUp = me?.attributes?.hand === '1';

  async function manage(action: 'speak' | 'listen' | 'remove' | 'end', identity?: string) {
    if (!space) return;
    const res = await api({ spaceId: space.id, action, identity });
    if (!res.ok) notify('Action failed');
    else if (action === 'end') leave();
  }

  return (
    <>
      <div ref={sounds} />
      {(space ? mini : live && pathname === '/community') && (
        <div className={'fixed inset-x-3 z-[55] flex items-center gap-3 rounded-full bg-violet-950 py-1.5 pl-2 pr-4 text-white shadow-lg ' + (pathname === '/community' ? 'bb-hide-up top-[5.9rem]' : 'bottom-[calc(4rem+env(safe-area-inset-bottom))]')}>
          <button type="button" onClick={() => (space ? setMini(false) : live && void join(live))} className="flex min-w-0 flex-1 items-center gap-3 text-left">
            <span className="flex shrink-0 -space-x-4">
              {(space ? [...people].sort((a, b) => Number(b.joinedAt ?? 0) - Number(a.joinedAt ?? 0)).slice(0, 5).map((p) => ({ name: p.name || '?', avatar: p.metadata || '' })) : preview.faces).map((a, n) => (
                <span key={n} className="relative flex h-9 w-9 items-center justify-center overflow-hidden rounded-full bg-zinc-800 text-sm font-bold ring-2 ring-violet-500">
                  {(a.name || '?')[0]?.toUpperCase()}
                  {a.avatar && <img src={a.avatar} alt="" className="absolute inset-0 h-full w-full object-cover" />}
                </span>
              ))}
            </span>
            <span className="min-w-0 flex-1 truncate font-semibold">
              {space ? `${people.length > 5 ? `+${people.length - 5} · ` : ''}${space.title}` : `${preview.count > 5 ? `+${preview.count - 5} · ` : ''}${live?.title}`}
            </span>
            {!(space && canSpeak) && <AudioLines className="h-5 w-5 shrink-0 animate-pulse text-violet-300" />}
          </button>
          {space && canSpeak && (
            <button type="button" aria-label="Mute or unmute" onClick={() => void me?.setMicrophoneEnabled(!me.isMicrophoneEnabled).catch(() => notify('Allow microphone access'))}>
              {me?.isMicrophoneEnabled ? <Mic className="h-5 w-5" /> : <MicOff className="h-5 w-5 text-red-500" />}
            </button>
          )}
          {space && <button type="button" onClick={leave} className="font-bold text-red-400">Leave</button>}
        </div>
      )}
      {space && !mini && (
        <div className="fixed inset-0 z-[60] flex flex-col bg-black text-white">
          <div className="flex items-center justify-end gap-4 px-5 pt-4">
            <button type="button" aria-label="Minimize" onClick={() => setMini(true)} className="mr-auto"><ChevronDown className="h-6 w-6" /></button>
            <button type="button" aria-label="Share" onClick={() => void share()}><Share2 className="h-5 w-5" /></button>
            {isHost && <button type="button" onClick={() => void manage('end')} className="font-bold text-red-500">End</button>}
            <button type="button" onClick={leave} className="font-bold text-red-500">Leave</button>
          </div>
          <div className="px-5 py-3">
            <p className="text-xs font-bold text-violet-400">{people.length ? `LIVE · ${people.filter((p) => !p.permissions?.canPublish).length} listening` : 'Connecting…'}</p>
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
    </>
  );
}
