'use client';

import { useEffect, useRef, useState } from 'react';
import { Mic, Square, Trash2 } from 'lucide-react';
import { getSupabaseClient } from '@/lib/supabaseClient';
import { notify } from '@/lib/notify';

const MAX_SECONDS = 60;

export function VoiceButton({ onDone }: { onDone: (blob: Blob) => void }) {
  const [seconds, setSeconds] = useState(0);
  const [recording, setRecording] = useState(false);
  const rec = useRef<MediaRecorder | null>(null);
  const keep = useRef(true);
  const starting = useRef(false);
  const alive = useRef(true);

  function stop(save: boolean) {
    keep.current = save;
    if (rec.current?.state === 'recording') rec.current.stop();
  }

  // Leaving the chat throws the recording away and releases the microphone.
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      stop(false);
    };
  }, []);

  useEffect(() => {
    if (!recording) return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [recording]);

  useEffect(() => {
    if (seconds >= MAX_SECONDS) stop(true);
  }, [seconds]);

  async function start() {
    if (starting.current || recording) return;
    starting.current = true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!alive.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const type = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : 'audio/mp4';
      const r = new MediaRecorder(stream, { mimeType: type, audioBitsPerSecond: 24000 });
      const parts: Blob[] = [];
      keep.current = true;
      r.ondataavailable = (e) => parts.push(e.data);
      r.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        setRecording(false);
        if (keep.current && parts.length) onDone(new Blob(parts, { type }));
      };
      rec.current = r;
      r.start();
      setSeconds(0);
      setRecording(true);
    } catch {
      notify('Allow microphone access to record');
    } finally {
      starting.current = false;
    }
  }

  if (!recording)
    return (
      <button type="button" onClick={() => void start()} aria-label="Record voice" className="flex h-9 w-9 items-center justify-center rounded-full bg-bbl-accent text-black">
        <Mic className="h-4 w-4" />
      </button>
    );

  return (
    <div className="flex items-center gap-2">
      <span className="text-sm text-red-500">● 0:{String(seconds).padStart(2, '0')}</span>
      <button type="button" onClick={() => stop(false)} aria-label="Discard recording" className="flex h-9 w-9 items-center justify-center rounded-full">
        <Trash2 className="h-4 w-4 text-bbl-muted" />
      </button>
      <button type="button" onClick={() => stop(true)} aria-label="Send recording" className="flex h-9 w-9 items-center justify-center rounded-full bg-bbl-accent text-black">
        <Square className="h-4 w-4" />
      </button>
    </div>
  );
}

// Voice files are private, so each one is played through a temporary link.
export function VoicePlayer({ path }: { path: string }) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    let off = false;
    void getSupabaseClient()
      .storage.from('chat-voice')
      .createSignedUrl(path, 3600)
      .then(({ data }: { data: { signedUrl: string } | null }) => {
        if (!off) setUrl(data?.signedUrl ?? null);
      });
    return () => {
      off = true;
    };
  }, [path]);

  return url ? (
    <audio controls preload="metadata" src={url} className="h-10 w-[220px]" />
  ) : (
    <span className="text-bbl-muted">Voice message…</span>
  );
}
