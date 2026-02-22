import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { stopWatchChannel } from '@/lib/google/calendarService';
import { disconnectGoogleIntegration } from '@/lib/google/googleClient';

export const runtime = 'nodejs';

export async function POST() {
  const session = await getServerSession(authOptions);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    try {
      await stopWatchChannel();
    } catch (e) {
      console.error('Failed to stop Google watch channel during disconnect', e);
    }

    const result = await disconnectGoogleIntegration();
    return NextResponse.json({
      ok: true,
      disconnected: result.disconnected,
      revokeWarning: result.revokeError,
    });
  } catch (e) {
    console.error('Google disconnect failed', e);
    return NextResponse.json(
      { ok: false, error: 'Failed to disconnect Google account' },
      { status: 500 }
    );
  }
}
