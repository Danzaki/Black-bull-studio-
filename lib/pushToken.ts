import { createHmac, timingSafeEqual } from 'crypto';

// A signed pass that lets one notification act for its receiver, for 24 hours only.
// u: receiver, a: sender, t: type, p: post, c: comment.
export type ActionClaim = { u: string; a: string; t: string; p: string | null; c: string | null; e: number };

const sign = (body: string) =>
  createHmac('sha256', 'push-action:' + process.env.SUPABASE_SERVICE_ROLE_KEY!).update(body).digest('base64url');

export function makeActionToken(claim: Omit<ActionClaim, 'e'>) {
  const body = Buffer.from(JSON.stringify({ ...claim, e: Date.now() + 86_400_000 })).toString('base64url');
  return `${body}.${sign(body)}`;
}

export function readActionToken(token: string): ActionClaim | null {
  const [body, mac] = token.split('.');
  if (!body || !mac) return null;
  const good = Buffer.from(sign(body));
  const got = Buffer.from(mac);
  if (good.length !== got.length || !timingSafeEqual(good, got)) return null;
  const claim = JSON.parse(Buffer.from(body, 'base64url').toString()) as ActionClaim;
  return claim.e > Date.now() ? claim : null;
}
