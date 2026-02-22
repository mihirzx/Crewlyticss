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

function formatDateTime(event: CalendarEvent) {
  if (event.startDateTime) {
    return new Date(event.startDateTime).toLocaleString();
  }
  if (event.startDate) {
    return `${event.startDate} (all day)`;
  }
  return 'No start time';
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

  const syncedCount = useMemo(
    () => events.filter((e) => e.syncedTask !== null).length,
    [events]
  );

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-slate-900">Google Calendar Sync</h1>
          <p className="text-sm text-slate-500 mt-1">
            Live view of Google events and their mapped app tasks.
          </p>
        </div>
        <div className="flex gap-3">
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
                Switch Google Account
              </a>
              <button
                onClick={disconnectGoogle}
                disabled={disconnecting}
                className="bg-white border border-slate-300 text-slate-700 px-4 py-2 rounded-xl text-sm font-semibold disabled:opacity-50 hover:bg-slate-50"
              >
                {disconnecting ? 'Signing Out...' : 'Sign out of Google'}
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

      <div className="bg-white border rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b">
          <p className="font-semibold text-slate-900">Google Calendar Events</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-500 uppercase text-xs">
              <tr>
                <th className="px-4 py-3 text-left">Event</th>
                <th className="px-4 py-3 text-left">Start</th>
                <th className="px-4 py-3 text-left">Sync Status</th>
                <th className="px-4 py-3 text-left">Mapped Task</th>
              </tr>
            </thead>
            <tbody>
              {loadingEvents && (
                <tr>
                  <td colSpan={4} className="px-4 py-6 text-slate-500">Loading events...</td>
                </tr>
              )}
              {!loadingEvents && events.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-4 py-6 text-slate-500">No events found in the selected window.</td>
                </tr>
              )}
              {events.map((event) => (
                <tr key={event.id || `${event.summary}-${event.updated ?? ''}`} className="border-t">
                  <td className="px-4 py-3">
                    <p className="font-semibold text-slate-900">{event.summary}</p>
                    {event.htmlLink && (
                      <a
                        href={event.htmlLink}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs text-blue-600 hover:text-blue-700"
                      >
                        Open in Google Calendar
                      </a>
                    )}
                  </td>
                  <td className="px-4 py-3 text-slate-700">{formatDateTime(event)}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`text-xs px-2 py-1 rounded-md font-semibold ${
                        event.syncedTask ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
                      }`}
                    >
                      {event.syncedTask ? 'Synced to Task' : 'Not Mapped Yet'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    {event.syncedTask ? `${event.syncedTask.title} (${event.syncedTask.ownerName})` : '-'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
