'use client';
import { useState } from 'react';
import { ThumbsDown, ThumbsUp } from 'lucide-react';
import { getSupabaseClient } from '@/lib/supabaseClient';
import { useAI, type ChatMsg } from './AIProvider';

const REASONS = [
  { id: 'wrong', label: 'Wrong info' },
  { id: 'unhelpful', label: "Didn't help" },
  { id: 'made_up', label: 'Made something up' },
  { id: 'other', label: 'Other' },
];
const LS = 'bb_ai_fb';

function readMap(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(LS) || '{}');
  } catch {
    return {};
  }
}
function writeMap(m: Record<string, number>) {
  try {
    const keys = Object.keys(m);
    if (keys.length > 200) for (const k of keys.slice(0, keys.length - 200)) delete m[k];
    localStorage.setItem(LS, JSON.stringify(m));
  } catch {}
}

// 👍 saves only the rating + technical metadata.
// 👎 asks for a reason and also saves the question and this answer (the user is told before sending).
export default function AIFeedback({ m }: { m: ChatMsg }) {
  const { messages } = useAI();
  const [vote, setVote] = useState<number>(() => (typeof window === 'undefined' ? 0 : readMap()[m.id] ?? 0));
  const [askReason, setAskReason] = useState(false);
  const [status, setStatus] = useState<'idle' | 'sending' | 'error'>('idle');

  if (process.env.NEXT_PUBLIC_AI_FEEDBACK !== 'true') return null;

  async function send(rating: 1 | -1, reason?: string) {
    setStatus('sending');
    try {
      const supabase: any = getSupabaseClient();
      const { data } = await supabase.auth.getUser();
      const user = data?.user;
      if (!user) throw new Error('not signed in');
      const i = messages.findIndex((x) => x.id === m.id);
      const prompt = i > 0 && messages[i - 1].role === 'user' ? messages[i - 1].text : '';
      const row: Record<string, unknown> = {
        user_id: user.id,
        message_key: m.id,
        rating,
        engine: m.engine ?? null,
        model: m.model ?? null,
        tools: (m.steps ?? []).map((s) => s.name),
        page: '/' + (window.location.pathname.split('/')[1] ?? ''),
      };
      if (rating === -1) {
        row.reason = reason ?? null;
        row.prompt = prompt.slice(0, 1000);
        row.answer = m.text.slice(0, 4000);
      }
      const { error } = await supabase.from('ai_feedback').upsert(row, { onConflict: 'user_id,message_key' });
      if (error) throw error;
      const map = readMap();
      map[m.id] = rating;
      writeMap(map);
      setVote(rating);
      setAskReason(false);
      setStatus('idle');
    } catch {
      setStatus('error');
    }
  }

  const base = 'flex h-6 w-6 items-center justify-center rounded-full active:bg-bbl-text/10 disabled:opacity-50';
  return (
    <span className="relative inline-flex items-center gap-1">
      <button type="button" aria-label="Good answer" disabled={status === 'sending'} onClick={() => void send(1)}
        className={base + (vote === 1 ? ' text-bbl-accent' : '')}>
        <ThumbsUp className="h-3.5 w-3.5" />
      </button>
      <button type="button" aria-label="Bad answer" disabled={status === 'sending'} onClick={() => setAskReason((v) => !v)}
        className={base + (vote === -1 ? ' text-bbl-like' : '')}>
        <ThumbsDown className="h-3.5 w-3.5" />
      </button>
      {status === 'error' && <span className="text-[10px] text-bbl-like">Could not send</span>}
      {askReason && (
        <div className="absolute bottom-full left-0 z-10 mb-2 w-56 rounded-xl border border-bbl-border bg-bbl-bg p-2 text-bbl-text shadow-lg">
          <p className="px-1 pb-1 text-[10px] text-bbl-muted">What went wrong? This sends your question and this answer to help improve the AI.</p>
          {REASONS.map((r) => (
            <button key={r.id} type="button" onClick={() => void send(-1, r.id)}
              className="block w-full rounded-lg px-2 py-1.5 text-left text-xs active:bg-bbl-text/10">
              {r.label}
            </button>
          ))}
        </div>
      )}
    </span>
  );
}
