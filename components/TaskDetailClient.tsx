'use client';

import { useState, useMemo } from 'react';

// SVG Icons to match the aesthetic without Lucide
const IconInfo = () => <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-blue-500"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>;
const IconUser = () => <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-slate-400"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>;
const IconSparkles = () => <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-amber-500"><path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z"/></svg>;

// Original Interfaces...
interface Skill { id: string; name: string; }
interface Owner { id: string; name: string; email: string; }
interface Task {
  id: string; title: string; description: string | null; ownerId: string; owner: Owner;
  status: string; dueDate: string | null; estimatedHours: number; complexity: number;
  taskSkills: { skill: Skill }[];
}
interface Suggestion {
  userId: string; userName?: string; skillMatchCount: number; matchedSkillNames: string[];
  currentWorkloadScore: number; projectedWorkloadScoreAfter: number;
}

export function TaskDetailClient({ task }: { task: Task }) {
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
    <div className="bg-[#F8FAFC] min-h-screen p-8 space-y-8">
      {/* Header Section */}
      <div className="flex justify-between items-start max-w-6xl mx-auto">
        <div>
          <h1 className="text-3xl font-bold text-slate-800 tracking-tight">{task.title}</h1>
          <div className="flex items-center gap-2 mt-2">
            <span className="px-3 py-1 bg-blue-100 text-blue-600 rounded-full text-xs font-bold uppercase tracking-wider">
              {task.status}
            </span>
            <span className="text-slate-400 text-sm font-medium">Task ID: {task.id.slice(0, 8)}</span>
          </div>
        </div>
        <button
          onClick={loadSuggestions}
          disabled={loadingSuggestions}
          className="bg-blue-600 text-white px-6 py-3 rounded-2xl font-bold shadow-lg shadow-blue-100 hover:bg-blue-700 transition-all disabled:opacity-50 flex items-center gap-2"
        >
          {loadingSuggestions ? 'Finding Candidates...' : 'Suggest Reassignment'}
        </button>
      </div>

      <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-3 gap-8">
        
        {/* LEFT COLUMN: Task Intelligence Card */}
        <div className="lg:col-span-1 space-y-6">
          <div className="bg-white p-8 rounded-[32px] shadow-xl shadow-slate-200/50 border border-slate-50">
            <div className="flex items-center gap-2 mb-6">
              <IconInfo />
              <h2 className="text-xs font-bold text-slate-400 uppercase tracking-[0.2em]">Task Intelligence</h2>
            </div>
            
            <div className="space-y-6">
              <div>
                <p className="text-[10px] font-bold text-slate-400 uppercase mb-1">Current Owner</p>
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center"><IconUser /></div>
                  <div>
                    <p className="text-sm font-bold text-slate-800">{task.owner.name}</p>
                    <p className="text-xs text-slate-500">{task.owner.email}</p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="bg-slate-50 p-4 rounded-2xl">
                  <p className="text-[10px] font-bold text-slate-400 uppercase mb-1">Complexity</p>
                  <p className="text-xl font-bold text-slate-800">{task.complexity}<span className="text-slate-300 text-sm">/5</span></p>
                </div>
                <div className="bg-slate-50 p-4 rounded-2xl">
                  <p className="text-[10px] font-bold text-slate-400 uppercase mb-1">Est. Hours</p>
                  <p className="text-xl font-bold text-slate-800">{task.estimatedHours}h</p>
                </div>
              </div>

              {task.taskSkills.length > 0 && (
                <div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase mb-2 tracking-widest">Required Skills</p>
                  <div className="flex flex-wrap gap-2">
                    {task.taskSkills.map((ts) => (
                      <span key={ts.skill.id} className="px-3 py-1 bg-slate-100 text-slate-600 rounded-lg text-xs font-semibold">
                        {ts.skill.name}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {task.description && (
                <div className="pt-4 border-t border-slate-50">
                   <p className="text-[10px] font-bold text-slate-400 uppercase mb-2">Description</p>
                   <p className="text-sm text-slate-600 leading-relaxed">{task.description}</p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: Reassignment Engine */}
        <div className="lg:col-span-2">
          {suggestions.length > 0 ? (
            <div className="bg-white rounded-[32px] shadow-xl shadow-slate-200/50 border border-slate-50 overflow-hidden">
              <div className="p-8 border-b border-slate-50 flex justify-between items-center">
                <div className="flex items-center gap-2">
                  <IconSparkles />
                  <h2 className="text-xs font-bold text-slate-400 uppercase tracking-[0.2em]">Optimization Candidates</h2>
                </div>
              </div>
              
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                    <th className="px-8 py-4">Candidate</th>
                    <th className="px-4 py-4">Skill Match</th>
                    <th className="px-4 py-4 text-center">Workload Impact</th>
                    <th className="px-8 py-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {suggestions.map((s) => (
                    <tr key={s.userId} className={`transition-all ${selectedCandidate === s.userId ? 'bg-blue-50/50' : 'hover:bg-slate-50'}`}>
                      <td className="px-8 py-5">
                        <p className="font-bold text-slate-800">{s.userName ?? s.userId}</p>
                        <p className="text-[10px] text-slate-400 font-medium">ID: {s.userId.slice(0, 5)}</p>
                      </td>
                      <td className="px-4 py-5">
                        <div className="flex flex-wrap gap-1">
                          {s.matchedSkillNames.slice(0, 2).map(skill => (
                            <span key={skill} className="bg-blue-50 text-blue-600 px-2 py-0.5 rounded-md text-[10px] font-bold">
                              {skill}
                            </span>
                          ))}
                          {s.skillMatchCount > 2 && <span className="text-[10px] text-slate-400 font-bold">+{s.skillMatchCount - 2}</span>}
                        </div>
                      </td>
                      <td className="px-4 py-5 text-center">
                        <div className="flex items-center justify-center gap-2">
                          <span className="text-xs font-bold text-slate-400">{s.currentWorkloadScore.toFixed(1)}</span>
                          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" className="text-slate-300"><path d="M5 12h14m-7-7 7 7-7 7"/></svg>
                          <span className={`text-xs font-bold ${s.projectedWorkloadScoreAfter > 0.8 ? 'text-red-500' : 'text-blue-600'}`}>
                            {s.projectedWorkloadScoreAfter.toFixed(1)}
                          </span>
                        </div>
                      </td>
                      <td className="px-8 py-5 text-right">
                        <button
                          onClick={() => setSelectedCandidate(s.userId)}
                          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                            selectedCandidate === s.userId 
                            ? 'bg-blue-600 text-white shadow-md shadow-blue-200' 
                            : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                          }`}
                        >
                          {selectedCandidate === s.userId ? 'Selected' : 'Select'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {selectedCandidate && (
                <div className="p-8 bg-slate-50/50 flex justify-end items-center gap-4">
                  <p className="text-xs text-slate-400 font-medium italic">Ready to transfer task ownership?</p>
                  <button
                    onClick={handleReassign}
                    disabled={reassigning}
                    className="bg-green-600 text-white px-8 py-3 rounded-2xl font-bold shadow-lg shadow-green-100 hover:bg-green-700 transition-all disabled:opacity-50"
                  >
                    {reassigning ? 'Transferring...' : 'Confirm Reassignment'}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="h-full flex flex-col items-center justify-center p-12 border-2 border-dashed border-slate-200 rounded-[32px] bg-white text-center">
              <div className="w-16 h-16 bg-slate-50 rounded-full flex items-center justify-center mb-4">
                 <IconSparkles />
              </div>
              <h3 className="text-slate-800 font-bold">Optimization Engine Idle</h3>
              <p className="text-sm text-slate-400 mt-2 max-w-[240px]">
                {hasFetched ? 'No viable candidates meet the skill requirements.' : 'Select "Suggest Reassignment" to calculate the best workload shift.'}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}