'use client';

import { useEffect, useRef, useState } from 'react';
import { Phone, PhoneOff } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { getSupabaseClient } from '@/lib/supabaseClient';
import { notify } from '@/lib/notify';

type Call = { id: string; peer: string; name: string; state: 'calling' | 'ringing' | 'connecting' | 'active' };

export function startCall(peer: string, name: string) {
  window.dispatchEvent(new CustomEvent('bbs-call', { detail: { peer, name } }));
}

// Wait for the network addresses so one message carries everything.
function gathered(pc: RTCPeerConnection) {
  return new Promise<void>((resolve) => {
    if (pc.iceGatheringState === 'complete') return resolve();
    pc.addEventListener('icegatheringstatechange', () => pc.iceGatheringState === 'complete' && resolve());
    setTimeout(resolve, 4000);
  });
}

// Falls back to STUN only if TURN can't be reached.
async function iceServers(): Promise<RTCIceServer[]> {
  const fallback = [{ urls: 'stun:stun.cloudflare.com:3478' }];
  try {
    const { data } = await getSupabaseClient().auth.getSession();
    const res = await fetch('/api/turn', {
      headers: { Authorization: `Bearer ${data.session?.access_token}` },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return fallback;
    const json = await res.json();
    const list: RTCIceServer[] = Array.isArray(json.iceServers) ? json.iceServers : [json.iceServers];
    // Browsers block port 53, which would only slow the call down.
    return list.map((s) => ({ ...s, urls: ([] as string[]).concat(s.urls).filter((u) => !u.includes(':53')) }));
  } catch {
    return fallback;
  }
}

export default function CallCenter() {
  const { userId } = useAuth();
  const supabase = getSupabaseClient();
  const [call, setCall] = useState<Call | null>(null);
  const current = useRef<Call | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const mic = useRef<MediaStream | null>(null);
  const offer = useRef('');
  const audio = useRef<HTMLAudioElement>(null);

  function update(c: Call | null) {
    current.current = c;
    setCall(c);
  }

  function cleanup() {
    pcRef.current?.close();
    pcRef.current = null;
    mic.current?.getTracks().forEach((t) => t.stop());
    mic.current = null;
    if (audio.current) audio.current.srcObject = null;
    update(null);
  }

  async function send(to: string, callId: string, type: 'offer' | 'answer' | 'end', sdp?: string) {
    const { error } = await supabase.from('call_signals').insert({ to_id: to, call_id: callId, type, sdp: sdp ?? null });
    if (error) console.error('Call signal error:', error.message);
    return !error;
  }

  function hangup() {
    const c = current.current;
    if (c) void send(c.peer, c.id, 'end');
    cleanup();
  }

  async function connect(c: Call) {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    if (current.current?.id !== c.id) {
      stream.getTracks().forEach((t) => t.stop());
      return null;
    }
    mic.current = stream;
    const servers = await iceServers();
    // The call may have ended while we were fetching.
    if ((current.current as Call | null)?.id !== c.id) return null;
    const pc = new RTCPeerConnection({ iceServers: servers });
    pcRef.current = pc;
    stream.getTracks().forEach((t) => pc.addTrack(t, stream));
    pc.ontrack = (e) => {
      if (audio.current) audio.current.srcObject = e.streams[0];
    };
    pc.onconnectionstatechange = () => {
      const now = current.current;
      if (now?.id !== c.id) return;
      if (pc.connectionState === 'connected') update({ ...now, state: 'active' });
      if (pc.connectionState === 'failed') {
        notify('Call could not connect on this network');
        hangup();
      }
    };
    return pc;
  }

  async function place(peer: string, name: string) {
    if (current.current || !userId) return;
    const c: Call = { id: crypto.randomUUID(), peer, name, state: 'calling' };
    update(c);
    try {
      const pc = await connect(c);
      if (!pc) return;
      await pc.setLocalDescription(await pc.createOffer());
      await gathered(pc);
      if ((current.current as Call | null)?.id !== c.id) return;
      if (!(await send(peer, c.id, 'offer', pc.localDescription!.sdp))) throw new Error('send');
    } catch {
      notify("Couldn't start the call");
      cleanup();
    }
  }

  async function answer() {
    const c = current.current;
    if (!c || c.state !== 'ringing') return;
    update({ ...c, state: 'connecting' });
    try {
      const pc = await connect(c);
      if (!pc) return;
      await pc.setRemoteDescription({ type: 'offer', sdp: offer.current });
      await pc.setLocalDescription(await pc.createAnswer());
      await gathered(pc);
      if (current.current?.id !== c.id) return;
      await send(c.peer, c.id, 'answer', pc.localDescription!.sdp);
    } catch {
      notify("Couldn't answer the call");
      hangup();
    }
  }

  useEffect(() => {
    if (!userId) return;
    const onStart = (e: Event) => {
      const { peer, name } = (e as CustomEvent<{ peer: string; name: string }>).detail;
      void place(peer, name);
    };
    window.addEventListener('bbs-call', onStart);
    const channel = supabase
      .channel(`calls:${userId}:${Math.random()}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'call_signals', filter: `to_id=eq.${userId}` },
        async ({ new: s }: { new: { from_id: string; call_id: string; type: string; sdp: string | null } }) => {
          const c = current.current;
          if (s.type === 'offer') {
            if (c) return void send(s.from_id, s.call_id, 'end');
            offer.current = s.sdp ?? '';
            const next: Call = { id: s.call_id, peer: s.from_id, name: 'Someone', state: 'ringing' };
            update(next);
            const { data } = await supabase.from('profiles').select('username, display_name').eq('id', s.from_id).maybeSingle();
            if (current.current?.id === next.id && data)
              update({ ...current.current!, name: data.display_name || data.username || 'Someone' });
          } else if (c?.id === s.call_id && c.peer === s.from_id) {
            if (s.type === 'end') cleanup();
            else if (s.sdp) void pcRef.current?.setRemoteDescription({ type: 'answer', sdp: s.sdp });
          }
        },
      )
      .subscribe();
    return () => {
      window.removeEventListener('bbs-call', onStart);
      void supabase.removeChannel(channel);
      cleanup();
    };
  }, [userId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Give up if nobody connects. A ringing device only closes itself.
  useEffect(() => {
    if (!call || call.state === 'active') return;
    const t = setTimeout(() => (current.current?.state === 'ringing' ? cleanup() : hangup()), 35000);
    return () => clearTimeout(t);
  }, [call?.id, call?.state]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (call?.state !== 'ringing') return;
    let ctx: AudioContext | null = null;
    try {
      ctx = new AudioContext();
    } catch {}
    const ring = () => {
      navigator.vibrate?.([600, 300, 600]);
      if (!ctx) return;
      const o = ctx.createOscillator();
      o.frequency.value = 480;
      o.connect(ctx.destination);
      o.start();
      o.stop(ctx.currentTime + 1);
    };
    ring();
    const t = setInterval(ring, 2500);
    return () => {
      clearInterval(t);
      navigator.vibrate?.(0);
      void ctx?.close();
    };
  }, [call?.state]);

  return (
    <>
      <audio ref={audio} autoPlay />
      {call && (
        <div className="fixed inset-0 z-[300] flex flex-col items-center justify-between bg-black py-24 text-white">
          <div className="text-center">
            <p className="text-2xl font-bold">{call.name}</p>
            <p className="mt-2 text-sm text-white/60">
              {{ calling: 'Calling…', ringing: 'Incoming voice call', connecting: 'Connecting…', active: 'On call' }[call.state]}
            </p>
          </div>
          <div className="flex gap-16">
            <button type="button" onClick={hangup} aria-label="End call" className="flex h-16 w-16 items-center justify-center rounded-full bg-red-600">
              <PhoneOff className="h-7 w-7" />
            </button>
            {call.state === 'ringing' && (
              <button type="button" onClick={() => void answer()} aria-label="Answer call" className="flex h-16 w-16 items-center justify-center rounded-full bg-green-600">
                <Phone className="h-7 w-7" />
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );
}
