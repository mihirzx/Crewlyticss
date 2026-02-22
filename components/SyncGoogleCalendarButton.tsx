'use client';

import { useEffect, useState } from 'react';

type StatusResponse = {
  connected: boolean;
  updatedAt?: string | null;
};

export function SyncGoogleCalendarButton() {
  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/google/status')
      .then((res) => res.json())
      .then((data: StatusResponse) => {
        setConnected(Boolean(data.connected));
      })
      .catch(() => {
        setConnected(false);
      })
      .finally(() => {
        setLoading(false);
      });
  }, []);

  const label = loading
    ? 'Checking Calendar...'
    : connected
      ? 'Open Calendar Sync'
      : 'Sync Google Calendar';
  const href = connected ? '/calendar' : '/api/google/auth';

  return (
    <a
      href={href}
      className="bg-white border border-slate-200 text-slate-600 px-5 py-2.5 rounded-2xl font-bold text-sm shadow-sm hover:bg-slate-50 transition"
    >
      {label}
    </a>
  );
}
