import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { AccessToken, RoomServiceClient } from 'livekit-server-sdk';

export const dynamic = 'force-dynamic';

const fail = (status: number) => NextResponse.json({ error: 'request failed' }, { status });

export async function POST(req: Request) {
  const jwt = req.headers.get('authorization')?.replace('Bearer ', '');
  const url = process.env.LIVEKIT_URL;
  const key = process.env.LIVEKIT_API_KEY;
  const secret = process.env.LIVEKIT_API_SECRET;
  if (!jwt) return fail(401);
  if (!url || !key || !secret) return fail(503);

  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    global: { headers: { Authorization: `Bearer ${jwt}` } },
  });
  const { data: auth } = await supabase.auth.getUser(jwt);
  const user = auth.user;
  if (!user) return fail(401);

  const { spaceId, action, identity } = await req.json();
  // Both lookups run together so joining is quicker.
  const [{ data: space }, { data: profile }] = await Promise.all([
    supabase.from('spaces').select('host_id, ended_at').eq('id', spaceId).maybeSingle(),
    supabase.from('profiles').select('*').eq('id', user.id).maybeSingle(),
  ]);
  if (!space) return fail(404);
  const isHost = space.host_id === user.id;

  // Anyone signed in can see who is in a live space before joining.
  if (action === 'peek') {
    const rooms = new RoomServiceClient(url.replace(/^ws/, 'http'), key, secret);
    const list = space.ended_at ? [] : await rooms.listParticipants(spaceId).catch(() => []);
    const faces = [...list]
      .sort((a, b) => Number(b.joinedAt) - Number(a.joinedAt))
      .slice(0, 5)
      .map((p) => ({ name: p.name, avatar: p.metadata }));
    return NextResponse.json({ count: list.length, faces });
  }

  if (action) {
    // Only the host manages speakers or ends the space.
    if (!isHost) return fail(403);
    const rooms = new RoomServiceClient(url.replace(/^ws/, 'http'), key, secret);
    if (action === 'end') {
      const { data: ended, error } = await supabase.from('spaces').update({ ended_at: new Date().toISOString() }).eq('id', spaceId).select('id');
      if (error || !ended?.length) return fail(500);
      await rooms.deleteRoom(spaceId).catch(() => {});
    } else if (action === 'remove') {
      await rooms.removeParticipant(spaceId, identity);
    } else {
      await rooms.updateParticipant(spaceId, identity, {
        permission: { canPublish: action === 'speak', canSubscribe: true, canPublishData: true, canUpdateMetadata: true },
      });
    }
    return NextResponse.json({ ok: true });
  }

  if (space.ended_at) return fail(410);
  const token = new AccessToken(key, secret, {
    identity: user.id,
    name: profile?.display_name || profile?.username || 'User',
    ttl: '4h',
    metadata: profile?.avatar_url || '',
  });
  token.addGrant({ roomJoin: true, room: spaceId, canPublish: isHost, canSubscribe: true, canPublishData: true, canUpdateOwnMetadata: true });
  return NextResponse.json({ url, token: await token.toJwt(), isHost, hostId: space.host_id });
}
