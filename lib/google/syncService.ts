import type { calendar_v3 } from 'googleapis';
import { prisma } from '@/lib/prisma';
import {
  createGoogleEvent,
  deleteGoogleEvent,
  listEvents,
  updateGoogleEvent,
} from '@/lib/google/calendarService';

export type GoogleSyncSummary = {
  processedEvents: number;
  importedTasks: number;
  updatedTasks: number;
  deletedTasks: number;
  skippedTasks: number;
  errors: number;
  skippedSelfTriggered: number;
  skippedLocalNewer: number;
  skippedMissingEventId: number;
  skippedMissingOwner: number;
};

function emptyGoogleSyncSummary(): GoogleSyncSummary {
  return {
    processedEvents: 0,
    importedTasks: 0,
    updatedTasks: 0,
    deletedTasks: 0,
    skippedTasks: 0,
    errors: 0,
    skippedSelfTriggered: 0,
    skippedLocalNewer: 0,
    skippedMissingEventId: 0,
    skippedMissingOwner: 0,
  };
}

function parseEventDate(event: calendar_v3.Schema$Event): Date | null {
  const iso = event.start?.dateTime ?? event.start?.date;
  return iso ? new Date(iso) : null;
}

function estimatedHoursFromEvent(event: calendar_v3.Schema$Event): number {
  const s = event.start?.dateTime ? new Date(event.start.dateTime) : null;
  const e = event.end?.dateTime ? new Date(event.end.dateTime) : null;
  if (!s || !e) return 1;
  const hrs = (e.getTime() - s.getTime()) / (1000 * 60 * 60);
  return Math.max(1, Number(hrs.toFixed(1)));
}

function complexityFromHours(estimatedHours: number): number {
  if (estimatedHours >= 12) return 5;
  if (estimatedHours >= 8) return 4;
  if (estimatedHours >= 4) return 3;
  if (estimatedHours >= 2) return 2;
  return 1;
}

function isSelfTriggered(event: calendar_v3.Schema$Event): boolean {
  return event.extendedProperties?.private?.source === 'internal-task-hub';
}

async function getDefaultTaskOwnerId() {
  const manager = await prisma.user.findFirst({
    where: { role: 'manager' },
    select: { id: true },
    orderBy: { createdAt: 'asc' },
  });
  if (manager?.id) return manager.id;

  const firstUser = await prisma.user.findFirst({
    select: { id: true },
    orderBy: { createdAt: 'asc' },
  });
  return firstUser?.id ?? null;
}

export async function syncFromGoogle(): Promise<GoogleSyncSummary> {
  const summary = emptyGoogleSyncSummary();
  const integration = await prisma.googleIntegration.findFirst({
    orderBy: { createdAt: 'asc' },
  });
  if (!integration) return summary;

  const events = await listEvents(integration.syncToken);
  if (!events?.items) return summary;

  const defaultOwnerId = await getDefaultTaskOwnerId();
  if (!defaultOwnerId) {
    summary.skippedMissingOwner = events.items.length;
    summary.skippedTasks += events.items.length;
    return summary;
  }

  for (const event of events.items) {
    try {
      const eventId = event.id;
      if (!eventId) {
        summary.skippedMissingEventId += 1;
        summary.skippedTasks += 1;
        continue;
      }
      summary.processedEvents += 1;

      const map = await prisma.taskSyncMap.findUnique({
        where: { googleEventId: eventId },
      });

      // Ignore changes originating from this app to avoid loops.
      if (isSelfTriggered(event) && map) {
        summary.skippedSelfTriggered += 1;
        summary.skippedTasks += 1;
        continue;
      }

      const googleUpdatedAt = event.updated ? new Date(event.updated) : null;
      const recurringMasterEventId = event.recurringEventId ?? null;

      if (event.status === 'cancelled') {
        if (map?.taskId) {
          await prisma.task.deleteMany({ where: { id: map.taskId } });
          summary.deletedTasks += 1;
        } else {
          summary.skippedTasks += 1;
        }
        continue;
      }

      const title = event.summary?.trim() || 'Google Calendar Event';
      const description = event.description ?? null;
      const dueDate = parseEventDate(event);
      const estimatedHours = estimatedHoursFromEvent(event);
      const complexity = complexityFromHours(estimatedHours);

      if (map?.taskId) {
        // Timestamp guard: if local is newer than Google, keep local.
        if (
          map.lastLocalUpdated &&
          googleUpdatedAt &&
          map.lastLocalUpdated.getTime() > googleUpdatedAt.getTime()
        ) {
          summary.skippedLocalNewer += 1;
          summary.skippedTasks += 1;
          continue;
        }

        const updated = await prisma.task.update({
          where: { id: map.taskId },
          data: {
            title,
            description,
            dueDate,
            estimatedHours,
            complexity,
            status: 'todo',
          },
        });

        await prisma.taskSyncMap.update({
          where: { id: map.id },
          data: {
            recurringMasterEventId,
            lastGoogleUpdated: googleUpdatedAt,
            lastLocalUpdated: updated.updatedAt,
            lastSyncedAt: new Date(),
          },
        });

        summary.updatedTasks += 1;
        continue;
      }

      const created = await prisma.task.create({
        data: {
          title,
          description,
          ownerId: defaultOwnerId,
          dueDate,
          estimatedHours,
          complexity,
          status: 'todo',
        },
      });

      await prisma.taskSyncMap.create({
        data: {
          taskId: created.id,
          googleEventId: eventId,
          recurringMasterEventId,
          lastGoogleUpdated: googleUpdatedAt,
          lastLocalUpdated: created.updatedAt,
          lastSyncedAt: new Date(),
        },
      });

      summary.importedTasks += 1;
    } catch (e) {
      summary.errors += 1;
      console.error('syncFromGoogle event processing failed', e);
    }
  }

  await prisma.googleIntegration.update({
    where: { id: integration.id },
    data: {
      syncToken: events.nextSyncToken ?? integration.syncToken,
    },
  });

  return summary;
}

export async function syncToGoogle(taskId: string) {
  const task = await prisma.task.findUnique({
    where: { id: taskId },
    include: { syncMap: true },
  });
  if (!task) return;

  const integration = await prisma.googleIntegration.findFirst({
    orderBy: { createdAt: 'asc' },
  });
  if (!integration) return;

  // Timestamp guard: if remote update appears newer, avoid overwriting.
  if (
    task.syncMap?.lastGoogleUpdated &&
    task.syncMap.lastGoogleUpdated.getTime() > task.updatedAt.getTime()
  ) {
    return;
  }

  try {
    if (!task.syncMap) {
      const created = await createGoogleEvent(task);
      if (!created?.id) return;

      await prisma.taskSyncMap.create({
        data: {
          taskId: task.id,
          googleEventId: created.id,
          recurringMasterEventId: created.recurringEventId ?? null,
          lastGoogleUpdated: created.updated ? new Date(created.updated) : null,
          lastLocalUpdated: task.updatedAt,
          lastSyncedAt: new Date(),
        },
      });
      return;
    }

    const updated = await updateGoogleEvent(task.syncMap.googleEventId, task);
    await prisma.taskSyncMap.update({
      where: { id: task.syncMap.id },
      data: {
        recurringMasterEventId: updated?.recurringEventId ?? task.syncMap.recurringMasterEventId,
        lastGoogleUpdated: updated?.updated ? new Date(updated.updated) : task.syncMap.lastGoogleUpdated,
        lastLocalUpdated: task.updatedAt,
        lastSyncedAt: new Date(),
      },
    });
  } catch (e) {
    console.error('syncToGoogle failed', e);
  }
}

export async function syncDeleteToGoogle(taskId: string) {
  const map = await prisma.taskSyncMap.findUnique({ where: { taskId } });
  if (!map) return;

  try {
    await deleteGoogleEvent(map.googleEventId);
  } catch (e) {
    console.error('syncDeleteToGoogle failed', e);
  }
}
