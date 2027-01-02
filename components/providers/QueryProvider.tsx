'use client';

import { useState } from 'react';
import { QueryClient, onlineManager } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { get, set, del } from 'idb-keyval';

const DAY = 1000 * 60 * 60 * 24;
const SAVED = ['feed', 'unread', 'following-ids', 'hidden-users', 'bookmarks', 'promoted', 'conversations'];

// React Query assumes it is online at start. Tell it the truth, so it keeps saved data.
if (typeof window !== 'undefined') onlineManager.setOnline(navigator.onLine);

export default function QueryProvider({ children }: { children: React.ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { staleTime: 30_000, gcTime: 7 * DAY, retry: 2, refetchOnWindowFocus: false },
        },
      })
  );

  const [persister] = useState(() =>
    createAsyncStoragePersister({
      storage:
        typeof window === 'undefined'
          ? undefined
          : {
              getItem: (k) => get(k),
              setItem: (k, v) => set(k, v),
              removeItem: (k) => del(k),
            },
    })
  );

  return (
    <PersistQueryClientProvider client={client} persistOptions={{
        persister,
        maxAge: 7 * DAY,
        dehydrateOptions: {
          shouldDehydrateQuery: (q) => q.state.data !== undefined && SAVED.includes(String(q.queryKey[0])),
        },
      }}>
      {children}
    </PersistQueryClientProvider>
  );
}
