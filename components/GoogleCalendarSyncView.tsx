'use client';

import { useEffect, useMemo, useState } from 'react';

type SyncSummary = {
  processedEvents: number;
  importedTasks: number;
  updatedTasks: number;
  deletedTasks: number;
  skippedTasks: number;
  errors: number;
};

type CalendarEvent = {
  id: string;
  summary: string;
  description: string;
  status: string;
  updated: string | null;
  htmlLink: string | null;
  startDateTime: string | null;
  startDate: string | null;
  endDateTime: string | null;
  endDate: string | null;
  syncedTask: {
    id: string;
    title: string;
    ownerName: string;
  } | null;
};

type EventsResponse = {
  connected: boolean;
  events: CalendarEvent[];
  error?: string;
};

function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function addMonths(date: Date, months: number): Date {
  return new Date(date.getFullYear(), date.getMonth() + months, 1);
}

function dayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseEventStart(event: CalendarEvent): Date | null {
  if (event.startDateTime) return new Date(event.startDateTime);
  if (event.startDate) return new Date(`${event.startDate}T00:00:00`);
  return null;
}

function formatEventTime(event: CalendarEvent): string {
  if (event.startDateTime) {
    return new Date(event.startDateTime).toLocaleTimeString(undefined, {
      hour: 'numeric',
      minute: '2-digit',
    });
  }
  return 'All day';
}

export function GoogleCalendarSyncView(props: {
  initialSummary?: SyncSummary | null;
  initialError?: string | null;
  googleConnected?: boolean;
}) {
  const [connected, setConnected] = useState(Boolean(props.googleConnected));
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [summary, setSummary] = useState<SyncSummary | null>(props.initialSummary ?? null);
  const [error, setError] = useState<string | null>(props.initialError ?? null);
  const [monthCursor, setMonthCursor] = useState<Date>(() => startOfMonth(new Date()));
  const [selectedDay, setSelectedDay] = useState<Date>(() => new Date());

  async function loadEvents() {
    setLoadingEvents(true);
    try {
      const res = await fetch('/api/google/events');
      const data = (await res.json()) as EventsResponse;

      if (!res.ok) {
        throw new Error(data.error ?? `Failed to fetch events (${res.status})`);
      }

      setConnected(Boolean(data.connected));
      setEvents(Array.isArray(data.events) ? data.events : []);
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Failed to fetch Google events';
      setError(message);
      setEvents([]);
    } finally {
      setLoadingEvents(false);
    }
  }

  async function syncNow() {
    setSyncing(true);
    setError(null);
    try {
      const res = await fetch('/api/google/manual-sync', { method: 'POST' });
      const data = (await res.json()) as { ok?: boolean; error?: string; summary?: SyncSummary };
      if (!res.ok || !data.ok || !data.summary) {
        throw new Error(data.error ?? `Manual sync failed (${res.status})`);
      }
      setSummary(data.summary);
      await loadEvents();
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Manual sync failed';
      setError(message);
    } finally {
      setSyncing(false);
    }
  }

  async function disconnectGoogle() {
    setDisconnecting(true);
    setError(null);
    try {
      const res = await fetch('/api/google/disconnect', { method: 'POST' });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error ?? `Disconnect failed (${res.status})`);
      }
      setConnected(false);
      setEvents([]);
      setSummary(null);
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Disconnect failed';
      setError(message);
    } finally {
      setDisconnecting(false);
    }
  }

  useEffect(() => {
    void loadEvents();
  }, []);

  const normalizedEvents = useMemo(
    () =>
      events
        .map((event) => ({ event, start: parseEventStart(event) }))
        .filter((item): item is { event: CalendarEvent; start: Date } => item.start !== null)
        .sort((a, b) => a.start.getTime() - b.start.getTime()),
    [events]
  );

  const eventsByDay = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const item of normalizedEvents) {
      const key = dayKey(item.start);
      const current = map.get(key);
      if (current) current.push(item.event);
      else map.set(key, [item.event]);
    }
    return map;
  }, [normalizedEvents]);

  useEffect(() => {
    const selectedKey = dayKey(selectedDay);
    if (eventsByDay.has(selectedKey)) return;
    const firstWithEvents = normalizedEvents[0]?.start;
    if (firstWithEvents) setSelectedDay(firstWithEvents);
  }, [eventsByDay, normalizedEvents, selectedDay]);

  const syncedCount = useMemo(
    () => events.filter((e) => e.syncedTask !== null).length,
    [events]
  );

  const monthLabel = monthCursor.toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  });

  const calendarCells = useMemo(() => {
    const first = startOfMonth(monthCursor);
    const firstWeekday = first.getDay();
    const daysInMonth = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    const cells: Array<Date | null> = [];

    for (let i = 0; i < firstWeekday; i += 1) cells.push(null);
    for (let d = 1; d <= daysInMonth; d += 1) {
      cells.push(new Date(first.getFullYear(), first.getMonth(), d));
    }
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [monthCursor]);

  const selectedEvents = useMemo(
    () => eventsByDay.get(dayKey(selectedDay)) ?? [],
    [eventsByDay, selectedDay]
  );

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-slate-900">Google Calendar Schedule</h1>
          <p className="text-sm text-slate-500 mt-1">
            Calendar view + task mapping for both manager and employee workflows.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {!connected && (
            <a
              href="/api/google/auth"
              className="bg-blue-600 text-white px-4 py-2 rounded-xl text-sm font-semibold hover:bg-blue-700"
            >
              Connect Google
            </a>
          )}
          {connected && (
            <>
              <a
                href="/api/google/auth?force_select=1"
                className="bg-blue-600 text-white px-4 py-2 rounded-xl text-sm font-semibold hover:bg-blue-700"
              >
                Switch Account
              </a>
              <button
                onClick={disconnectGoogle}
                disabled={disconnecting}
                className="bg-white border border-slate-300 text-slate-700 px-4 py-2 rounded-xl text-sm font-semibold disabled:opacity-50 hover:bg-slate-50"
              >
                {disconnecting ? 'Signing Out...' : 'Sign out Google'}
              </button>
            </>
          )}
          <button
            onClick={syncNow}
            disabled={syncing || !connected}
            className="bg-emerald-600 text-white px-4 py-2 rounded-xl text-sm font-semibold disabled:opacity-50 hover:bg-emerald-700"
          >
            {syncing ? 'Syncing...' : 'Sync Now'}
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-white border rounded-xl p-4">
          <p className="text-xs text-slate-500 uppercase font-bold tracking-widest">Google Connection</p>
          <p className={`text-lg font-bold mt-2 ${connected ? 'text-emerald-600' : 'text-rose-600'}`}>
            {connected ? 'Connected' : 'Not connected'}
          </p>
        </div>
        <div className="bg-white border rounded-xl p-4">
          <p className="text-xs text-slate-500 uppercase font-bold tracking-widest">Visible Events</p>
          <p className="text-2xl font-bold mt-2 text-slate-900">{events.length}</p>
        </div>
        <div className="bg-white border rounded-xl p-4">
          <p className="text-xs text-slate-500 uppercase font-bold tracking-widest">Mapped To Tasks</p>
          <p className="text-2xl font-bold mt-2 text-slate-900">{syncedCount}</p>
        </div>
        <div className="bg-white border rounded-xl p-4">
          <p className="text-xs text-slate-500 uppercase font-bold tracking-widest">Last Sync Processed</p>
          <p className="text-2xl font-bold mt-2 text-slate-900">{summary?.processedEvents ?? 0}</p>
        </div>
      </div>

      {summary && (
        <div className="bg-white border rounded-xl p-4">
          <p className="text-sm font-semibold text-slate-900 mb-3">Latest Sync Feedback</p>
          <div className="grid grid-cols-2 md:grid-cols-6 gap-3 text-sm">
            <div><span className="text-slate-500">Imported:</span> <span className="font-semibold">{summary.importedTasks}</span></div>
            <div><span className="text-slate-500">Updated:</span> <span className="font-semibold">{summary.updatedTasks}</span></div>
            <div><span className="text-slate-500">Deleted:</span> <span className="font-semibold">{summary.deletedTasks}</span></div>
            <div><span className="text-slate-500">Skipped:</span> <span className="font-semibold">{summary.skippedTasks}</span></div>
            <div><span className="text-slate-500">Errors:</span> <span className="font-semibold">{summary.errors}</span></div>
            <div><span className="text-slate-500">Processed:</span> <span className="font-semibold">{summary.processedEvents}</span></div>
          </div>
        </div>
      )}

      <div className="bg-white border rounded-2xl p-5">
        <div className="grid grid-cols-1 lg:grid-cols-[2fr_1fr] gap-6">
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b bg-slate-50">
              <button
                onClick={() => setMonthCursor((prev) => addMonths(prev, -1))}
                className="px-3 py-1.5 text-sm font-semibold text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-100"
              >
                Prev
              </button>
              <p className="font-semibold text-slate-900">{monthLabel}</p>
              <button
                onClick={() => setMonthCursor((prev) => addMonths(prev, 1))}
                className="px-3 py-1.5 text-sm font-semibold text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-100"
              >
                Next
              </button>
            </div>

            <div className="grid grid-cols-7 border-b border-slate-100 bg-white text-[11px] font-bold text-slate-400 uppercase tracking-wider">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => (
                <div key={day} className="px-3 py-2 text-center">{day}</div>
              ))}
            </div>

            <div className="grid grid-cols-7 auto-rows-[110px]">
              {calendarCells.map((cell, idx) => {
                if (!cell) return <div key={`empty-${idx}`} className="border border-slate-100 bg-slate-50/40" />;

                const key = dayKey(cell);
                const dayEvents = eventsByDay.get(key) ?? [];
                const isSelected = dayKey(selectedDay) === key;

                return (
                  <button
                    key={key}
                    onClick={() => setSelectedDay(cell)}
                    className={`border border-slate-100 p-2 text-left align-top hover:bg-slate-50 ${
                      isSelected ? 'bg-blue-50/70 ring-1 ring-blue-300' : 'bg-white'
                    }`}
                  >
                    <p className="text-xs font-semibold text-slate-700">{cell.getDate()}</p>
                    <div className="mt-1 space-y-1">
                      {dayEvents.slice(0, 2).map((event) => (
                        <div
                          key={event.id}
                          className={`text-[10px] px-2 py-1 rounded font-semibold truncate ${
                            event.syncedTask
                              ? 'bg-emerald-100 text-emerald-700'
                              : 'bg-orange-100 text-orange-700'
                          }`}
                        >
                          {event.summary || 'Untitled'}
                        </div>
                      ))}
                      {dayEvents.length > 2 && (
                        <p className="text-[10px] text-slate-500">+{dayEvents.length - 2} more</p>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="border border-slate-200 rounded-xl">
            <div className="px-4 py-3 border-b bg-slate-50">
              <p className="font-semibold text-slate-900">
                {selectedDay.toLocaleDateString(undefined, {
                  weekday: 'long',
                  month: 'short',
                  day: 'numeric',
                })}
              </p>
            </div>
            <div className="p-4 space-y-3 max-h-[540px] overflow-y-auto">
              {loadingEvents && <p className="text-sm text-slate-500">Loading events...</p>}
              {!loadingEvents && selectedEvents.length === 0 && (
                <p className="text-sm text-slate-500">No events on this day.</p>
              )}
              {selectedEvents.map((event) => (
                <div key={event.id} className="border border-slate-100 rounded-xl p-3">
                  <p className="font-semibold text-slate-900 text-sm">{event.summary || 'Untitled event'}</p>
                  <p className="text-xs text-slate-500 mt-1">{formatEventTime(event)}</p>
                  <p className="mt-2 text-xs">
                    <span
                      className={`px-2 py-1 rounded-md font-semibold ${
                        event.syncedTask ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
                      }`}
                    >
                      {event.syncedTask ? 'Synced to Task' : 'Not Mapped Yet'}
                    </span>
                  </p>
                  <p className="mt-2 text-xs text-slate-600">
                    {event.syncedTask
                      ? `${event.syncedTask.title} (${event.syncedTask.ownerName})`
                      : 'No linked app task yet'}
                  </p>
                  {event.htmlLink && (
                    <a
                      href={event.htmlLink}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-block mt-2 text-xs text-blue-600 hover:text-blue-700"
                    >
                      Open in Google Calendar
                    </a>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
