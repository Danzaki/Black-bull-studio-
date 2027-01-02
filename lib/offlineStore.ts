// Private copies kept on this phone so screens open without data. Wiped at logout.
import { get, set, del, keys } from 'idb-keyval';

const PREFIX = 'bbl-off:';

export async function loadLocal<T>(key: string): Promise<T | undefined> {
  try { return await get<T>(PREFIX + key); } catch { return undefined; }
}

export function saveLocal(key: string, value: unknown) {
  set(PREFIX + key, value).catch(() => {});
}

export async function wipeLocal() {
  const all = await keys();
  await Promise.all(all.filter((k) => String(k).startsWith(PREFIX)).map((k) => del(k)));
}
