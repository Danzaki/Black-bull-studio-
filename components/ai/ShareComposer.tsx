'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Send, Share2, X } from 'lucide-react';
import { startPosting } from '@/lib/postingStore';
import { useAuth } from '@/context/AuthContext';
import { SYSTEM_BASE } from '@/lib/ai/prompts';
import type { AIEngine } from '@/lib/ai/engine';
import { useAI, type ChatMsg } from './AIProvider';

// Same limits as the Create Post page.
const MAX_VERIFIED = 5000;
const MAX_UNVERIFIED = 500;
const DISCLAIMER = '(AI-assisted. Not financial advice.)';

const SHARE_SYSTEM =
  SYSTEM_BASE +
  '\n\nTask: turn the analysis below into ONE short social post (max 280 characters) for the Black Bull community. Keep the token name, the risk level and one or two key numbers exactly as given. Do not give buy or sell advice and do not promise anything. Return ONLY the post text.';

export type ShareDetail = { text?: string; source?: string; mint?: string | null; imageUrl?: string };

// The token card is attached ONLY with a Solana mint that came from the TOOL RESULTS of this answer,
// never from text the model wrote.
export function shareFromMessage(m: ChatMsg, answer: string) {
  const mint =
    (m.cards ?? [])
      .flatMap((c) => (c.kind === 'market' || c.kind === 'risk' ? [c.data.mint] : []))
      .find((x) => !x.startsWith('0x')) ?? null;
  const detail: ShareDetail = { source: answer, mint };
  window.dispatchEvent(new CustomEvent('bb:ai-share', { detail }));
}

export function PostHereButton({ content }: { content: string }) {
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new CustomEvent('bb:ai-share', { detail: { text: content } satisfies ShareDetail }))}
      className="ml-2 mt-2 inline-flex items-center gap-1 rounded-lg border border-bbl-text/20 px-3 py-1.5 text-xs font-semibold active:scale-95"
    >
      <Share2 className="h-3 w-3" /> Post here
    </button>
  );
}

// One composer for the whole panel. It opens on the 'bb:ai-share' event and posts with the same
// startPosting() the Create Post page uses (moderation, rate limit and the status banner included).
export default function ShareComposer() {
  const router = useRouter();
  const { userId, profile } = useAuth();
  const { target, setOpen: setPanelOpen } = useAI();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [mint, setMint] = useState<string | null>(null);
  const [img, setImg] = useState<string | null>(null);
  const [attach, setAttach] = useState(true);
  const [disclaimer, setDisclaimer] = useState(true);
  const [gen, setGen] = useState(false);
  const [engine, setEngine] = useState<AIEngine | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const ctrl = useRef<AbortController | null>(null);

  async function generate(source: string) {
    setGen(true);
    setErr(null);
    const ac = new AbortController();
    ctrl.current = ac;
    try {
      const { streamAI } = await import('@/lib/ai/engine');
      let acc = '';
      for await (const ev of streamAI({ system: SHARE_SYSTEM, messages: [{ role: 'user', text: source.slice(0, 3000) }], route: 'light', signal: ac.signal })) {
        if (ev.type === 'engine') setEngine(ev.engine);
        else {
          acc += ev.text;
          setText(acc.slice(0, 600));
        }
      }
    } catch (e) {
      if (!ac.signal.aborted) {
        const { friendlyError } = await import('@/lib/ai/engine');
        setErr(friendlyError(e));
      }
    } finally {
      setGen(false);
    }
  }

  useEffect(() => {
    const on = (e: Event) => {
      const d = ((e as CustomEvent).detail ?? {}) as ShareDetail;
      ctrl.current?.abort();
      setOpen(true);
      setSent(false);
      setErr(null);
      setEngine(null);
      setAttach(true);
      setImg(typeof d.imageUrl === 'string' && d.imageUrl.startsWith('https://') ? d.imageUrl : null);
      setDisclaimer(!d.imageUrl);
      setMint(d.imageUrl ? null : d.mint ?? (target?.kind === 'sol' ? target.address : null));
      if (typeof d.text === 'string') setText(d.text.slice(0, MAX_VERIFIED));
      else if (typeof d.source === 'string' && d.source.trim()) {
        setText('');
        void generate(d.source);
      }
    };
    window.addEventListener('bb:ai-share', on);
    return () => window.removeEventListener('bb:ai-share', on);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);

  useEffect(() => () => ctrl.current?.abort(), []);

  const MAX = profile?.verified ? MAX_VERIFIED : MAX_UNVERIFIED;
  const base = text.trim();
  const final = disclaimer && base && !base.includes('Not financial advice') ? base + '\n\n' + DISCLAIMER : base;
  const tooLong = final.length > MAX;
  const canPost = !!userId && !gen && !sent && (final.length > 0 || !!img) && !tooLong;

  function close() {
    ctrl.current?.abort();
    setGen(false);
    setOpen(false);
  }

  function post() {
    if (!canPost) return;
    startPosting({ text: final, imageUrls: img ? [img] : [], tokenMint: attach && mint ? mint : null, poll: null });
    setSent(true);
  }

  if (!open) return null;

  return (
    <div className="absolute inset-x-0 bottom-0 z-20 max-h-[85%] overflow-y-auto rounded-t-2xl border-t border-bbl-text/10 bg-bbl-bg p-4 shadow-2xl" role="dialog" aria-label="Share to feed">
      <div className="flex items-center justify-between">
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          Share to feed
          {engine && <span className={'h-2 w-2 rounded-full ' + (engine === 'on-device' ? 'bg-green-500' : 'bg-blue-500')} title={engine === 'on-device' ? 'Written on-device' : 'Written in the cloud'} />}
        </h3>
        <button type="button" aria-label="Close" onClick={close} className="flex h-8 w-8 items-center justify-center rounded-full active:bg-bbl-text/5">
          <X className="h-4 w-4" />
        </button>
      </div>

      {sent ? (
        <div className="mt-3 space-y-3 text-sm">
          <p>Posting… The status shows at the top of the screen.</p>
          <div className="flex gap-2">
            <button type="button" onClick={() => { close(); setPanelOpen(false); router.push('/community'); }} className="h-9 rounded-full bg-bbl-accent px-4 text-sm font-semibold text-white">
              Open feed
            </button>
            <button type="button" onClick={close} className="h-9 rounded-full border border-bbl-border px-4 text-sm">Done</button>
          </div>
        </div>
      ) : (
        <>
          <p className="mt-1 text-[11px] text-bbl-muted">Review and edit. Nothing is posted until you tap Post.</p>
          {img && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={img} alt="Image to post" className="mt-2 max-h-48 w-full rounded-lg object-cover" />
          )}
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value.slice(0, MAX_VERIFIED))}
            rows={5}
            placeholder={gen ? 'Writing a short post…' : 'Write your post…'}
            className="mt-2 w-full resize-none rounded-xl border border-bbl-border bg-transparent p-3 text-base outline-none"
          />
          <div className="mt-1 flex items-center justify-between text-[11px]">
            <span className={tooLong ? 'font-semibold text-bbl-like' : 'text-bbl-muted'}>{final.length}/{MAX}</span>
            {gen && <span className="flex items-center gap-1 text-bbl-muted"><Loader2 className="h-3 w-3 animate-spin" /> Writing</span>}
          </div>
          <div className="mt-2 space-y-1.5 text-xs">
            {mint && (
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={attach} onChange={(e) => setAttach(e.target.checked)} />
                Attach the token card (from this analysis)
              </label>
            )}
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={disclaimer} onChange={(e) => setDisclaimer(e.target.checked)} />
              Add “AI-assisted, not financial advice”
            </label>
          </div>
          {!userId && <p className="mt-2 text-xs text-bbl-like">Sign in to post.</p>}
          {tooLong && <p className="mt-2 text-xs text-bbl-like">Too long for your account ({MAX} characters). Shorten it.</p>}
          {err && <p className="mt-2 text-xs text-bbl-like">{err}</p>}
          <div className="mt-3 flex gap-2">
            <button type="button" onClick={post} disabled={!canPost} className="flex h-10 items-center gap-1.5 rounded-full bg-bbl-accent px-5 text-sm font-semibold text-white disabled:opacity-40">
              <Send className="h-4 w-4" /> Post
            </button>
            <button type="button" onClick={close} className="h-10 rounded-full border border-bbl-border px-4 text-sm">Cancel</button>
          </div>
        </>
      )}
    </div>
  );
}
