'use client';

import { useState } from 'react';

// New ML-specific SVG Icons
const IconBrain = () => <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-purple-500"><path d="M12 5a3 3 0 1 0-5.997.125 4 4 0 0 0-2.526 5.77 4 4 0 0 0 .52 8.105 4 4 0 0 0 7.327 1.545 4 4 0 0 0 7.327-1.545 4 4 0 0 0 .52-8.105 4 4 0 0 0-2.526-5.77A3 3 0 1 0 12 5Z"/><path d="M9 13a4.5 4.5 0 0 0 3-4"/><path d="M15 13a4.5 4.5 0 0 1-3-4"/><path d="M12 13v8"/></svg>;
const IconZap = () => <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-amber-500"><path d="M4 14.71 12 2l1 10h7l-8 12.71-1-10H4z"/></svg>;

interface Suggestion {
  userId: string;
  userName?: string;
  skillMatchCount: number;
  matchedSkillNames: string[];
  currentWorkloadScore: number;
  projectedWorkloadScoreAfter: number;
}

type TaskDetail = {
  id: string;
  title?: string;
  status?: string;
  complexity?: number;
  dueDate?: string | null;
  owner?: {
    name?: string;
  };
};

export function TaskDetailClient({
  task,
  canUseML = false,
}: {
  task: TaskDetail;
  canUseML?: boolean;
}) {
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [reassigning, setReassigning] = useState(false);

  async function loadSuggestions() {
    setLoading(true);
    try {
      const res = await fetch(`/api/tasks/${task.id}/suggestions`);
      if (res.ok) {
        const data = await res.json();
        setSuggestions(data);
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleReassign() {
    if (!selectedId) return;
    setReassigning(true);
    try {
      const res = await fetch(`/api/tasks/${task.id}/reassign`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ newOwnerId: selectedId }),
      });
      if (res.ok) {
        window.location.href = `/tasks/${task.id}`;
      }
    } finally {
      setReassigning(false);
    }
  }

  if (!canUseML) {
    return (
      <div className="bg-slate-50 rounded-3xl border border-slate-200 p-6 max-w-3xl">
        <p className="text-xs font-black text-slate-400 uppercase tracking-widest">Task Details</p>
        <h2 className="text-2xl font-bold text-slate-900 mt-2">{task.title ?? 'Task'}</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-5">
          <div className="bg-white border border-slate-200 rounded-2xl p-4">
            <p className="text-xs text-slate-500 uppercase font-bold tracking-widest">Status</p>
            <p className="text-sm font-semibold text-slate-800 mt-2">
              {(task.status ?? 'in_progress').replace(/_/g, ' ')}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-4">
            <p className="text-xs text-slate-500 uppercase font-bold tracking-widest">Complexity</p>
            <p className="text-sm font-semibold text-slate-800 mt-2">
              {task.complexity ?? 0}/5
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl p-4">
            <p className="text-xs text-slate-500 uppercase font-bold tracking-widest">Due Date</p>
            <p className="text-sm font-semibold text-slate-800 mt-2">
              {task.dueDate ? new Date(task.dueDate).toLocaleDateString() : 'Not set'}
            </p>
          </div>
        </div>
        <p className="text-sm text-slate-500 mt-5">
          Assigned by {task.owner?.name ?? 'manager'}.
        </p>
      </div>
    );
  }

  return (
    <div className="bg-[#F8FAFC] min-h-screen p-8">
      <div className="max-w-5xl mx-auto space-y-8">
        {/* ML Action Banner */}
        <div className="bg-gradient-to-r from-slate-900 to-slate-800 rounded-[32px] p-8 shadow-2xl flex items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-purple-400">
              <IconBrain />
              <span className="text-xs font-bold uppercase tracking-[0.2em]">
                Neural Reassignment Engine
              </span>
            </div>
            <h2 className="text-white text-2xl font-bold">Find the Optimal Path</h2>
            <p className="text-slate-400 text-sm max-w-md">
              Our ML model analyzes historical velocity, skill overlap, and predictive burnout risks.
            </p>
          </div>
          <button
            onClick={loadSuggestions}
            disabled={loading}
            className="bg-white text-slate-900 px-8 py-4 rounded-2xl font-bold hover:bg-purple-50 transition-all shadow-lg active:scale-95 disabled:opacity-50"
          >
            {loading ? 'Analyzing Data...' : 'Run ML Analysis'}
          </button>
        </div>

        {/* Results Grid */}
        {suggestions.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {suggestions.map((s, index) => (
              <div 
                key={s.userId}
                onClick={() => setSelectedId(s.userId)}
                className={`relative group cursor-pointer bg-white p-6 rounded-[32px] border-2 transition-all duration-300 ${
                  selectedId === s.userId ? 'border-purple-500 ring-4 ring-purple-50' : 'border-transparent hover:border-slate-200 shadow-sm'
                }`}
              >
                {/* Ranking Badge */}
                {index === 0 && (
                  <div className="absolute -top-3 -right-3 bg-purple-600 text-white text-[10px] font-black px-3 py-1 rounded-full shadow-lg z-10">
                    TOP AI PICK
                  </div>
                )}

                <div className="flex justify-between items-start mb-6">
                  <div>
                    <h3 className="text-lg font-bold text-slate-800">{s.userName}</h3>
                    <p className="text-xs text-slate-400 font-medium">
                      Skill Match: {s.skillMatchCount}
                    </p>
                  </div>
                  <div className="w-12 h-12 rounded-2xl bg-slate-50 flex items-center justify-center">
                    <div className="relative w-8 h-8">
                       {/* SVG Progress Circle for current workload */}
                       <svg className="w-full h-full transform -rotate-90">
                         <circle cx="16" cy="16" r="14" stroke="currentColor" strokeWidth="3" fill="transparent" className="text-slate-100" />
                         <circle cx="16" cy="16" r="14" stroke="currentColor" strokeWidth="3" fill="transparent" 
                           strokeDasharray={88} strokeDashoffset={88 - (88 * Math.min(1, s.currentWorkloadScore))}
                           className="text-purple-500" strokeLinecap="round" />
                       </svg>
                    </div>
                  </div>
                </div>

                {/* Matched skills */}
                <div className="bg-purple-50/50 p-4 rounded-2xl mb-6">
                  <div className="flex items-center gap-2 mb-1">
                    <IconZap />
                    <span className="text-[10px] font-black text-purple-700 uppercase">Matched Skills</span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed italic">
                    {s.matchedSkillNames.length > 0 ? s.matchedSkillNames.join(', ') : 'No matching skills'}
                  </p>
                </div>

                {/* Workload Impact Visualization */}
                <div className="space-y-3">
                  <div className="flex justify-between text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                    <span>Workload Impact</span>
                    <span className={s.projectedWorkloadScoreAfter > 0.8 ? 'text-red-500' : 'text-green-600'}>
                      {s.projectedWorkloadScoreAfter > s.currentWorkloadScore ? 'Increases Load' : 'Slight Shift'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div className="bg-slate-300 h-full" style={{ width: `${s.currentWorkloadScore * 100}%` }} />
                    <div className="bg-purple-500 h-full animate-pulse" style={{ width: `${(s.projectedWorkloadScoreAfter - s.currentWorkloadScore) * 100}%` }} />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Selection Confirmation */}
        {selectedId && (
          <div className="fixed bottom-8 left-1/2 -translate-x-1/2 w-full max-w-md animate-slide-up px-4">
            <div className="bg-white p-4 rounded-3xl shadow-2xl border border-slate-100 flex items-center justify-between">
              <span className="text-sm font-bold text-slate-700 ml-4">Confirm AI Recommendation?</span>
              <button
                onClick={handleReassign}
                disabled={reassigning}
                className="bg-purple-600 text-white px-6 py-3 rounded-2xl font-bold shadow-lg shadow-purple-200 hover:bg-purple-700 transition-all disabled:opacity-60"
              >
                {reassigning ? 'Reassigning...' : 'Execute Reassignment'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

