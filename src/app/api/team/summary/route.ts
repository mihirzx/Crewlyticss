import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import {
  computeCapacityHours,
  computeTaskLoadHours,
  computeWorkloadScore,
  isOverloaded,
} from '@/lib/workload';

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const role = (session.user as { role?: string }).role;
  if (role?.toLowerCase() !== 'manager') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  try {
    const now = new Date();

    const users = await prisma.user.findMany({
      include: {
        availabilityBlocks: true,
        ownedTasks: true,
      },
    });

    const summary = users.map((u) => {
      const blocks = u.availabilityBlocks.map((b) => ({
        startDateTime: b.startDateTime,
        endDateTime: b.endDateTime,
        type: b.type as 'work' | 'pto',
      }));
      const tasks = u.ownedTasks.map((t) => ({
        id: t.id,
        estimatedHours: t.estimatedHours,
        complexity: t.complexity,
        dueDate: t.dueDate,
        status: t.status,
      }));

      const availableHoursNext7Days = computeCapacityHours(blocks, now);
      const loadHoursNext7Days = computeTaskLoadHours(tasks, now);
      const workloadScore = computeWorkloadScore(loadHoursNext7Days, availableHoursNext7Days);
      const overloaded = isOverloaded(workloadScore);

      return {
        id: u.id,
        name: u.name,
        email: u.email,
        role: u.role,
        availableHoursNext7Days,
        loadHoursNext7Days,
        workloadScore,
        overloaded,
      };
    });

    return NextResponse.json(summary);
  } catch (e) {
    console.error('Failed to load team summary', e);
    return NextResponse.json(
      { error: 'Failed to load team summary. Check database connection.' },
      { status: 500 }
    );
  }
}
