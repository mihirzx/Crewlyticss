import { redirect } from 'next/navigation';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { AvailabilityCalendar } from '@/components/AvailabilityCalendar';
import Link from 'next/link';

export default async function AvailabilityPage() {
  const session = await getServerSession(authOptions);
  if (!session) redirect('/login');

  const role = (session.user as { role?: string }).role;
  if (role?.toLowerCase() !== 'manager') {
    return (
      <div className="p-6">
        <p className="text-gray-600">Only managers can view team availability.</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      <header className="bg-white border-b border-gray-200 px-6 py-4">
        <div className="flex justify-between items-center">
          <div className="flex items-center gap-4">
            <Link
              href="/dashboard"
              className="bg-white border border-slate-200 text-slate-600 px-4 py-2 rounded-2xl font-bold text-sm shadow-sm hover:bg-slate-50 transition"
            >
              Back to Dashboard
            </Link>
            <h1 className="text-xl font-semibold">Team Availability</h1>
          </div>
          <a href="/api/auth/signout" className="text-sm text-gray-600 hover:text-gray-900">
            Sign out
          </a>
        </div>
      </header>
      <main className="p-6">
        <AvailabilityCalendar />
      </main>
    </div>
  );
}
