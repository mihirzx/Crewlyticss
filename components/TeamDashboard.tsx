'use client';

import { useEffect, useState } from 'react';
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

  if (loading) return <p className="text-gray-600">Loading...</p>;
  if (error) return <p className="text-red-600">{error}</p>;

  return (
    <div>
      <table className="w-full border border-gray-200 rounded-lg overflow-hidden">
        <thead className="bg-gray-100">
          <tr>
            <th className="text-left px-4 py-2 font-medium">Name</th>
            <th className="text-left px-4 py-2 font-medium">Email</th>
            <th className="text-left px-4 py-2 font-medium">Role</th>
            <th className="text-right px-4 py-2 font-medium">Available (hrs)</th>
            <th className="text-right px-4 py-2 font-medium">Load (hrs)</th>
            <th className="text-right px-4 py-2 font-medium">Score</th>
            <th className="text-center px-4 py-2 font-medium">Overloaded</th>
          </tr>
        </thead>
        <tbody>
          {members.map((m) => (
            <tr
              key={m.id}
              className={`border-t border-gray-200 hover:bg-gray-50 ${
                m.overloaded ? 'bg-red-50' : ''
              }`}
            >
              <td className="px-4 py-2">
                <Link
                  href={`/users/${m.id}`}
                  className="text-blue-600 hover:underline font-medium"
                >
                  {m.name}
                </Link>
              </td>
              <td className="px-4 py-2 text-gray-600">{m.email}</td>
              <td className="px-4 py-2">{m.role}</td>
              <td className="px-4 py-2 text-right">
                {m.availableHoursNext7Days.toFixed(1)}
              </td>
              <td className="px-4 py-2 text-right">
                {m.loadHoursNext7Days.toFixed(1)}
              </td>
              <td className="px-4 py-2 text-right">
                {m.workloadScore.toFixed(2)}
              </td>
              <td className="px-4 py-2 text-center">
                {m.overloaded ? (
                  <span className="text-red-600 font-medium">Yes</span>
                ) : (
                  <span className="text-gray-400">No</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
