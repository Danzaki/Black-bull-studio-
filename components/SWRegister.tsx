'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

const REMEMBER = /^\/(community|profile|notifications|bookmarks|explore|chat|users\/|post\/)/;

export default function SWRegister() {
  const pathname = usePathname();

  // Remember the last screen, so the app reopens where it was left.
  useEffect(() => {
    if (!REMEMBER.test(pathname)) return;
    try { localStorage.setItem('bbl-last-path', pathname); } catch {}
    navigator.serviceWorker?.ready.then((r) => r.active?.postMessage({ type: 'warm', paths: ['/', '/community', pathname] }));
  }, [pathname]);

  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') return;
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/firebase-messaging-sw.js').catch((e) => {
      console.error('SW registration failed:', e);
    });
  }, []);
  return null;
}
