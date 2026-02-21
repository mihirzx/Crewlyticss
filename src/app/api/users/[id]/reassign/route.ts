import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import {
  generateReallocationPlanForEmployee,
  simulateReallocationPlan,
  type ReassignmentMove,
} from '@/lib/matching';
import {
  calculateWorkloadByEmployee,
  computeCapacityHours,
  detectImbalanceByEmployee,
  computeEmployeeBurnoutFeatures,
  scoreBurnoutRisk,
  type TeamEmployeeInput,
  type TeamTaskInput,
} from '@/lib/workload';

const HOURS_PER_DAY = 24;

function deadlineDaysFromDueDate(dueDate: Date | null, now: Date): number {
  if (!dueDate) return 999;
  const msPerDay = HOURS_PER_DAY * 60 * 60 * 1000;
  const delta = dueDate.getTime() - now.getTime();
  return Math.max(0, Math.ceil(delta / msPerDay));
}

function maxWorkloadRatio(workload: Record<string, { workloadRatio: number }>): number {
  const ratios = Object.values(workload).map((row) => row.workloadRatio);
  return ratios.length > 0 ? Math.max(...ratios) : 0;
}

function toPositiveInt(value: unknown, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(1, Math.floor(num));
}

function toNumber(value: unknown, fallback: number): number {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession(authOptions);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const role = (session.user as { role?: string }).role;
  if (role !== 'manager') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { id: employeeId } = await params;

  let body: {
    apply?: boolean;
    maxMoves?: number;
    overloadThreshold?: number;
    underloadThreshold?: number;
  } = {};

  try {
    body = (await request.json()) as typeof body;
  } catch {
    body = {};
  }

  const apply = Boolean(body.apply);
  const maxMoves = toPositiveInt(body.maxMoves, 3);
  const overloadThreshold = toNumber(body.overloadThreshold, 1.0);
  const underloadThreshold = toNumber(body.underloadThreshold, 0.7);

  const now = new Date();

  const users = await prisma.user.findMany({
    include: {
      userSkills: true,
      availabilityBlocks: true,
      ownedTasks: {
        include: {
          taskSkills: true,
        },
      },
    },
  });

  const employeeExists = users.some((user) => user.id === employeeId);
  if (!employeeExists) {
    return NextResponse.json({ error: 'User not found' }, { status: 404 });
  }

  const teamEmployees: TeamEmployeeInput[] = users.map((user) => {
    const blocks = user.availabilityBlocks.map((block) => ({
      startDateTime: block.startDateTime,
      endDateTime: block.endDateTime,
      type: (block.type === 'pto' ? 'pto' : 'work') as 'work' | 'pto',
    }));

    return {
      id: user.id,
      name: user.name,
      availableHours: blocks.length > 0 ? computeCapacityHours(blocks, now) : 40,
      skills: user.userSkills.map((userSkill) => userSkill.skillId),
      // Meeting-hours are optional and not stored yet in this schema.
      meetingHours: 0,
    };
  });

  const allTasks = users.flatMap((user) => user.ownedTasks);
  const teamTasks: TeamTaskInput[] = allTasks.map((task) => ({
    id: task.id,
    title: task.title,
    ownerId: task.ownerId,
    estHours: task.estimatedHours,
    // Lower value is considered lower-importance by the planner.
    // We use complexity as a proxy so easier tasks move first.
    priority: task.complexity,
    requiredSkills: task.taskSkills.map((taskSkill) => taskSkill.skillId),
    deadlineDays: deadlineDaysFromDueDate(task.dueDate, now),
  }));

  const workloadBefore = calculateWorkloadByEmployee(teamEmployees, teamTasks);
  const imbalanceBefore = detectImbalanceByEmployee(
    workloadBefore,
    overloadThreshold,
    underloadThreshold
  );
  const burnoutBefore = scoreBurnoutRisk(
    computeEmployeeBurnoutFeatures(teamEmployees, teamTasks)
  );

  const plan = generateReallocationPlanForEmployee(
    employeeId,
    teamEmployees,
    teamTasks,
    overloadThreshold,
    underloadThreshold,
    true,
    maxMoves
  );

  const simulated = simulateReallocationPlan(teamEmployees, teamTasks, plan);
  const workloadAfter = simulated.workload;
  const imbalanceAfter = detectImbalanceByEmployee(
    workloadAfter,
    overloadThreshold,
    underloadThreshold
  );
  const burnoutAfter = scoreBurnoutRisk(
    computeEmployeeBurnoutFeatures(teamEmployees, simulated.tasks)
  );

  let appliedMoves = 0;
  let skippedMoves = 0;

  if (apply && plan.length > 0) {
    const results = await prisma.$transaction(
      plan.map((move: ReassignmentMove) =>
        prisma.task.updateMany({
          where: {
            id: move.taskId,
            ownerId: move.fromEmployeeId,
          },
          data: {
            ownerId: move.toEmployeeId,
          },
        })
      )
    );

    for (const result of results) {
      if (result.count > 0) appliedMoves += 1;
      else skippedMoves += 1;
    }
  }

  return NextResponse.json({
    employeeId,
    applyRequested: apply,
    plan,
    appliedMoves,
    skippedMoves,
    summary: {
      movesGenerated: plan.length,
      overloadedBefore: imbalanceBefore.overloadedIds.length,
      overloadedAfter: imbalanceAfter.overloadedIds.length,
      maxRatioBefore: maxWorkloadRatio(workloadBefore),
      maxRatioAfter: maxWorkloadRatio(workloadAfter),
      employeeRiskBefore: burnoutBefore[employeeId] ?? null,
      employeeRiskAfter: burnoutAfter[employeeId] ?? null,
    },
  });
}
