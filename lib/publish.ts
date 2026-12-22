import { authedFetch } from '@/lib/authedFetch';

export async function publish(body: Record<string, unknown>): Promise<{
  data: { id: string } | null;
  error: { message: string; code?: string } | null;
}> {
  try {
    const r = await authedFetch('/api/publish', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const res = await r.json();
    if (!r.ok) return { data: null, error: { message: res.error, code: res.code } };
    return { data: res.data, error: null };
  } catch {
    return { data: null, error: { message: 'No connection. Please try again.' } };
  }
}
