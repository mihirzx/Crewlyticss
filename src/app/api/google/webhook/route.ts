import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { syncFromGoogle } from '@/lib/google/syncService';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const channelId = request.headers.get('x-goog-channel-id');
  const resourceId = request.headers.get('x-goog-resource-id');
  const token = request.headers.get('x-goog-channel-token');

  if (!channelId || !resourceId) {
    return NextResponse.json({ error: 'Missing Google channel headers' }, { status: 400 });
  }

  const integration = await prisma.googleIntegration.findFirst({
    where: {
      channelId,
      resourceId,
    },
    select: {
      id: true,
      channelId: true,
      resourceId: true,
    },
  });

  if (!integration) {
    return NextResponse.json({ error: 'Unknown channel' }, { status: 404 });
  }

  if (token && token !== 'global-google-integration') {
    return NextResponse.json({ error: 'Invalid channel token' }, { status: 403 });
  }

  // Return immediately, run incremental sync asynchronously.
  syncFromGoogle()
    .then((summary) => {
      console.log('Webhook sync complete', summary);
    })
    .catch((e) => {
      console.error('Webhook syncFromGoogle failed', e);
    });

  return NextResponse.json({ ok: true }, { status: 200 });
}
