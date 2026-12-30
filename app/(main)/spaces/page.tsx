'use client';

import { useEffect, useRef, useState } from 'react';
import { Room, RoomEvent, Track, type Participant, type RemoteTrack } from 'livekit-client';
import { Hand, Mic, MicOff } from 'lucide-react';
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
    return () => void roomRef.current?.disconnect();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function leave() {
    void roomRef.current?.disconnect();
    roomRef.current = null;
    setSpace(null);
    void load();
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
    room.on(RoomEvent.Disconnected, () => {
      if (roomRef.current === room) leave();
    });
    try {
      const res = await api({ spaceId: s.id });
      if (!res.ok) throw new Error('token');
      const { url, token, isHost: host } = await res.json();
      await room.connect(url, token);
      if (roomRef.current !== room) return void room.disconnect();
      setIsHost(host);
      setSpace(s);
      if (host) await room.localParticipant.setMicrophoneEnabled(true).catch(() => notify('Allow microphone access'));
      refresh();
    } catch {
      notify("Couldn't join the space");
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

  async function manage(action: 'speak' | 'listen' | 'end', identity?: string) {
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
        <div className="fixed inset-0 z-[60] flex flex-col bg-bbl-bg">
          <div className="flex items-center justify-between border-b border-bbl-border p-4">
            <h2 className="truncate font-bold">{space.title}</h2>
            <button type="button" onClick={() => (isHost ? void manage('end') : leave())} className="rounded-full bg-red-600 px-4 py-1.5 text-sm font-bold text-white">
              {isHost ? 'End' : 'Leave'}
            </button>
          </div>
          {blocked && (
            <button type="button" onClick={() => void room?.startAudio()} className="bg-bbl-accent p-2 font-bold text-black">Tap to hear</button>
          )}
          <div className="grid flex-1 grid-cols-3 content-start gap-4 overflow-y-auto p-4">
            {people.map((p) => (
              <div key={p.identity} className="flex flex-col items-center gap-1 text-center text-xs">
                <div className={'flex h-16 w-16 items-center justify-center rounded-full bg-bbl-surface text-xl font-bold ring-2 ' + (p.isSpeaking ? 'ring-bbl-accent' : 'ring-transparent')}>
                  {(p.name || '?')[0].toUpperCase()}
                </div>
                <span className="w-full truncate">{p.name}{p.attributes?.hand === '1' ? ' ✋' : ''}</span>
                <span className="text-bbl-muted">{p.permissions?.canPublish ? 'Speaker' : 'Listener'}</span>
                {isHost && p !== me && (
                  <button type="button" onClick={() => void manage(p.permissions?.canPublish ? 'listen' : 'speak', p.identity)} className="rounded-full border border-bbl-border px-2 py-0.5">
                    {p.permissions?.canPublish ? 'Remove mic' : 'Let speak'}
                  </button>
                )}
              </div>
            ))}
          </div>
          <div className="flex justify-center border-t border-bbl-border p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
            {canSpeak ? (
              <button type="button" aria-label="Mute or unmute" onClick={() => void me?.setMicrophoneEnabled(!me.isMicrophoneEnabled).catch(() => notify('Allow microphone access'))} className="flex h-14 w-14 items-center justify-center rounded-full bg-bbl-accent text-black">
                {me?.isMicrophoneEnabled ? <Mic /> : <MicOff />}
              </button>
            ) : (
              <button type="button" onClick={() => void me?.setAttributes({ hand: handUp ? '' : '1' })} className="flex items-center gap-2 rounded-full border border-bbl-border px-5 py-3 font-bold">
                <Hand className="h-5 w-5" /> {handUp ? 'Lower hand' : 'Raise hand'}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
