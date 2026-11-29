'use client';
import { useEffect, useState } from 'react';

// Shown while the AI has not produced any text yet (the first request is the slowest).
export default function ThinkingDots() {
  const [secs, setSecs] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setSecs((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, []);
  const label = secs < 3 ? 'Thinking' : secs < 12 ? 'Still working on it' : 'This is taking longer than usual. You can press Stop.';
  return (
    <div className="flex items-center gap-2 text-sm text-bbl-muted" role="status" aria-live="polite">
      <span className="inline-flex gap-1">
        {[0, 1, 2].map((i) => (
          <span key={i} className="h-1.5 w-1.5 animate-bounce rounded-full bg-bbl-muted" style={{ animationDelay: i * 150 + 'ms' }} />
        ))}
      </span>
      <span>{label}</span>
    </div>
  );
}
