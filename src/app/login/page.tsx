'use client';

import { useState, Suspense } from 'react';
import { signIn } from 'next-auth/react';
import { useRouter, useSearchParams } from 'next/navigation';

// SVG Icons to match the aesthetic without Lucide
const IconLock = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-slate-400"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
);

const IconUser = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-slate-400"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
);

function LoginForm() {
  const [selectedRole, setSelectedRole] = useState<'manager' | 'employee'>('manager');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const router = useRouter();
  const searchParams = useSearchParams();
  const callbackUrl = searchParams.get('callbackUrl') ?? '/';

  function useDemoCredentials(role: 'manager' | 'employee') {
    setSelectedRole(role);
    if (role === 'manager') {
      setEmail('manager@example.com');
      setPassword('password123');
    } else {
      setEmail('liam.brown.11@taskhub.local');
      setPassword('Member123!');
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);

    const res = await signIn('credentials', {
      email,
      password,
      redirect: false,
    });

    if (res?.error) {
      setError('Invalid email or password');
      setLoading(false);
      return;
    }

    router.push(callbackUrl);
    router.refresh();
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center px-6">
      <div className="w-full max-w-[440px]">
        {/* Logo/Brand Area */}
        <div className="flex flex-col items-center mb-8">
          <div className="w-12 h-12 bg-blue-600 rounded-2xl flex items-center justify-center mb-4 shadow-lg shadow-blue-200">
            <div className="w-6 h-6 border-4 border-white rounded-full border-t-transparent animate-spin-slow" />
          </div>
          <h1 className="text-2xl font-bold text-slate-800 tracking-tight">
            Welcome Back
          </h1>
          <p className="text-slate-500 text-sm mt-1">Availability + Task Reassignment</p>
        </div>

        {/* Login Card */}
        <div className="bg-white p-10 rounded-[32px] shadow-xl shadow-slate-200/60 border border-slate-100">
          <div className="mb-5">
            <p className="block text-xs font-bold text-slate-400 uppercase tracking-widest mb-2 ml-1">
              I am signing in as
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setSelectedRole('manager')}
                className={`rounded-xl py-2 text-sm font-semibold border transition ${
                  selectedRole === 'manager'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-600 border-slate-200'
                }`}
              >
                Manager
              </button>
              <button
                type="button"
                onClick={() => setSelectedRole('employee')}
                className={`rounded-xl py-2 text-sm font-semibold border transition ${
                  selectedRole === 'employee'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-600 border-slate-200'
                }`}
              >
                Employee
              </button>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-6">
            {error && (
              <div className="flex items-center gap-2 bg-red-50 border border-red-100 p-3 rounded-2xl">
                <span className="text-red-600 text-xs font-semibold">{error}</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-slate-400 uppercase tracking-widest mb-2 ml-1">
                Email Address
              </label>
              <div className="relative">
                <div className="absolute left-4 top-1/2 -translate-y-1/2">
                  <IconUser />
                </div>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  placeholder="name@company.com"
                  className="w-full bg-slate-50 border-none rounded-2xl pl-12 pr-4 py-4 text-slate-700 placeholder:text-slate-300 focus:ring-2 focus:ring-blue-500/20 transition-all outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-400 uppercase tracking-widest mb-2 ml-1">
                Password
              </label>
              <div className="relative">
                <div className="absolute left-4 top-1/2 -translate-y-1/2">
                  <IconLock />
                </div>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  placeholder="••••••••"
                  className="w-full bg-slate-50 border-none rounded-2xl pl-12 pr-4 py-4 text-slate-700 placeholder:text-slate-300 focus:ring-2 focus:ring-blue-500/20 transition-all outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-blue-600 text-white py-4 rounded-2xl font-bold shadow-lg shadow-blue-200 hover:bg-blue-700 hover:shadow-blue-300 active:scale-[0.98] transition-all disabled:opacity-50"
            >
              {loading ? 'Authenticating...' : 'Sign In'}
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => useDemoCredentials('manager')}
                className="text-xs font-semibold bg-slate-100 text-slate-700 rounded-xl py-2 hover:bg-slate-200 transition"
              >
                Use Manager Demo
              </button>
              <button
                type="button"
                onClick={() => useDemoCredentials('employee')}
                className="text-xs font-semibold bg-slate-100 text-slate-700 rounded-xl py-2 hover:bg-slate-200 transition"
              >
                Use Employee Demo
              </button>
            </div>
          </form>
        </div>

        {/* Footer Info */}
        <div className="mt-8 p-4 bg-blue-50/50 rounded-2xl border border-blue-100/50">
          <p className="text-center text-[11px] font-bold text-blue-600 uppercase tracking-widest">
            Demo Access
          </p>
          <p className="text-center text-sm text-slate-500 mt-1">
            manager@example.com / password123
            <span className="mx-2 opacity-30">|</span>
            liam.brown.11@taskhub.local / Member123!
          </p>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
      </div>
    }>
      <LoginForm />
    </Suspense>
  );
}
