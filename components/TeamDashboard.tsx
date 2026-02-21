'use client';

import { useEffect, useState, useMemo } from 'react';
import { Users, Clock, AlertTriangle, ChevronRight } from 'lucide-react'; // Basic icons
import Link from 'next/link';

interface TeamMemberSummary {
  id: string;
  name: string;
  email: string;
  role: string;
  availableHoursNext7Days: number;
  loadHoursNext7Days: number;
  workloadScore: number;
  overloaded: boolean;
}

export function TeamDashboard() {
  const [members, setMembers] = useState<TeamMemberSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    fetch('/api/team/summary')
      .then((res) => {
        if (!res.ok) throw new Error('Failed to load');
        return res.json();
      })
      .then(setMembers)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  // Aggregates for the "KPI Cards"
  const stats = useMemo(() => {
    const totalLoad = members.reduce((acc, m) => acc + m.loadHoursNext7Days, 0);
    const avgScore = members.length ? members.reduce((acc, m) => acc + m.workloadScore, 0) / members.length : 0;
    const overloadedCount = members.filter(m => m.overloaded).length;
    return { totalLoad, avgScore, overloadedCount };
  }, [members]);

  if (loading) return <div className="p-8 text-center animate-pulse text-gray-400">Loading Dashboard...</div>;
  if (error) return <div className="p-4 bg-red-50 text-red-600 rounded-lg">{error}</div>;

  return (
    <div className="p-6 bg-[#F8FAFC] min-h-screen space-y-6">
      {/* Header */}
      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold text-slate-800">Team Workload Overview</h1>
        <button className="bg-blue-600 text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-blue-700 transition">
          + Add Member
        </button>
      </div>

      {/* KPI Cards Row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100">
          <div className="flex items-center gap-4">
            <div className="p-3 bg-blue-50 rounded-xl text-blue-600"><Users size={20} /></div>
            <div>
              <p className="text-sm text-slate-500 font-medium">Total Members</p>
              <h3 className="text-2xl font-bold">{members.length}</h3>
            </div>
          </div>
        </div>
        <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100">
          <div className="flex items-center gap-4">
            <div className="p-3 bg-amber-50 rounded-xl text-amber-600"><Clock size={20} /></div>
            <div>
              <p className="text-sm text-slate-500 font-medium">Total Weekly Load</p>
              <h3 className="text-2xl font-bold">{stats.totalLoad.toFixed(1)}h</h3>
            </div>
          </div>
        </div>
        <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100">
          <div className="flex items-center gap-4">
            <div className="p-3 bg-red-50 rounded-xl text-red-600"><AlertTriangle size={20} /></div>
            <div>
              <p className="text-sm text-slate-500 font-medium">Overloaded Staff</p>
              <h3 className="text-2xl font-bold text-red-600">{stats.overloadedCount}</h3>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Load Distribution Chart (Tailwind-style Bars) */}
        <div className="lg:col-span-1 bg-white p-6 rounded-2xl shadow-sm border border-slate-100">
          <h2 className="font-bold text-slate-800 mb-4">Workload Distribution</h2>
          <div className="space-y-4">
            {members.slice(0, 5).map(m => (
              <div key={m.id}>
                <div className="flex justify-between text-xs font-medium mb-1">
                  <span>{m.name}</span>
                  <span>{Math.round((m.loadHoursNext7Days / m.availableHoursNext7Days) * 100)}%</span>
                </div>
                <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                  <div 
                    className={`h-full rounded-full transition-all duration-500 ${m.overloaded ? 'bg-red-500' : 'bg-blue-500'}`}
                    style={{ width: `${Math.min((m.loadHoursNext7Days / m.availableHoursNext7Days) * 100, 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Detailed Table Section */}
        <div className="lg:col-span-2 bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
          <div className="p-6 border-b border-slate-100 flex justify-between items-center">
            <h2 className="font-bold text-slate-800">Team Details</h2>
            <button className="text-blue-600 text-sm font-semibold">View All</button>
          </div>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-slate-400 text-left border-b border-slate-50">
                <th className="px-6 py-4 font-semibold uppercase tracking-wider text-[10px]">Member</th>
                <th className="px-6 py-4 font-semibold uppercase tracking-wider text-[10px]">Role</th>
                <th className="px-6 py-4 font-semibold uppercase tracking-wider text-[10px]">Status</th>
                <th className="px-6 py-4 font-semibold uppercase tracking-wider text-[10px] text-right">Score</th>
                <th className="px-6 py-4"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {members.map((m) => (
                <tr key={m.id} className="hover:bg-slate-50 transition">
                  <td className="px-6 py-4">
                    <div className="font-semibold text-slate-700">{m.name}</div>
                    <div className="text-xs text-slate-400">{m.email}</div>
                  </td>
                  <td className="px-6 py-4 text-slate-600">{m.role}</td>
                  <td className="px-6 py-4">
                    <span className={`px-2 py-1 rounded-full text-[10px] font-bold uppercase ${
                      m.overloaded ? 'bg-red-100 text-red-600' : 'bg-green-100 text-green-600'
                    }`}>
                      {m.overloaded ? 'Overloaded' : 'Optimal'}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-right font-mono font-bold text-slate-700">
                    {m.workloadScore.toFixed(2)}
                  </td>
                  <td className="px-6 py-4 text-right">
                    <Link href={`/users/${m.id}`} className="text-slate-300 hover:text-blue-600 transition">
                      <ChevronRight size={18} />
                    </Link>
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