import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession(authOptions);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const role = (session.user as { role?: string }).role;
  if (role?.toLowerCase() !== 'manager') {
    return NextResponse.json(
      { error: 'Only managers can reassign tasks' },
      { status: 403 }
    );
  }

  const { id: taskId } = await params;

  try {
    const body = await request.json();
    const { newOwnerId } = body;

    if (!newOwnerId) {
      return NextResponse.json({ error: 'newOwnerId is required' }, { status: 400 });
    }

    const task = await prisma.task.update({
      where: { id: taskId },
      data: { ownerId: newOwnerId },
      include: {
        owner: { select: { id: true, name: true, email: true } },
        taskSkills: { include: { skill: true } },
      },
    });

    return NextResponse.json(task);
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: 'Failed to reassign task' }, { status: 500 });
  }
}
