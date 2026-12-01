'use client';
import { Sparkles } from 'lucide-react';
import { useAI } from './AIProvider';

// "Analyze with AI" appears on token pages only (Solana and EVM). There is no general floating "Ask AI":
// the assistant opens from the header button on the main pages, or with Ctrl/Cmd + I.
export default function AIButton() {
  const { open, setOpen, target, send } = useAI();
  if (open || !target) return null;
  return (
    <button
      type="button"
      onClick={() => {
        setOpen(true);
        void send('Analyze this token: security risks, liquidity and price action. Give a clear verdict.');
      }}
      aria-label="Analyze this token with AI"
      className="fixed right-4 z-40 flex h-11 items-center gap-2 rounded-full border border-bbl-text/15 bg-bbl-bg px-4 text-sm font-medium text-bbl-text shadow-lg active:scale-95 md:bottom-6"
      style={{ bottom: 'calc(5.5rem + env(safe-area-inset-bottom))' }}
    >
      <Sparkles className="h-4 w-4 text-bbl-accent" /> Analyze with AI
    </button>
  );
}
