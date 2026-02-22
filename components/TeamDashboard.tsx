'use client';

import { useMemo, useState, useEffect } from 'react';
import Link from 'next/link';
import { SyncGoogleCalendarButton } from '@/components/SyncGoogleCalendarButton';

const IconTrendingUp = () => <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-emerald-500"><polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/></svg>;
const IconAlert = () => <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-rose-500"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>;

type TeamSummary = {
  id: string;
  name: string;
  email: string;
  role: string;
  availableHoursNext7Days: number;
  loadHoursNext7Days: number;
  workloadScore: number;
  overloaded: boolean;
};

type BackendUser = {
  id: string;
  name: string;
  email: string;
  role: string;
};

export function TeamDashboard() {
  const [addingMember, setAddingMember] = useState(false);
  const [users, setUsers] = useState<BackendUser[]>([]);
  const [summary, setSummary] = useState<TeamSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const memberUsers = useMemo(
    () => users.filter((u) => u.role.toLowerCase() !== 'manager'),
    [users]
  );

  useEffect(() => {
    async function loadDashboardData() {
      setLoading(true);
      setError(null);

      try {
        const [usersRes, summaryRes] = await Promise.all([
          fetch('/api/users'),
          fetch('/api/team/summary'),
        ]);

        const usersPayload = await usersRes.json().catch(() => null);
        const summaryPayload = await summaryRes.json().catch(() => null);

        if (!usersRes.ok) {
          throw new Error(
            (usersPayload as { error?: string } | null)?.error ??
              `Failed to load users (${usersRes.status})`
          );
        }

        if (!summaryRes.ok) {
          throw new Error(
            (summaryPayload as { error?: string } | null)?.error ??
              `Failed to load team summary (${summaryRes.status})`
          );
        }

        setUsers(Array.isArray(usersPayload) ? usersPayload : []);
        setSummary(Array.isArray(summaryPayload) ? summaryPayload : []);
      } catch (e) {
        const message =
          e instanceof Error ? e.message : 'Failed to load dashboard data';
        setError(message);
        setUsers([]);
        setSummary([]);
      } finally {
        setLoading(false);
      }
    }

    void loadDashboardData();
  }, []);

  const summaryByUserId = useMemo(() => {
    const map = new Map<string, TeamSummary>();
    for (const s of summary) {
      map.set(s.id, s);
    }
    return map;
  }, [summary]);

  const memberSummaries = useMemo(
    () =>
      memberUsers
        .map((u) => summaryByUserId.get(u.id))
        .filter((s): s is TeamSummary => Boolean(s)),
    [memberUsers, summaryByUserId]
  );

  const averageWorkloadPct = useMemo(() => {
    if (memberSummaries.length === 0) return null;
    const avg = memberSummaries.reduce((acc, u) => acc + u.workloadScore, 0) / memberSummaries.length;
    return Math.round(avg * 100);
  }, [memberSummaries]);

  const totalLoadHours = useMemo(() => {
    if (memberSummaries.length === 0) return null;
    return memberSummaries.reduce((acc, u) => acc + u.loadHoursNext7Days, 0);
  }, [memberSummaries]);

  const overloadedUsers = useMemo(() => {
    if (memberSummaries.length === 0) return null;
    return memberSummaries.filter((u) => u.overloaded).length;
  }, [memberSummaries]);

  async function addMember() {
    const name = prompt('New member name:');
    if (!name) return;

    const email = prompt('New member email:');
    if (!email) return;

    const password = prompt('Temporary password:');
    if (!password) return;

    const roleInput = (prompt('Role (member or manager):', 'member') ?? 'member').toLowerCase();
    const role = roleInput === 'manager' ? 'manager' : 'member';

    setAddingMember(true);
    try {
      const res = await fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, password, role }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        alert(err.error ?? 'Failed to add member');
        return;
      }

      alert('Member added');
      window.location.reload();
    } finally {
      setAddingMember(false);
    }
  }

  return (
    <div className="bg-[#F8FAFC] min-h-screen p-8 space-y-8">
      {/* Header */}
      <div className="max-w-7xl mx-auto flex justify-between items-end">
        <div>
          <h1 className="text-3xl font-bold text-slate-900 tracking-tight">Team Intelligence</h1>
          <p className="text-slate-500 mt-1 font-medium">Real-time capacity and ML-predicted bottlenecks.</p>
        </div>
        <div className="flex gap-3">
          <button className="bg-white border border-slate-200 text-slate-600 px-5 py-2.5 rounded-2xl font-bold text-sm shadow-sm hover:bg-slate-50 transition">Export PDF</button>
          <SyncGoogleCalendarButton />
          <button
            onClick={addMember}
            disabled={addingMember}
            className="bg-emerald-600 text-white px-5 py-2.5 rounded-2xl font-bold text-sm shadow-lg shadow-emerald-200 hover:bg-emerald-700 transition disabled:opacity-60"
          >
            {addingMember ? 'Adding...' : 'Add Member'}
          </button>
          <Link href="/availability" className="bg-blue-600 text-white px-5 py-2.5 rounded-2xl font-bold text-sm shadow-lg shadow-blue-200 hover:bg-blue-700 transition">
            Update Availability
          </Link>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="max-w-7xl mx-auto grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white p-6 rounded-[32px] shadow-sm border border-slate-100 flex items-center justify-between">
          <div>
            <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Avg Workload</p>
            {averageWorkloadPct === null ? (
              <h3 className="text-3xl font-bold text-slate-900">{memberUsers.length}<span className="text-sm text-slate-300"> users</span></h3>
            ) : (
              <h3 className="text-3xl font-bold text-slate-900">{averageWorkloadPct}<span className="text-lg text-slate-300">%</span></h3>
            )}
          </div>
          <div className="p-3 bg-emerald-50 rounded-2xl"><IconTrendingUp /></div>
        </div>
        <div className="bg-white p-6 rounded-[32px] shadow-sm border border-slate-100 flex items-center justify-between">
          <div>
            <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Load Next 7 Days</p>
            {totalLoadHours === null ? (
              <h3 className="text-3xl font-bold text-slate-900">{memberUsers.length}<span className="text-sm text-slate-300"> members</span></h3>
            ) : (
              <h3 className="text-3xl font-bold text-slate-900">{totalLoadHours.toFixed(1)}<span className="text-sm text-slate-300">h</span></h3>
            )}
          </div>
          <div className="p-3 bg-blue-50 rounded-2xl">
             <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-blue-500"><rect width="18" height="18" x="3" y="3" rx="2" /><path d="M3 9h18"/><path d="M9 21V9"/></svg>
          </div>
        </div>
        <div className="bg-white p-6 rounded-[32px] shadow-sm border border-slate-100 flex items-center justify-between ring-2 ring-rose-500/10">
          <div>
            <p className="text-[10px] font-black text-rose-400 uppercase tracking-widest mb-1">Burnout Risk</p>
            {overloadedUsers === null ? (
              <h3 className="text-3xl font-bold text-rose-600">- <span className="text-sm font-medium text-rose-400">No summary</span></h3>
            ) : (
              <h3 className="text-3xl font-bold text-rose-600">{overloadedUsers} <span className="text-sm font-medium text-rose-400">Users</span></h3>
            )}
          </div>
          <div className="p-3 bg-rose-50 rounded-2xl"><IconAlert /></div>
        </div>
      </div>

      {/* Team Table */}
      <div className="max-w-7xl mx-auto bg-white rounded-[32px] shadow-xl shadow-slate-200/50 border border-slate-50 overflow-hidden">
        <table className="w-full text-left">
          <thead>
            <tr className="bg-slate-50/50 text-[10px] font-black text-slate-400 uppercase tracking-widest">
              <th className="px-8 py-5">Team Member</th>
              <th className="px-4 py-5">Role</th>
              <th className="px-4 py-5 text-center">Capacity</th>
              <th className="px-4 py-5 text-center">Workload Score</th>
              <th className="px-8 py-5 text-right">Profile</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-50">
            {loading && (
              <tr>
                <td colSpan={5} className="px-8 py-6 text-sm text-slate-500">
                  Loading team members...
                </td>
              </tr>
            )}
            {!loading && !error && memberUsers.length === 0 && (
              <tr>
                <td colSpan={5} className="px-8 py-6 text-sm text-slate-500">
                  No team members found.
                </td>
              </tr>
            )}
            {!loading && error && (
              <tr>
                <td colSpan={5} className="px-8 py-6 text-sm text-rose-600">
                  {error}
                </td>
              </tr>
            )}
            {memberUsers.map((u) => {
              const s = summaryByUserId.get(u.id);
              const workloadScore = s?.workloadScore ?? 0;
              const overloaded = s?.overloaded ?? false;
              const capacityPct = Math.max(0, Math.min(100, Math.round(workloadScore * 100)));
              return (
                <tr key={u.id} className="hover:bg-slate-50/80 transition-colors group">
                  <td className="px-8 py-6">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-full bg-slate-200 border-2 border-white shadow-sm flex items-center justify-center text-xs font-bold text-slate-600">
                        {u.name.slice(0, 2).toUpperCase()}
                      </div>
                      <div>
                        <p className="font-bold text-slate-800">{u.name}</p>
                        <p className="text-xs text-slate-400">{u.email}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-6 text-sm font-medium text-slate-600">{u.role}</td>
                  <td className="px-4 py-6">
                    <div className="w-24 h-2 bg-slate-100 rounded-full mx-auto overflow-hidden">
                      <div className={`h-full ${overloaded ? 'bg-rose-500' : 'bg-blue-500'}`} style={{ width: `${capacityPct}%` }} />
                    </div>
                  </td>
                  <td className="px-4 py-6 text-center">
                    <span className={`px-2 py-1 rounded-lg text-[10px] font-black ${overloaded ? 'bg-rose-50 text-rose-600' : 'bg-purple-50 text-purple-600'}`}>
                      {workloadScore.toFixed(2)}
                    </span>
                  </td>
                  <td className="px-8 py-6 text-right">
                    <Link href={`/users/${u.id}`} className="text-slate-300 group-hover:text-blue-600 transition-colors">
                      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="m9 18 6-6-6-6"/></svg>
                    </Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
