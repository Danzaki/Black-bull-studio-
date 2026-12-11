'use client';

import { useEffect, useState } from 'react';
import type { Stock } from '@/lib/baseStocks';
import { logoSources, monogramHue, tick } from '@/lib/stocks/format';

const resolved = new Map<string, string>();
const STORAGE_KEY = 'bb-stock-logo-';

export default function Logo({ s, size }: { s: Stock; size: number }) {
  const srcs = logoSources(s);
  const key = s.symbol.toUpperCase();

  const [index, setIndex] = useState(0);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let known = resolved.get(key);

    if (!known) {
      try {
        known = localStorage.getItem(STORAGE_KEY + key) ?? undefined;
      } catch {
        known = undefined;
      }
    }

    const at = known ? srcs.indexOf(known) : -1;
    setIndex(at >= 0 ? at : 0);
    setLoaded(false);
  }, [key, s.iconUrl]);

  const src = srcs[index];

  return (
    <span
      className="relative inline-block shrink-0"
      style={{ width: size, height: size }}
    >
      <span
        className="absolute inset-0 flex items-center justify-center rounded-full font-bold text-white"
        style={{
          fontSize: size * 0.42,
          background: `hsl(${monogramHue(s.symbol)} 55% 42%)`,
        }}
      >
        {tick(s).slice(0, 1).toUpperCase()}
      </span>

      {src && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={src}
          src={src}
          alt=""
          loading="eager"
          fetchPriority="high"
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={() => {
            resolved.set(key, src);
            setLoaded(true);
            try {
              localStorage.setItem(STORAGE_KEY + key, src);
            } catch {
              // Ignore unavailable browser storage.
            }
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
