import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { syncDeleteToGoogle, syncToGoogle } from '@/lib/google/syncService';

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession(authOptions);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await params;
  const role = (session.user as { role?: string }).role;
  const userId = (session.user as { id?: string }).id;
  const isManager = role?.toLowerCase() === 'manager';

  const task = await prisma.task.findUnique({
    where: { id },
    include: {
      owner: { select: { id: true, name: true, email: true } },
      taskSkills: { include: { skill: true } },
    },
  });

  if (!task) {
    return NextResponse.json({ error: 'Task not found' }, { status: 404 });
  }
  if (!isManager && task.ownerId !== userId) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  return NextResponse.json(task);
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession(authOptions);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await params;
  const role = (session.user as { role?: string }).role;
  const userId = (session.user as { id?: string }).id;
  const isManager = role?.toLowerCase() === 'manager';

  try {
    const existing = await prisma.task.findUnique({
      where: { id },
      select: { ownerId: true },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Task not found' }, { status: 404 });
    }
    if (!isManager && existing.ownerId !== userId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const body = await request.json();
    const {
      title,
      description,
      ownerId,
      status,
      dueDate,
      estimatedHours,
      complexity,
      skillIds,
    } = body;

    if (
      !isManager &&
      (title !== undefined ||
        description !== undefined ||
        ownerId !== undefined ||
        dueDate !== undefined ||
        estimatedHours !== undefined ||
        complexity !== undefined ||
        skillIds !== undefined)
    ) {
      return NextResponse.json(
        { error: 'Employees can only update task status' },
        { status: 403 }
      );
    }

    const data: {
      title?: string;
      description?: string | null;
      ownerId?: string;
      status?: string;
      dueDate?: Date | null;
      estimatedHours?: number;
      complexity?: number;
      taskSkills?: { deleteMany: {}; create: { skillId: string }[] };
    } = {};

    if (title !== undefined) data.title = title;
    if (description !== undefined) data.description = description;
    if (ownerId !== undefined) data.ownerId = ownerId;
    if (status !== undefined) data.status = status;
    if (dueDate !== undefined) data.dueDate = dueDate ? new Date(dueDate) : null;
    if (estimatedHours !== undefined) data.estimatedHours = estimatedHours;
    if (complexity !== undefined) data.complexity = Math.min(5, Math.max(1, complexity));
    if (skillIds !== undefined) {
      data.taskSkills = {
        deleteMany: {},
        create: (skillIds as string[]).map((skillId: string) => ({ skillId })),
      };
    }

    const task = await prisma.task.update({
      where: { id },
      data,
      include: {
        owner: { select: { id: true, name: true, email: true } },
        taskSkills: { include: { skill: true } },
      },
    });

    syncToGoogle(task.id).catch((err) => {
      console.error('Google sync on task update failed (non-fatal)', err);
    });

    return NextResponse.json(task);
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: 'Failed to update task' }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession(authOptions);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await params;
  const role = (session.user as { role?: string }).role;
  const isManager = role?.toLowerCase() === 'manager';

  try {
    const existing = await prisma.task.findUnique({
      where: { id },
      select: { ownerId: true },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Task not found' }, { status: 404 });
    }
    if (!isManager) {
      return NextResponse.json(
        { error: 'Only managers can delete tasks' },
        { status: 403 }
      );
    }

    await syncDeleteToGoogle(id);
    await prisma.task.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: 'Failed to delete task' }, { status: 500 });
  }
}
