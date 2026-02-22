import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { listUpcomingGoogleEvents } from '@/lib/google/calendarService';

export const runtime = 'nodejs';

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const role = (session.user as { role?: string }).role;
  if (role?.toLowerCase() !== 'manager') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  try {
    const events = await listUpcomingGoogleEvents({
      daysBack: 7,
      daysAhead: 30,
      maxResults: 300,
    });

    if (!events?.items) {
      return NextResponse.json({ connected: false, events: [] });
    }

    const eventIds = events.items
      .map((e) => e.id)
      .filter((id): id is string => Boolean(id));

    const syncMappings = eventIds.length
      ? await prisma.taskSyncMap.findMany({
          where: { googleEventId: { in: eventIds } },
          include: {
            task: {
              select: {
                id: true,
                title: true,
                owner: { select: { name: true } },
              },
            },
          },
        })
      : [];

    const syncMapByEventId = new Map(
      syncMappings.map((m) => [m.googleEventId, m])
    );

    const payload = events.items.map((e) => {
      const eventId = e.id ?? '';
      const mapped = syncMapByEventId.get(eventId);
      return {
        id: eventId,
        summary: e.summary ?? '(Untitled event)',
        description: e.description ?? '',
        status: e.status ?? 'confirmed',
        updated: e.updated ?? null,
        htmlLink: e.htmlLink ?? null,
        startDateTime: e.start?.dateTime ?? null,
        startDate: e.start?.date ?? null,
        endDateTime: e.end?.dateTime ?? null,
        endDate: e.end?.date ?? null,
        syncedTask: mapped
          ? {
              id: mapped.task.id,
              title: mapped.task.title,
              ownerName: mapped.task.owner.name,
            }
          : null,
      };
    });

    return NextResponse.json({
      connected: true,
      events: payload,
    });
  } catch (e) {
    console.error('Google events fetch failed', e);
    return NextResponse.json(
      { connected: false, events: [], error: 'Failed to fetch Google events' },
      { status: 500 }
    );
  }
}
