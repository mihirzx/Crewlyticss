import { redirect } from 'next/navigation';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { TeamDashboard } from '@/components/TeamDashboard';

export default async function DashboardPage() {
  const session = await getServerSession(authOptions);
  if (!session) redirect('/login');

  const role = (session.user as { role?: string }).role;
  if (role?.toLowerCase() !== 'manager') {
    return (
      <div className="p-6">
        <p className="text-gray-600">
          Only managers can view the team dashboard.
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      <header className="bg-white border-b border-gray-200 px-6 py-4">
        <div className="flex justify-between items-center">
          <h1 className="text-xl font-semibold">Team Dashboard</h1>
          <a
            href="/api/auth/signout"
            className="text-sm text-gray-600 hover:text-gray-900"
          >
            Sign out
          </a>
        </div>
      </header>
      <main className="p-6">
        <TeamDashboard />
      </main>
    </div>
  );
}
