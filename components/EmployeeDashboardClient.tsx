'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';

type EmployeeTask = {
  id: string;
  title: string;
  status: string;
  complexity: number;
  dueDate: string | null;
};

export function EmployeeDashboardClient({
  initialTasks,
}: {
  initialTasks: EmployeeTask[];
}) {
  const [tasks, setTasks] = useState<EmployeeTask[]>(initialTasks);
  const [savingTaskId, setSavingTaskId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const activeTasks = useMemo(
    () => tasks.filter((t) => t.status !== 'done'),
    [tasks]
  );

  const dueSoon = useMemo(
    () =>
      activeTasks.filter((t) => {
        if (!t.dueDate) return false;
        const days =
          (new Date(t.dueDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24);
        return days <= 2;
      }).length,
    [activeTasks]
  );

  async function markDone(taskId: string) {
    setSavingTaskId(taskId);
    setError(null);
    try {
      const res = await fetch(`/api/tasks/${taskId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'done' }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error ?? 'Failed to update task');
      }

      setTasks((prev) =>
        prev.map((t) => (t.id === taskId ? { ...t, status: 'done' } : t))
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to update task');
    } finally {
      setSavingTaskId(null);
    }
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-700 text-sm rounded-xl p-3">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white border rounded-2xl p-5">
          <p className="text-xs font-black text-slate-400 uppercase tracking-widest">
            Active Tasks
          </p>
          <p className="text-3xl font-bold text-slate-900 mt-2">
            {activeTasks.length}
          </p>
        </div>
        <div className="bg-white border rounded-2xl p-5">
          <p className="text-xs font-black text-slate-400 uppercase tracking-widest">
            Due In 48h
          </p>
          <p className="text-3xl font-bold text-slate-900 mt-2">{dueSoon}</p>
        </div>
      </div>

      <div className="bg-white border rounded-2xl p-6">
        <div className="flex justify-between items-center mb-4">
          <h2 className="text-lg font-bold text-slate-900">My Tasks</h2>
          <Link
            href="/calendar"
            className="text-sm text-blue-600 hover:text-blue-700 font-semibold"
          >
            Open Calendar Sync
          </Link>
        </div>

        <div className="space-y-3">
          {tasks.length === 0 && (
            <p className="text-sm text-slate-500">No tasks assigned yet.</p>
          )}

          {tasks.map((task) => (
            <div
              key={task.id}
              className="p-4 rounded-xl border border-slate-100 hover:bg-slate-50 transition"
            >
              <div className="flex justify-between items-center gap-4">
                <div>
                  <p
                    className={`font-semibold ${
                      task.status === 'done'
                        ? 'text-slate-400 line-through'
                        : 'text-slate-900'
                    }`}
                  >
                    {task.title}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    {task.status.replace(/_/g, ' ')} • Complexity {task.complexity}
                    /5
                    {task.dueDate
                      ? ` • Due ${new Date(task.dueDate).toLocaleDateString()}`
                      : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Link
                    href={`/tasks/${task.id}`}
                    className="text-xs font-semibold text-blue-600 hover:text-blue-700 px-2 py-1"
                  >
                    View
                  </Link>
                  {task.status !== 'done' && (
                    <button
                      onClick={() => markDone(task.id)}
                      disabled={savingTaskId === task.id}
                      className="text-xs font-semibold bg-emerald-600 text-white rounded-lg px-3 py-1.5 disabled:opacity-60"
                    >
                      {savingTaskId === task.id ? 'Saving...' : 'Mark Done'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
