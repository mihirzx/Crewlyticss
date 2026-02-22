'use client';

import { useEffect, useMemo, useState } from 'react';

type User = {
  id: string;
  name: string;
  email: string;
  role: string;
};

type AvailabilityBlock = {
  id: string;
  userId: string;
  startDateTime: string;
  endDateTime: string;
  type: 'work' | 'pto' | string;
  user?: User;
};

type TeamSummary = {
  id: string;
  name: string;
  workloadScore: number;
  overloaded: boolean;
};

function dateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatShortDate(d: Date): string {
  return d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}

function formatTime(dateStr: string): string {
  return new Date(dateStr).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

export function AvailabilityCalendar() {
  const [users, setUsers] = useState<User[]>([]);
  const [blocks, setBlocks] = useState<AvailabilityBlock[]>([]);
  const [summary, setSummary] = useState<TeamSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([fetch('/api/users'), fetch('/api/availability'), fetch('/api/team/summary')])
      .then(async ([usersRes, blocksRes, summaryRes]) => {
        const usersData = await usersRes.json().catch(() => []);
        const blocksData = await blocksRes.json().catch(() => []);
        const summaryData = await summaryRes.json().catch(() => []);

        if (!usersRes.ok || !blocksRes.ok || !summaryRes.ok) {
          throw new Error('Failed to load availability data');
        }

        setUsers(Array.isArray(usersData) ? usersData : []);
        setBlocks(Array.isArray(blocksData) ? blocksData : []);
        setSummary(Array.isArray(summaryData) ? summaryData : []);
      })
      .catch((e: unknown) => {
        const message = e instanceof Error ? e.message : 'Failed to load availability data';
        setError(message);
      })
      .finally(() => setLoading(false));
  }, []);

  const memberUsers = useMemo(
    () =>
      users
        .filter((u) => u.role.toLowerCase() !== 'manager')
        .sort((a, b) => a.name.localeCompare(b.name)),
    [users]
  );

  const next7Days = useMemo(() => {
    const today = new Date();
    const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return d;
    });
  }, []);

  const blocksByUserAndDay = useMemo(() => {
    const map = new Map<string, AvailabilityBlock[]>();

    for (const b of blocks) {
      const day = dateKey(new Date(b.startDateTime));
      const key = `${b.userId}|${day}`;
      const existing = map.get(key);
      if (existing) {
        existing.push(b);
      } else {
        map.set(key, [b]);
      }
    }

    for (const val of map.values()) {
      val.sort((a, b) => new Date(a.startDateTime).getTime() - new Date(b.startDateTime).getTime());
    }

    return map;
  }, [blocks]);

  const summaryByUser = useMemo(() => {
    const map = new Map<string, TeamSummary>();
    for (const s of summary) map.set(s.id, s);
    return map;
  }, [summary]);

  const todayKey = dateKey(new Date());
  const todayBlocks = useMemo(
    () => blocks.filter((b) => dateKey(new Date(b.startDateTime)) === todayKey),
    [blocks, todayKey]
  );
  const todayWorkCount = todayBlocks.filter((b) => b.type === 'work').length;
  const todayPtoCount = todayBlocks.filter((b) => b.type === 'pto').length;

  const reassignmentSuggestions = useMemo(() => {
    const overloaded = summary.filter((s) => s.overloaded).sort((a, b) => b.workloadScore - a.workloadScore);
    const underUtilized = summary.filter((s) => s.workloadScore < 0.7).sort((a, b) => a.workloadScore - b.workloadScore);

    if (overloaded.length === 0 || underUtilized.length === 0) return [];

    return overloaded.slice(0, 6).map((src, idx) => {
      const dst = underUtilized[idx % underUtilized.length];
      const moveCount = src.workloadScore > 1.2 ? 2 : 1;
      return {
        from: src.name,
        to: dst.name,
        moveCount,
        fromScore: src.workloadScore,
        toScore: dst.workloadScore,
      };
    });
  }, [summary]);

  if (loading) {
    return <div className="text-slate-500">Loading availability calendar...</div>;
  }

  if (error) {
    return <div className="text-red-600">{error}</div>;
  }

  return (
    <div className="space-y-8">
      <div className="max-w-7xl mx-auto grid grid-cols-1 md:grid-cols-4 gap-6">
        <div className="bg-white p-6 rounded-[32px] shadow-sm border border-slate-100">
          <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Team Members</p>
          <h3 className="text-3xl font-bold text-slate-900">{memberUsers.length}</h3>
        </div>
        <div className="bg-white p-6 rounded-[32px] shadow-sm border border-slate-100">
          <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Today Work Blocks</p>
          <h3 className="text-3xl font-bold text-slate-900">{todayWorkCount}</h3>
        </div>
        <div className="bg-white p-6 rounded-[32px] shadow-sm border border-slate-100">
          <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Today PTO Blocks</p>
          <h3 className="text-3xl font-bold text-slate-900">{todayPtoCount}</h3>
        </div>
        <div className="bg-white p-6 rounded-[32px] shadow-sm border border-slate-100">
          <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Reassignment Signals</p>
          <h3 className="text-3xl font-bold text-slate-900">{reassignmentSuggestions.length}</h3>
        </div>
      </div>

      <div className="max-w-7xl mx-auto bg-white rounded-[32px] shadow-xl shadow-slate-200/50 border border-slate-50 overflow-hidden">
        <div className="px-8 py-6 border-b border-slate-100">
          <h2 className="text-lg font-bold text-slate-900">7-Day Availability Calendar</h2>
          <p className="text-sm text-slate-500 mt-1">Single-glance view of each teammate&apos;s work/PTO blocks.</p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="bg-slate-50/60 text-[10px] font-black text-slate-400 uppercase tracking-widest">
                <th className="px-6 py-4 min-w-[220px]">Team Member</th>
                {next7Days.map((d) => (
                  <th key={dateKey(d)} className="px-4 py-4 min-w-[180px]">
                    {formatShortDate(d)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {memberUsers.map((u) => {
                const s = summaryByUser.get(u.id);
                return (
                  <tr key={u.id} className="align-top">
                    <td className="px-6 py-5">
                      <p className="font-bold text-slate-800">{u.name}</p>
                      <p className="text-xs text-slate-400">{u.email}</p>
                      {s && (
                        <p className="text-xs mt-2">
                          <span
                            className={`px-2 py-1 rounded-md font-semibold ${
                              s.overloaded ? 'bg-rose-50 text-rose-600' : 'bg-emerald-50 text-emerald-700'
                            }`}
                          >
                            Load {s.workloadScore.toFixed(2)}
                          </span>
                        </p>
                      )}
                    </td>
                    {next7Days.map((d) => {
                      const key = `${u.id}|${dateKey(d)}`;
                      const dayBlocks = blocksByUserAndDay.get(key) ?? [];
                      return (
                        <td key={key} className="px-4 py-4">
                          <div className="space-y-2">
                            {dayBlocks.length === 0 && (
                              <span className="text-xs text-slate-300">No blocks</span>
                            )}
                            {dayBlocks.map((b) => (
                              <div
                                key={b.id}
                                className={`text-xs px-2 py-1 rounded-lg border ${
                                  b.type === 'pto'
                                    ? 'bg-rose-50 border-rose-100 text-rose-700'
                                    : 'bg-blue-50 border-blue-100 text-blue-700'
                                }`}
                              >
                                <span className="font-semibold uppercase">{b.type}</span>{' '}
                                {formatTime(b.startDateTime)}-{formatTime(b.endDateTime)}
                              </div>
                            ))}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className="max-w-7xl mx-auto bg-white rounded-[32px] shadow-sm border border-slate-100 p-6">
        <h3 className="text-sm font-black text-slate-500 uppercase tracking-widest mb-4">Reassignment Logic (Suggested)</h3>
        <div className="space-y-2">
          {reassignmentSuggestions.length === 0 && (
            <p className="text-sm text-slate-500">No immediate reassignments suggested.</p>
          )}
          {reassignmentSuggestions.map((s, idx) => (
            <p key={`${s.from}-${s.to}-${idx}`} className="text-sm text-slate-700">
              Move <span className="font-bold">{s.moveCount}</span> near-term task{ s.moveCount > 1 ? 's' : '' } from{' '}
              <span className="font-semibold">{s.from}</span> (load {s.fromScore.toFixed(2)}) to{' '}
              <span className="font-semibold">{s.to}</span> (load {s.toScore.toFixed(2)}).
            </p>
          ))}
        </div>
      </div>
    </div>
  );
}
