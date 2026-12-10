'use client';

import { X } from 'lucide-react';
import type { RecentUser } from '@/lib/search/recent';

type Props = {
  users: RecentUser[];
  queries: string[];
  onOpenUser: (user: RecentUser) => void;
  onPickQuery: (query: string) => void;
  onRemoveQuery: (query: string) => void;
  onClearAll: () => void;
};

export default function RecentSearches({
  users,
  queries,
  onOpenUser,
  onPickQuery,
  onRemoveQuery,
  onClearAll,
}: Props) {
  const isEmpty = users.length === 0 && queries.length === 0;

  return (
    <div className="pb-24">
      <div className="flex items-center justify-between px-4 pb-1 pt-3">
        <h2 className="text-[15px] font-bold text-bbl-text">Recent</h2>
        {!isEmpty && (
          <button
            type="button"
            aria-label="Clear recent searches"
            onClick={onClearAll}
            className="text-[13px] font-semibold text-bbl-muted"
          >
            Clear all
          </button>
        )}
      </div>

      {users.map((u) => (
        <button
          key={u.id}
          type="button"
          onClick={() => onOpenUser(u)}
          className="flex w-full items-center gap-3 px-4 py-2 text-left"
        >
          <img
            src={
              u.avatar_url ||
              `https://ui-avatars.com/api/?name=${encodeURIComponent(u.display_name || u.username)}`
            }
            alt=""
            className="h-9 w-9 shrink-0 rounded-full object-cover"
          />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[14px] font-semibold text-bbl-text">
              {u.display_name || u.username}
            </p>
            <p className="truncate text-[12px] text-bbl-muted">@{u.username}</p>
          </div>
        </button>
      ))}

      {queries.map((q) => (
        <div key={q} className="flex items-center px-4 py-2.5">
          <button
            type="button"
            onClick={() => onPickQuery(q)}
            className="min-w-0 flex-1 truncate text-left text-[14px] text-bbl-text"
          >
            {q}
          </button>
          <button
            type="button"
            aria-label={`Remove ${q}`}
            onClick={() => onRemoveQuery(q)}
            className="ml-3 p-1 text-bbl-muted"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
