'use client';

import { useState } from 'react';
import type { Stock } from '@/lib/baseStocks';
import { logoSources, monogramHue, tick } from '@/lib/stocks/format';

// Remembers which source worked, so the next render shows the logo immediately.
const resolved = new Map<string, string>();

export default function Logo({ s, size }: { s: Stock; size: number }) {
  const srcs = logoSources(s);
  const key = s.symbol;
  const [index, setIndex] = useState(() => {
    const known = resolved.get(key);
    const at = known ? srcs.indexOf(known) : 0;
    return at >= 0 ? at : 0;
  });
  const [loaded, setLoaded] = useState(() => resolved.has(key));
  const src = srcs[index];

  return (
    <span className="relative inline-block shrink-0" style={{ width: size, height: size }}>
      <span
        className="absolute inset-0 flex items-center justify-center rounded-full font-bold text-white"
        style={{ fontSize: size * 0.42, background: `hsl(${monogramHue(s.symbol)} 55% 42%)` }}
      >
        {tick(s).slice(0, 1).toUpperCase()}
      </span>
      {src && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={src}
          src={src}
          alt=""
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={() => {
            resolved.set(key, src);
            setLoaded(true);
          }}
          onError={() => {
            setLoaded(false);
            setIndex((n) => n + 1);
          }}
          className={
            'absolute inset-0 rounded-full bg-white object-contain p-[3px] transition-opacity duration-150 ' +
            (loaded ? 'opacity-100' : 'opacity-0')
          }
          style={{ width: size, height: size }}
        />
      )}
    </span>
  );
}
