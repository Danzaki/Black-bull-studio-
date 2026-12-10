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
    <div>
      <div className="flex items-center justify-between px-4 pb-2 pt-4">
        <h2 className="text-[17px] font-bold text-bbl-text">Recent</h2>
        {!isEmpty && (
          <button
            type="button"
            aria-label="Clear recent searches"
            onClick={onClearAll}
            className="flex h-7 w-7 items-center justify-center rounded-full bg-bbl-text text-bbl-bg"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {users.length > 0 && (
        <div className="flex gap-4 overflow-x-auto px-4 pb-3 [scrollbar-width:none]">
          {users.map((u) => (
            <button
              key={u.id}
              type="button"
              onClick={() => onOpenUser(u)}
              className="flex w-[80px] shrink-0 flex-col items-center gap-1 text-center"
            >
              <img
                src={
                  u.avatar_url ||
                  `https://ui-avatars.com/api/?name=${encodeURIComponent(u.display_name || u.username)}`
                }
                alt=""
                className="h-16 w-16 rounded-full object-cover"
              />
              <span className="w-full truncate text-[13px] font-semibold text-bbl-text">
                {u.display_name || u.username}
              </span>
              <span className="w-full truncate text-[12px] text-bbl-muted">@{u.username}</span>
            </button>
          ))}
        </div>
      )}

      <ul>
        {queries.map((q) => (
          <li key={q} className="flex items-center px-4 py-3">
            <button
              type="button"
              onClick={() => onPickQuery(q)}
              className="flex-1 truncate text-left text-[15px] font-semibold text-bbl-text"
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
          </li>
        ))}
      </ul>
    </div>
  );
}
