'use client';

import { useEffect, useState } from 'react';
import { authedFetch } from '@/lib/authedFetch';
import {
  isPaymentChainId,
  PAYMENT_CHAIN_LIST,
  PAYMENT_CHAINS,
  type PaymentChainId,
} from '@/lib/paymentChains';

const PLATFORM = process.env.NEXT_PUBLIC_PLATFORM_EVM_WALLET;
// Key kept as-is so payments already in flight on Base still resume.
const STORAGE_KEY = 'bb_pending_base_promo';
const JSON_HEADERS = { 'Content-Type': 'application/json' };
const VERIFY_ATTEMPTS = 3;
const VERIFY_DELAY_MS = 3000;

const GAS_HINT: Record<PaymentChainId, string> = {
  base: 'It needs USDC and a little ETH (for gas) on Base.',
  arc: 'It needs USDC on Arc. USDC also pays the network fee, so no other token is needed.',
};

type Pending = { postId: string; days: number; hash: string; chain: PaymentChainId };
type ApiResult = { success?: boolean; error?: string; hash?: string };
type Message = { kind: 'error' | 'ok'; text: string };

function readPending(): Pending | null {
  try {
    const v = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
    if (!v || typeof v.hash !== 'string') return null;
    return { ...v, chain: isPaymentChainId(v.chain) ? v.chain : 'base' } as Pending;
  } catch {
    return null;
  }
}

export default function PromoteUsdcPay({
  postId,
  days,
  usdPerDay,
  onDone,
}: {
  postId: string | null;
  days: number;
  usdPerDay: number;
  onDone: () => void;
}) {
  const [chain, setChain] = useState<PaymentChainId>('base');
  const [pending, setPending] = useState<Pending | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Message | null>(null);
  const total = days * usdPerDay;
  const cfg = PAYMENT_CHAINS[chain];

  useEffect(() => {
    setPending(readPending());
  }, []);

  useEffect(() => {
    setConfirming(false);
  }, [postId, days, chain]);

  if (!PLATFORM) return null;

  function clearPending() {
    try { localStorage.removeItem(STORAGE_KEY); } catch {}
    setPending(null);
  }

  async function verify(p: Pending) {
    let result: ApiResult = {};
    for (let i = 0; i < VERIFY_ATTEMPTS; i++) {
      const res = await authedFetch('/api/promote', {
        method: 'POST',
        headers: JSON_HEADERS,
        body: JSON.stringify({ postId: p.postId, days: p.days, signature: p.hash, chain: p.chain }),
      });
      result = (await res.json().catch(() => ({}))) as ApiResult;
      if (result.success || !/not confirmed|not found/i.test(result.error || '')) break;
      await new Promise((r) => setTimeout(r, VERIFY_DELAY_MS));
    }
    if (result.success) {
      clearPending();
      setMsg({ kind: 'ok', text: 'Your post is now promoted!' });
      onDone();
      return;
    }
    if (/already used/i.test(result.error || '')) {
      clearPending();
      setMsg({ kind: 'ok', text: 'This payment was already applied.' });
      onDone();
      return;
    }
    setMsg({ kind: 'error', text: (result.error || 'Verification failed.') + ' Do not pay again. Tap Retry.' });
  }

  async function pay() {
    if (!postId || busy || pending) return;
    if (!confirming) {
      setConfirming(true);
      setMsg(null);
      return;
    }
    setConfirming(false);
    setBusy(true);
    setMsg(null);
    try {
      const r = await authedFetch('/api/evm-wallet/send', {
        method: 'POST',
        headers: JSON_HEADERS,
        body: JSON.stringify({ chain, to: PLATFORM, amount: String(total), token: cfg.usdc }),
      });
      const j = (await r.json().catch(() => ({}))) as ApiResult;
      if (!r.ok || !j.hash) {
        setMsg({ kind: 'error', text: (j.error || 'Payment failed') + '. Nothing was charged.' });
        return;
      }
      const p: Pending = { postId, days, hash: j.hash, chain };
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(p)); } catch {}
      setPending(p);
      await verify(p);
    } catch {
      setMsg({ kind: 'error', text: 'Connection problem. If you were charged, check your wallet before paying again.' });
    } finally {
      setBusy(false);
    }
  }

  async function retry() {
    if (!pending || busy) return;
    setBusy(true);
    setMsg(null);
    try {
      await verify(pending);
    } catch {
      setMsg({ kind: 'error', text: 'Connection problem. Try again.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-2xl border border-bbl-border p-4 space-y-2">
      <h3 className="font-bold">Or pay in USDC</h3>
      <p className="text-xs text-bbl-muted">Uses your Black Bull EVM wallet. {GAS_HINT[chain]}</p>

      {pending ? (
        <div className="space-y-2">
          <p className="break-all text-xs text-bbl-muted">
            Payment sent on {PAYMENT_CHAINS[pending.chain].name}: {pending.hash}
          </p>
          <div className="flex gap-2">
            <button
              onClick={retry}
              disabled={busy}
              className="flex-1 rounded-full bg-bbl-accent py-3 text-sm font-bold text-black disabled:opacity-40"
            >
              {busy ? 'Checking...' : 'Retry verification'}
            </button>
            <button onClick={clearPending} disabled={busy} className="px-3 text-xs font-semibold text-bbl-muted">
              Dismiss
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="flex gap-2">
            {PAYMENT_CHAIN_LIST.map((c) => (
              <button
                key={c.id}
                onClick={() => setChain(c.id)}
                disabled={busy}
                className={`flex-1 rounded-full border py-2 text-xs font-bold disabled:opacity-40 ${
                  chain === c.id ? 'border-bbl-accent text-bbl-accent' : 'border-bbl-border text-bbl-muted'
                }`}
              >
                {c.name}
              </button>
            ))}
          </div>
          <button
            onClick={pay}
            disabled={!postId || busy}
            className="w-full rounded-full bg-bbl-accent py-3 text-sm font-bold text-black disabled:opacity-40"
          >
            {busy
              ? 'Sending...'
              : !postId
                ? 'Choose a post first'
                : confirming
                  ? `Tap again to send $${total} USDC on ${cfg.name}`
                  : `Pay $${total} in USDC on ${cfg.name}`}
          </button>
        </>
      )}

      {msg && (
        <p className={`text-xs ${msg.kind === 'error' ? 'text-red-400' : 'text-green-400'}`}>{msg.text}</p>
      )}
    </div>
  );
}
