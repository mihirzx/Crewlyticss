'use client';

import { useState } from 'react';

interface Skill {
  id: string;
  name: string;
}

interface Owner {
  id: string;
  name: string;
  email: string;
}

interface Task {
  id: string;
  title: string;
  description: string | null;
  ownerId: string;
  owner: Owner;
  status: string;
  dueDate: string | null;
  estimatedHours: number;
  complexity: number;
  taskSkills: { skill: Skill }[];
}

interface Suggestion {
  userId: string;
  userName?: string;
  skillMatchCount: number;
  matchedSkillNames: string[];
  currentWorkloadScore: number;
  projectedWorkloadScoreAfter: number;
}

interface TaskDetailClientProps {
  task: Task;
}

export function TaskDetailClient({ task }: TaskDetailClientProps) {
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);
  const [hasFetched, setHasFetched] = useState(false);
  const [selectedCandidate, setSelectedCandidate] = useState<string | null>(null);
  const [reassigning, setReassigning] = useState(false);

  async function loadSuggestions() {
    setLoadingSuggestions(true);
    try {
      const res = await fetch(`/api/tasks/${task.id}/suggestions`);
      if (res.ok) {
        const data = await res.json();
        setSuggestions(data);
      }
      setHasFetched(true);
    } finally {
      setLoadingSuggestions(false);
    }
  }

  async function handleReassign() {
    if (!selectedCandidate) return;
    setReassigning(true);
    try {
      const res = await fetch(`/api/tasks/${task.id}/reassign`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ newOwnerId: selectedCandidate }),
      });
      if (res.ok) {
        window.location.href = `/tasks/${task.id}`;
        window.location.reload();
      }
    } finally {
      setReassigning(false);
    }
  }

  return (
    <div className="space-y-8 max-w-2xl">
      <section>
        <h2 className="text-lg font-medium mb-2">Task Info</h2>
        <dl className="space-y-1 text-sm">
          <div>
            <dt className="text-gray-500">Owner</dt>
            <dd>{task.owner.name} ({task.owner.email})</dd>
          </div>
          <div>
            <dt className="text-gray-500">Status</dt>
            <dd>{task.status}</dd>
          </div>
          <div>
            <dt className="text-gray-500">Due</dt>
            <dd>{task.dueDate ? new Date(task.dueDate).toLocaleDateString() : '—'}</dd>
          </div>
          <div>
            <dt className="text-gray-500">Est. Hours</dt>
            <dd>{task.estimatedHours}</dd>
          </div>
          <div>
            <dt className="text-gray-500">Complexity</dt>
            <dd>{task.complexity}/5</dd>
          </div>
          {task.description && (
            <div>
              <dt className="text-gray-500">Description</dt>
              <dd>{task.description}</dd>
            </div>
          )}
          {task.taskSkills.length > 0 && (
            <div>
              <dt className="text-gray-500">Skills</dt>
              <dd>{task.taskSkills.map((ts) => ts.skill.name).join(', ')}</dd>
            </div>
          )}
        </dl>
      </section>

      <section>
        <h2 className="text-lg font-medium mb-2">Reassignment</h2>
        <button
          onClick={loadSuggestions}
          disabled={loadingSuggestions}
          className="bg-blue-600 text-white px-4 py-2 rounded hover:bg-blue-700 disabled:opacity-50 mb-4"
        >
          {loadingSuggestions ? 'Loading...' : 'Suggest Reassignment'}
        </button>

        {suggestions.length > 0 && (
          <div className="border border-gray-200 rounded-lg overflow-hidden">
            <table className="w-full">
              <thead className="bg-gray-100">
                <tr>
                  <th className="text-left px-4 py-2">Candidate</th>
                  <th className="text-left px-4 py-2">Skills</th>
                  <th className="text-right px-4 py-2">Current Score</th>
                  <th className="text-right px-4 py-2">After</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {suggestions.map((s) => (
                  <tr key={s.userId} className="border-t border-gray-200">
                    <td className="px-4 py-2">{s.userName ?? s.userId}</td>
                    <td className="px-4 py-2">
                      {s.matchedSkillNames.join(', ')} ({s.skillMatchCount})
                    </td>
                    <td className="px-4 py-2 text-right">
                      {s.currentWorkloadScore.toFixed(2)}
                    </td>
                    <td className="px-4 py-2 text-right">
                      {s.projectedWorkloadScoreAfter.toFixed(2)}
                    </td>
                    <td className="px-4 py-2">
                      <button
                        onClick={() => setSelectedCandidate(s.userId)}
                        className={`text-sm px-2 py-1 rounded ${
                          selectedCandidate === s.userId
                            ? 'bg-blue-600 text-white'
                            : 'bg-gray-200 hover:bg-gray-300'
                        }`}
                      >
                        Select
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {selectedCandidate && (
              <div className="p-4 bg-gray-50 border-t">
                <button
                  onClick={handleReassign}
                  disabled={reassigning}
                  className="bg-green-600 text-white px-4 py-2 rounded hover:bg-green-700 disabled:opacity-50"
                >
                  {reassigning ? 'Reassigning...' : 'Reassign'}
                </button>
              </div>
            )}
          </div>
        )}
        {!loadingSuggestions && suggestions.length === 0 && (
          <p className="text-gray-500 text-sm">
            {hasFetched ? 'No candidates found.' : 'Click &quot;Suggest Reassignment&quot; to see candidates.'}
          </p>
        )}
      </section>
    </div>
  );
}
