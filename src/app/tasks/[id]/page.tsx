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

  const { id } = await params;

  const task = await prisma.task.findUnique({
    where: { id },
    include: {
      owner: { select: { id: true, name: true, email: true } },
      taskSkills: { include: { skill: true } },
    },
  });

  if (!task) notFound();

  return (
    <div className="min-h-screen">
      <header className="bg-white border-b border-gray-200 px-6 py-4">
        <div className="flex justify-between items-center">
          <div className="flex items-center gap-4">
            <Link href={`/users/${task.ownerId}`} className="text-gray-600 hover:text-gray-900">
              ← Back to {task.owner.name}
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
        <TaskDetailClient task={JSON.parse(JSON.stringify(task))} />
      </main>
    </div>
  );
}
