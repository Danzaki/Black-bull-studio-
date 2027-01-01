import { NextResponse } from 'next/server';

// The database now sends every push through /api/push-hook. This stays so that
// older screens can keep calling it without causing a second notification.
export async function POST() {
  return NextResponse.json({ sent: false, reason: 'Handled by the database' });
}
