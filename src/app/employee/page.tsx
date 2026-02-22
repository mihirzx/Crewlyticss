import { redirect } from 'next/navigation';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { SyncGoogleCalendarButton } from '@/components/SyncGoogleCalendarButton';
import { EmployeeDashboardClient } from '@/components/EmployeeDashboardClient';

export default async function EmployeePage() {
  const session = await getServerSession(authOptions);
  if (!session) redirect('/login');

  const role = (session.user as { role?: string }).role;
  if (role?.toLowerCase() === 'manager') {
    redirect('/dashboard');
  }

  const userId = (session.user as { id?: string }).id;
  if (!userId) redirect('/login');

  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      ownedTasks: {
        orderBy: [{ dueDate: 'asc' }, { createdAt: 'desc' }],
      },
    },
  });

  if (!user) redirect('/login');

  const initialTasks = user.ownedTasks.map((t) => ({
    id: t.id,
    title: t.title,
    status: t.status,
    complexity: t.complexity,
    dueDate: t.dueDate ? t.dueDate.toISOString() : null,
  }));

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-white border-b border-gray-200 px-6 py-4">
        <div className="flex justify-between items-center">
          <div>
            <h1 className="text-xl font-semibold">Employee Dashboard</h1>
            <p className="text-sm text-slate-500">Welcome back, {user.name}</p>
          </div>
          <div className="flex items-center gap-3">
            <SyncGoogleCalendarButton />
            <a
              href="/api/auth/signout"
              className="text-sm text-gray-600 hover:text-gray-900"
            >
              Sign out
            </a>
          </div>
        </div>
      </header>
      <main className="p-6 max-w-7xl mx-auto">
        <EmployeeDashboardClient initialTasks={initialTasks} />
      </main>
    </div>
  );
}
