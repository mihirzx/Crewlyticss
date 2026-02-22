import { randomUUID } from 'node:crypto';
import type { calendar_v3 } from 'googleapis';
import { prisma } from '@/lib/prisma';
import { getGoogleCalendarClient, getGoogleIntegration } from '@/lib/google/googleClient';

const GOOGLE_SCOPE = 'https://www.googleapis.com/auth/calendar';

function eventDateWindow(task: {
  dueDate: Date | null;
  estimatedHours: number;
}) {
  const start = task.dueDate ? new Date(task.dueDate) : new Date();
  const end = new Date(start);
  const hours = Math.max(1, Math.round(task.estimatedHours));
  end.setHours(end.getHours() + hours);
  return { start, end };
}

function taskToGoogleEvent(task: {
  id: string;
  title: string;
  description: string | null;
  dueDate: Date | null;
  estimatedHours: number;
  updatedAt: Date;
}) {
  const { start, end } = eventDateWindow(task);
  return {
    summary: task.title,
    description: task.description ?? '',
    start: { dateTime: start.toISOString() },
    end: { dateTime: end.toISOString() },
    extendedProperties: {
      private: {
        source: 'internal-task-hub',
        taskId: task.id,
        localUpdatedAt: task.updatedAt.toISOString(),
      },
    },
  } satisfies calendar_v3.Schema$Event;
}

async function getPrimaryCalendarId(calendar: calendar_v3.Calendar) {
  const list = await calendar.calendarList.list({ minAccessRole: 'writer' });
  const primary = list.data.items?.find((c) => c.primary);
  return primary?.id ?? 'primary';
}

export async function createGoogleEvent(task: {
  id: string;
  title: string;
  description: string | null;
  dueDate: Date | null;
  estimatedHours: number;
  updatedAt: Date;
}) {
  const client = await getGoogleCalendarClient();
  if (!client) return null;

  const calendarId = await getPrimaryCalendarId(client.calendar);
  const response = await client.calendar.events.insert({
    calendarId,
    requestBody: taskToGoogleEvent(task),
  });
  return response.data;
}

export async function updateGoogleEvent(eventId: string, task: {
  id: string;
  title: string;
  description: string | null;
  dueDate: Date | null;
  estimatedHours: number;
  updatedAt: Date;
}) {
  const client = await getGoogleCalendarClient();
  if (!client) return null;

  const calendarId = await getPrimaryCalendarId(client.calendar);
  const response = await client.calendar.events.patch({
    calendarId,
    eventId,
    requestBody: taskToGoogleEvent(task),
  });
  return response.data;
}

export async function deleteGoogleEvent(eventId: string) {
  const client = await getGoogleCalendarClient();
  if (!client) return false;

  const calendarId = await getPrimaryCalendarId(client.calendar);
  try {
    await client.calendar.events.delete({ calendarId, eventId });
    return true;
  } catch (e) {
    console.error('Google delete event failed', e);
    return false;
  }
}

export async function listEvents(syncToken?: string | null) {
  const client = await getGoogleCalendarClient();
  if (!client) return null;

  const calendarId = await getPrimaryCalendarId(client.calendar);
  try {
    const response = await client.calendar.events.list({
      calendarId,
      singleEvents: false,
      showDeleted: true,
      maxResults: 2500,
      syncToken: syncToken ?? undefined,
      timeMin: syncToken ? undefined : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString(),
    });
    return response.data;
  } catch (e: unknown) {
    const err = e as { code?: number };
    if (syncToken && err.code === 410) {
      const full = await client.calendar.events.list({
        calendarId,
        singleEvents: false,
        showDeleted: true,
        maxResults: 2500,
        timeMin: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString(),
      });
      return full.data;
    }
    throw e;
  }
}

export async function listUpcomingGoogleEvents(params?: {
  daysBack?: number;
  daysAhead?: number;
  maxResults?: number;
}) {
  const client = await getGoogleCalendarClient();
  if (!client) return null;

  const daysBack = params?.daysBack ?? 7;
  const daysAhead = params?.daysAhead ?? 30;
  const maxResults = params?.maxResults ?? 250;
  const calendarId = await getPrimaryCalendarId(client.calendar);

  const now = Date.now();
  const timeMin = new Date(now - daysBack * 24 * 60 * 60 * 1000).toISOString();
  const timeMax = new Date(now + daysAhead * 24 * 60 * 60 * 1000).toISOString();

  const response = await client.calendar.events.list({
    calendarId,
    singleEvents: true,
    showDeleted: false,
    maxResults,
    orderBy: 'startTime',
    timeMin,
    timeMax,
  });

  return response.data;
}

export async function startWatchChannel() {
  const client = await getGoogleCalendarClient();
  if (!client) return null;

  const webhookAddress = process.env.GOOGLE_WEBHOOK_URL;
  if (!webhookAddress) {
    throw new Error('Missing GOOGLE_WEBHOOK_URL');
  }

  const calendarId = await getPrimaryCalendarId(client.calendar);
  const channelId = randomUUID();
  const response = await client.calendar.events.watch({
    calendarId,
    requestBody: {
      id: channelId,
      type: 'web_hook',
      address: webhookAddress,
      params: { ttl: `${24 * 60 * 60}` },
      token: 'global-google-integration',
    },
  });

  const integration = await getGoogleIntegration();
  if (!integration) return response.data;

  await prisma.googleIntegration.update({
    where: { id: integration.id },
    data: {
      channelId,
      resourceId: response.data.resourceId ?? null,
    },
  });

  return response.data;
}

export async function stopWatchChannel() {
  const client = await getGoogleCalendarClient();
  if (!client) return false;

  const integration = await getGoogleIntegration();
  if (!integration?.channelId || !integration?.resourceId) return false;

  await client.calendar.channels.stop({
    requestBody: {
      id: integration.channelId,
      resourceId: integration.resourceId,
    },
  });

  await prisma.googleIntegration.update({
    where: { id: integration.id },
    data: { channelId: null, resourceId: null },
  });

  return true;
}

export { GOOGLE_SCOPE };
