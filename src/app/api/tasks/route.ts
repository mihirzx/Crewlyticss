import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { syncToGoogle } from '@/lib/google/syncService';

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const role = (session.user as { role?: string }).role;
  const userId = (session.user as { id?: string }).id;

  const tasks = await prisma.task.findMany({
    where: role?.toLowerCase() === 'manager' ? undefined : { ownerId: userId },
    include: {
      owner: { select: { id: true, name: true, email: true } },
      taskSkills: { include: { skill: true } },
    },
    orderBy: { createdAt: 'desc' },
  });

  return NextResponse.json(tasks);
}

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const role = (session.user as { role?: string }).role;
  if (role?.toLowerCase() !== 'manager') {
    return NextResponse.json(
      { error: 'Only managers can create tasks' },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const { title, description, ownerId, status, dueDate, estimatedHours, complexity, skillIds } = body;

    if (!title || !ownerId) {
      return NextResponse.json(
        { error: 'Title and ownerId are required' },
        { status: 400 }
      );
    }

    const task = await prisma.task.create({
      data: {
        title,
        description: description ?? null,
        ownerId,
        status: status ?? 'todo',
        dueDate: dueDate ? new Date(dueDate) : null,
        estimatedHours: estimatedHours ?? 1,
        complexity: Math.min(5, Math.max(1, complexity ?? 1)),
        taskSkills: skillIds?.length
          ? {
              create: (skillIds as string[]).map((skillId: string) => ({ skillId })),
            }
          : undefined,
      },
      include: {
        owner: { select: { id: true, name: true, email: true } },
        taskSkills: { include: { skill: true } },
      },
    });

    syncToGoogle(task.id).catch((err) => {
      console.error('Google sync on task create failed (non-fatal)', err);
    });

    return NextResponse.json(task);
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: 'Failed to create task' }, { status: 500 });
  }
}
