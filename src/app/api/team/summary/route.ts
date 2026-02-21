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

const PYTHON_API_URL = process.env.PYTHON_API_URL ?? 'http://127.0.0.1:8001';
const DEFAULT_MODEL_THRESHOLD = 0.4;

function deadlineDaysFromDueDate(dueDate: Date | null, now: Date): number {
  if (!dueDate) return 999;
  const msPerDay = 24 * 60 * 60 * 1000;
  return Math.max(0, Math.ceil((dueDate.getTime() - now.getTime()) / msPerDay));
}

function taskAgeDays(createdAt: Date, now: Date): number {
  const msPerDay = 24 * 60 * 60 * 1000;
  return Math.max(0, Math.floor((now.getTime() - createdAt.getTime()) / msPerDay));
}

function toFiniteNumber(value: unknown): number | null {
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const role = (session.user as { role?: string }).role;
  if (role !== 'manager') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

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

  const predictorEmployees = users.map((u) => {
    const blocks = u.availabilityBlocks.map((b) => ({
      startDateTime: b.startDateTime,
      endDateTime: b.endDateTime,
      type: b.type as 'work' | 'pto',
    }));

    return {
      id: u.id,
      name: u.name,
      available_hours: computeCapacityHours(blocks, now),
      skills: u.userSkills.map((us) => us.skillId),
      meeting_hours: 0,
    };
  });

  const predictorTasks = users.flatMap((u) =>
    u.ownedTasks.map((t) => ({
      id: t.id,
      owner_id: t.ownerId,
      est_hours: t.estimatedHours,
      priority: t.complexity,
      required_skills: t.taskSkills.map((ts) => ts.skillId),
      deadline_days: deadlineDaysFromDueDate(t.dueDate, now),
      task_age_days: taskAgeDays(t.createdAt, now),
      status: t.status,
    }))
  );

  let mlRuleByUser: Record<string, any> = {};
  let mlPredByUser: Record<string, any> = {};

  try {
    const mlRes = await fetch(`${PYTHON_API_URL}/predict/burnout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        employees: predictorEmployees,
        tasks: predictorTasks,
        threshold: DEFAULT_MODEL_THRESHOLD,
      }),
      cache: 'no-store',
    });

    if (mlRes.ok) {
      const mlData = await mlRes.json();
      mlRuleByUser = (mlData?.rule_based ?? {}) as Record<string, any>;
      mlPredByUser = (mlData?.predicted ?? {}) as Record<string, any>;
    }
  } catch {
    // Keep summary route resilient if Python service is unavailable.
  }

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

    const rule = mlRuleByUser[u.id] ?? null;
    const pred = mlPredByUser[u.id] ?? null;

    return {
      id: u.id,
      name: u.name,
      email: u.email,
      role: u.role,
      availableHoursNext7Days,
      loadHoursNext7Days,
      workloadScore,
      overloaded,
      ruleRiskScore: toFiniteNumber(rule?.risk_score),
      ruleRiskLevel: (rule?.risk_level as string | undefined) ?? null,
      modelRiskProbability: toFiniteNumber(pred?.risk_probability),
      modelClassification: (pred?.classification as string | undefined) ?? null,
      modelHighRisk: typeof pred?.predicted_high_risk === 'boolean' ? pred.predicted_high_risk : null,
    };
  });

  return NextResponse.json(summary);
}
