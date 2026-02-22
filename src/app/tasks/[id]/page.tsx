import { redirect, notFound } from 'next/navigation';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import Link from 'next/link';
import { TaskDetailClient } from '@/components/TaskDetailClient';

export default async function TaskDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getServerSession(authOptions);
  if (!session) redirect('/login');

  const role = (session.user as { role?: string }).role;
  const userId = (session.user as { id?: string }).id;
  const isManager = role?.toLowerCase() === 'manager';

  const { id } = await params;

  const task = await prisma.task.findUnique({
    where: { id },
    include: {
      owner: { select: { id: true, name: true, email: true } },
      taskSkills: { include: { skill: true } },
    },
  });

  if (!task) notFound();
  if (!isManager && task.ownerId !== userId) {
    redirect('/employee');
  }

  return (
    <div className="min-h-screen">
      <header className="bg-white border-b border-gray-200 px-6 py-4">
        <div className="flex justify-between items-center">
          <div className="flex items-center gap-4">
            <Link
              href={isManager ? `/users/${task.ownerId}` : '/employee'}
              className="text-gray-600 hover:text-gray-900"
            >
              {isManager ? `Back to ${task.owner.name}` : 'Back to Employee'}
            </Link>
            <h1 className="text-xl font-semibold">{task.title}</h1>
          </div>
          <a
            href="/api/auth/signout"
            className="text-sm text-gray-600 hover:text-gray-900"
          >
            Sign out
          </a>
        </div>
      </header>
      <main className="p-6">
        <TaskDetailClient
          task={JSON.parse(JSON.stringify(task))}
          canUseML={isManager}
        />
      </main>
    </div>
  );
}
