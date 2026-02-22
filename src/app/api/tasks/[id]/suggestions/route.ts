import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { getReassignmentSuggestions } from '@/lib/matching';
import type { TaskInput } from '@/lib/workload';

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession(authOptions);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const role = (session.user as { role?: string }).role;
  if (role?.toLowerCase() !== 'manager') {
    return NextResponse.json(
      { error: 'Only managers can access ML reassignment suggestions' },
      { status: 403 }
    );
  }

  const { id: taskId } = await params;
  const now = new Date();

  const task = await prisma.task.findUnique({
    where: { id: taskId },
    include: {
      owner: { select: { id: true, name: true } },
      taskSkills: { include: { skill: true } },
    },
  });

  if (!task) {
    return NextResponse.json({ error: 'Task not found' }, { status: 404 });
  }

  const taskSkillNames: Record<string, string> = {};
  const taskSkillIds: string[] = [];
  for (const ts of task.taskSkills) {
    taskSkillNames[ts.skillId] = ts.skill.name;
    taskSkillIds.push(ts.skillId);
  }

  const taskInput: TaskInput & { skillIds: string[] } = {
    id: task.id,
    estimatedHours: task.estimatedHours,
    complexity: task.complexity,
    dueDate: task.dueDate,
    status: task.status,
    skillIds: taskSkillIds,
  };

  const users = await prisma.user.findMany({
    where: { id: { not: task.ownerId } },
    include: {
      userSkills: { include: { skill: true } },
      availabilityBlocks: true,
      ownedTasks: true,
    },
  });

  const candidates = users.map((u) => {
    const skillIds = u.userSkills.map((us) => us.skillId);
    const blocks = u.availabilityBlocks.map((b) => ({
      startDateTime: b.startDateTime,
      endDateTime: b.endDateTime,
      type: b.type as 'work' | 'pto',
    }));
    const tasks: TaskInput[] = u.ownedTasks.map((t) => ({
      id: t.id,
      estimatedHours: t.estimatedHours,
      complexity: t.complexity,
      dueDate: t.dueDate,
      status: t.status,
    }));
    return {
      id: u.id,
      name: u.name,
      skillIds,
      blocks,
      tasks,
    };
  });

  const suggestions = getReassignmentSuggestions(
    taskInput,
    taskSkillNames,
    candidates,
    task.ownerId,
    now
  );

  return NextResponse.json(suggestions);
}
