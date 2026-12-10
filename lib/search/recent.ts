export type RecentUser = {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  verified: boolean;
};

const KEY_QUERIES = 'bb_recent_queries';
const KEY_USERS = 'bb_recent_users';
const MAX_ITEMS = 10;

function read<T>(key: string): T[] {
  if (typeof window === 'undefined') return [];
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(key) ?? '[]');
    return Array.isArray(value) ? (value as T[]) : [];
  } catch {
    return [];
  }
}

function write<T>(key: string, items: T[]): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(items));
  } catch {
    // storage full or blocked: recent searches are a convenience, so ignore
  }
}

export function loadRecentQueries(): string[] {
  return read<string>(KEY_QUERIES);
}

export function loadRecentUsers(): RecentUser[] {
  return read<RecentUser>(KEY_USERS);
}

export function addRecentQuery(query: string): void {
  const q = query.trim();
  if (!q) return;
  const rest = loadRecentQueries().filter((x) => x.toLowerCase() !== q.toLowerCase());
  write(KEY_QUERIES, [q, ...rest].slice(0, MAX_ITEMS));
}

export function removeRecentQuery(query: string): void {
  write(KEY_QUERIES, loadRecentQueries().filter((x) => x !== query));
}

export function addRecentUser(user: RecentUser): void {
  const rest = loadRecentUsers().filter((u) => u.id !== user.id);
  write(KEY_USERS, [user, ...rest].slice(0, MAX_ITEMS));
}

export function clearRecent(): void {
  write<string>(KEY_QUERIES, []);
  write<RecentUser>(KEY_USERS, []);
}
