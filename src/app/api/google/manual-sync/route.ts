import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { syncFromGoogle } from '@/lib/google/syncService';

export const runtime = 'nodejs';

export async function POST() {
  const session = await getServerSession(authOptions);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const role = (session.user as { role?: string }).role;
  if (role?.toLowerCase() !== 'manager') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  try {
    const summary = await syncFromGoogle();
    return NextResponse.json({
      ok: true,
      message: 'Manual Google sync complete',
      summary,
    });
  } catch (e) {
    console.error('Manual Google sync failed', e);
    return NextResponse.json({ ok: false, error: 'Manual sync failed' }, { status: 500 });
  }
}
