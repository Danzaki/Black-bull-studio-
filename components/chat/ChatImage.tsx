'use client';

import { useEffect, useState } from 'react';
import { getSupabaseClient } from '@/lib/supabaseClient';

// Older messages stored a public link, newer ones store only the file path.
export function chatImagePath(value: string) {
  const i = value.indexOf('/chat-attachments/');
  return i === -1 ? value : decodeURIComponent(value.slice(i + '/chat-attachments/'.length).split('?')[0]);
}

export function ChatImage({ value, onOpen }: { value: string; onOpen: (url: string) => void }) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    let off = false;
    void getSupabaseClient()
      .storage.from('chat-attachments')
      .createSignedUrl(chatImagePath(value), 3600)
      .then(({ data }: { data: { signedUrl: string } | null }) => {
        if (!off) setUrl(data?.signedUrl ?? null);
      });
    return () => {
      off = true;
    };
  }, [value]);

  if (!url) return <div className="h-48 w-[240px] rounded-[16px] bg-bbl-text/5" />;
  return (
    <button type="button" onClick={() => onOpen(url)} className="block -mx-3 -my-1.5 active:opacity-80">
      <img src={url} alt="attachment" className="h-48 w-[240px] rounded-[16px] object-cover" />
    </button>
  );
}
