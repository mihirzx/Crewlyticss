'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';

interface Skill {
  id: string;
  name: string;
}

interface Task {
  id: string;
  title: string;
  status: string;
  dueDate: string | null;
  estimatedHours: number;
  complexity: number;
  taskSkills: { skill: Skill }[];
}

interface AvailabilityBlock {
  id: string;
  startDateTime: string;
  endDateTime: string;
  type: string;
}

interface User {
  id: string;
  name: string;
  email: string;
  role: string;
  userSkills: { skill: Skill }[];
  ownedTasks: Task[];
  availabilityBlocks: AvailabilityBlock[];
}

interface UserDetailClientProps {
  user: User;
  skills: Skill[];
}

export function UserDetailClient({ user, skills }: UserDetailClientProps) {
  const [tasks, setTasks] = useState<Task[]>(user.ownedTasks);
  const [blocks, setBlocks] = useState<AvailabilityBlock[]>(user.availabilityBlocks);
  const [workload, setWorkload] = useState<{
    availableHours: number;
    loadHours: number;
    score: number;
    overloaded: boolean;
  } | null>(null);

  useEffect(() => {
    fetch(`/api/team/summary`)
      .then((res) => res.json())
      .then((summaries: { id: string; availableHoursNext7Days: number; loadHoursNext7Days: number; workloadScore: number; overloaded: boolean }[]) => {
        const s = summaries.find((x) => x.id === user.id);
        if (s) {
          setWorkload({
            availableHours: s.availableHoursNext7Days,
            loadHours: s.loadHoursNext7Days,
            score: s.workloadScore,
            overloaded: s.overloaded,
          });
        }
      })
      .catch(() => {});
  }, [user.id]);

  async function addTask() {
    const title = prompt('Task title:');
    if (!title) return;
    const res = await fetch('/api/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title,
        ownerId: user.id,
        status: 'todo',
        estimatedHours: 1,
        complexity: 1,
      }),
    });
    if (res.ok) {
      const t = await res.json();
      setTasks((prev) => [t, ...prev]);
    }
  }

  async function deleteTask(taskId: string) {
    if (!confirm('Delete this task?')) return;
    const res = await fetch(`/api/tasks/${taskId}`, { method: 'DELETE' });
    if (res.ok) {
      setTasks((prev) => prev.filter((t) => t.id !== taskId));
    }
  }

  async function addAvailability() {
    const startStr = prompt('Start (YYYY-MM-DDTHH:mm):');
    const endStr = prompt('End (YYYY-MM-DDTHH:mm):');
    const type = prompt('Type (work or pto):') ?? 'work';
    if (!startStr || !endStr) return;
    const res = await fetch('/api/availability', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId: user.id,
        startDateTime: new Date(startStr).toISOString(),
        endDateTime: new Date(endStr).toISOString(),
        type: type === 'pto' ? 'pto' : 'work',
      }),
    });
    if (res.ok) {
      const b = await res.json();
      setBlocks((prev) => [...prev, b].sort((a, b) => new Date(a.startDateTime).getTime() - new Date(b.startDateTime).getTime()));
    }
  }

  async function deleteBlock(blockId: string) {
    if (!confirm('Delete this block?')) return;
    const res = await fetch(`/api/availability/${blockId}`, { method: 'DELETE' });
    if (res.ok) {
      setBlocks((prev) => prev.filter((b) => b.id !== blockId));
    }
  }

  return (
    <div className="space-y-8">
      <section>
        <h2 className="text-lg font-medium mb-2">Workload</h2>
        {workload ? (
          <div className="flex gap-6">
            <span>Available: {workload.availableHours.toFixed(1)} hrs</span>
            <span>Load: {workload.loadHours.toFixed(1)} hrs</span>
            <span>Score: {workload.score.toFixed(2)}</span>
            {workload.overloaded && (
              <span className="text-red-600 font-medium">Overloaded</span>
            )}
          </div>
        ) : (
          <p className="text-gray-500">Loading...</p>
        )}
      </section>

      <section>
        <div className="flex justify-between items-center mb-2">
          <h2 className="text-lg font-medium">Tasks</h2>
          <button
            onClick={addTask}
            className="bg-blue-600 text-white px-3 py-1 rounded text-sm hover:bg-blue-700"
          >
            Add Task
          </button>
        </div>
        <ul className="border border-gray-200 rounded-lg divide-y">
          {tasks.map((t) => (
            <li key={t.id} className="flex justify-between items-center px-4 py-2">
              <Link
                href={`/tasks/${t.id}`}
                className="text-blue-600 hover:underline"
              >
                {t.title}
              </Link>
              <span className="text-gray-500 text-sm">
                {t.status} • {t.estimatedHours}h • complexity {t.complexity}
              </span>
              <button
                onClick={() => deleteTask(t.id)}
                className="text-red-600 text-sm hover:underline"
              >
                Delete
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <div className="flex justify-between items-center mb-2">
          <h2 className="text-lg font-medium">Availability Blocks</h2>
          <button
            onClick={addAvailability}
            className="bg-blue-600 text-white px-3 py-1 rounded text-sm hover:bg-blue-700"
          >
            Add Block
          </button>
        </div>
        <ul className="border border-gray-200 rounded-lg divide-y">
          {blocks.map((b) => (
            <li key={b.id} className="flex justify-between items-center px-4 py-2">
              <span>
                {new Date(b.startDateTime).toLocaleString()} –{' '}
                {new Date(b.endDateTime).toLocaleString()} ({b.type})
              </span>
              <button
                onClick={() => deleteBlock(b.id)}
                className="text-red-600 text-sm hover:underline"
              >
                Delete
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
