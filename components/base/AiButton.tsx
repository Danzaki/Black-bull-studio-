'use client';

import type { ReactNode } from 'react';
import { Sparkles } from 'lucide-react';
import AskAITrigger from '@/components/ai/AskAITrigger';

export default function AiButton({ prompt, label, compact }: { prompt?: string; label: string; compact?: boolean }) {
  return (
    <AskAITrigger
      prompt={prompt?.trim() || 'Explain the data on this page in simple terms. Highlight the key findings, important risks, and what they mean. Use the available page context only; do not invent missing data.'}
      className={'inline-flex items-center gap-1.5 rounded-full border border-[#0052ff]/50 bg-[#0052ff]/10 font-semibold text-[#9bbcff] active:scale-95 ' + (compact ? 'h-8 px-3 text-[12px]' : 'h-9 px-3.5 text-[13px]')}
    >
      <Sparkles className="h-3.5 w-3.5" />
      {label}
    </AskAITrigger>
  );
}

export function AiRow({ children, className = '' }: { children: ReactNode; className?: string }) {
  if (process.env.NEXT_PUBLIC_AI_ENABLED !== 'true') return null;
  return (
    <div className={className}>
      <div className="flex flex-wrap gap-2">{children}</div>
      <p className="mt-1.5 text-[11px] leading-4 text-bx-muted">AI explanation, not financial advice. It only explains the data on this page.</p>
    </div>
  );
}
