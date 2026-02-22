'use client';

import Link from 'next/link';

const IconTrendingUp = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width="20"
    height="20"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className="text-emerald-500"
  >
    <polyline points="22 7 13.5 15.5 8.5 10.5 2 17" />
    <polyline points="16 7 22 7 22 13" />
  </svg>
);

type Task = {
  id: string;
  title: string;
  status?: string;
  dueDate?: string | null;
  complexity?: number;
};

type UserDetailClientProps = {
  user: {
    id: string;
    name: string;
    ownedTasks?: Task[];
  };
  skills: { id: string; name: string }[];
};

export function UserDetailClient({ user, skills }: UserDetailClientProps) {
  const tasks = user.ownedTasks ?? [];

  return (
    <div className="bg-[#F8FAFC] min-h-screen p-8">
      <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-4 gap-8">
        <div className="lg:col-span-1 space-y-6">
          <div className="bg-white p-8 rounded-[32px] shadow-xl shadow-slate-200/50 border border-slate-50 text-center">
            <div className="w-24 h-24 bg-slate-100 rounded-[24px] mx-auto mb-4 border-4 border-white shadow-inner flex items-center justify-center text-3xl font-bold text-slate-300">
              {user.name.slice(0, 2).toUpperCase()}
            </div>
            <h2 className="text-xl font-bold text-slate-900">{user.name}</h2>
            <p className="text-sm font-medium text-slate-400 mb-6">Team Member</p>
          </div>

          <div className="bg-white p-6 rounded-[32px] shadow-sm border border-slate-50">
            <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-4">
              Core Skills
            </h4>
            <div className="flex flex-wrap gap-2">
              {skills.length > 0 ? (
                skills.slice(0, 8).map((skill) => (
                  <span
                    key={skill.id}
                    className="px-3 py-1 bg-slate-50 text-slate-600 rounded-xl text-xs font-bold border border-slate-100"
                  >
                    {skill.name}
                  </span>
                ))
              ) : (
                <span className="text-sm text-slate-400">No skills listed</span>
              )}
            </div>
          </div>
        </div>

        <div className="lg:col-span-3 space-y-6">
          <div className="bg-white p-8 rounded-[32px] shadow-sm border border-slate-50">
            <h3 className="text-lg font-bold text-slate-900 mb-6">Assigned Tasks</h3>
            <div className="space-y-4">
              {tasks.length === 0 && (
                <p className="text-sm text-slate-500">No tasks assigned.</p>
              )}

              {tasks.map((task) => (
                <Link
                  key={task.id}
                  href={`/tasks/${task.id}`}
                  className="flex items-center justify-between p-5 bg-slate-50/50 rounded-2xl hover:bg-slate-50 transition border border-transparent hover:border-slate-100"
                >
                  <div className="flex items-center gap-4">
                    <div className="w-2 h-10 bg-blue-500 rounded-full" />
                    <div>
                      <p className="font-bold text-slate-800 text-sm hover:text-blue-700">
                        {task.title}
                      </p>
                      <p className="text-xs text-slate-400 font-medium">
                        {task.status ? task.status.replace(/_/g, ' ') : 'UNKNOWN'}
                        {task.complexity ? ` - Complexity ${task.complexity}/5` : ''}
                      </p>
                    </div>
                  </div>
                  <span className="p-2 text-slate-300 hover:text-blue-600 transition">
                    <IconTrendingUp />
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
