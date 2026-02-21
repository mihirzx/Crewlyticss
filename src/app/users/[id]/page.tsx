import { redirect, notFound } from 'next/navigation';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import Link from 'next/link';
import { UserDetailClient } from '@/components/UserDetailClient';

export default async function UserDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getServerSession(authOptions);
  if (!session) redirect('/login');

  const { id } = await params;

  const user = await prisma.user.findUnique({
    where: { id },
    include: {
      userSkills: { include: { skill: true } },
      ownedTasks: {
        include: { taskSkills: { include: { skill: true } } },
      },
      availabilityBlocks: true,
    },
  });

  if (!user) notFound();

  const skills = await prisma.skill.findMany({ orderBy: { name: 'asc' } });

  return (
    <div className="min-h-screen">
      <header className="bg-white border-b border-gray-200 px-6 py-4">
        <div className="flex justify-between items-center">
          <div className="flex items-center gap-4">
            <Link href="/dashboard" className="text-gray-600 hover:text-gray-900">
              ← Dashboard
            </Link>
            <h1 className="text-xl font-semibold">{user.name}</h1>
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
        <UserDetailClient
          user={JSON.parse(JSON.stringify(user))}
          skills={skills}
        />
      </main>
    </div>
  );
}
