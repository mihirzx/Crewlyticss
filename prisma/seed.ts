import { PrismaClient } from '@prisma/client';
import { hash } from 'bcryptjs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const prisma = new PrismaClient();

const DEFAULT_MEMBER_PASSWORD = 'Member123!';
const DEFAULT_MANAGER_PASSWORD = 'password123';
const ASSIGNED_HOURS_SCALE = 0.9;
const DUE_SOON_RATIO = 0.2;

const HIGH_UTIL_OUTLIERS = new Set([3, 11, 17, 24]);
const LOW_UTIL_OUTLIERS = new Set([8, 13, 18, 20, 21]);

type WorkloadRow = {
  employee_id: number;
  team_member: string;
  available_hours: number;
  assigned_hours: number;
  load_ratio: number;
  overload_risk: string;
  burnout_score_rule: number;
  burnout_level_rule: string;
  predicted_risk_probability: number;
  predicted_risk_class: string;
  skills: string[];
  due_48h_tasks: number;
};

const FIRST_NAMES = [
  'Bob', 'Carol', 'Dave', 'Eve', 'Frank', 'Grace', 'Heidi', 'Ivan', 'Judy', 'Ken',
  'Liam', 'Mia', 'Noah', 'Olivia', 'Paul', 'Quinn', 'Ryan', 'Sophia', 'Tyler', 'Uma',
  'Victor', 'Wendy', 'Xavier', 'Yara', 'Zane',
];

const LAST_NAMES = [
  'Dev', 'Engineer', 'Architect', 'Tester', 'Analyst', 'Lopez', 'Patel', 'Kim', 'Johnson', 'Garcia',
  'Brown', 'Singh', 'Nguyen', 'Miller', 'Clark', 'Hall', 'Allen', 'Young', 'King', 'Wright',
  'Scott', 'Torres', 'Flores', 'Rivera', 'Campbell',
];

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];

    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }

    if (ch === ',' && !inQuotes) {
      out.push(current);
      current = '';
      continue;
    }

    current += ch;
  }

  out.push(current);
  return out;
}

function parseWorkloadCsv(csv: string): WorkloadRow[] {
  const lines = csv.split(/\r?\n/).filter((line) => line.trim().length > 0);
  if (lines.length < 2) return [];

  const header = splitCsvLine(lines[0]);
  const index = Object.fromEntries(header.map((h, i) => [h, i]));

  return lines.slice(1).map((line) => {
    const cols = splitCsvLine(line);
    const rawSkills = cols[index.skills] ?? '';

    return {
      employee_id: Number(cols[index.employee_id]),
      team_member: cols[index.team_member],
      available_hours: Number(cols[index.available_hours]),
      assigned_hours: Number(cols[index.assigned_hours]),
      load_ratio: Number(cols[index.load_ratio]),
      overload_risk: cols[index.overload_risk],
      burnout_score_rule: Number(cols[index.burnout_score_rule]),
      burnout_level_rule: cols[index.burnout_level_rule],
      predicted_risk_probability: Number(cols[index.predicted_risk_probability]),
      predicted_risk_class: cols[index.predicted_risk_class],
      skills: rawSkills
        .split(',')
        .map((s) => s.trim())
        .filter((s) => s.length > 0),
      due_48h_tasks: Number(cols[index.due_48h_tasks]),
    };
  });
}

function addDays(date: Date, days: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

function createTaskHourDistribution(totalHours: number, taskCount: number): number[] {
  const roundedTotal = Math.max(1, Number(totalHours.toFixed(1)));
  const base = roundedTotal / taskCount;
  const weights = [0.8, 1.0, 1.2];

  const raw = Array.from({ length: taskCount }, (_, idx) =>
    Number((base * weights[idx % weights.length]).toFixed(1))
  );

  let sum = raw.reduce((acc, n) => acc + n, 0);
  const target = roundedTotal;

  if (sum !== target) {
    const diff = Number((target - sum).toFixed(1));
    raw[raw.length - 1] = Number((raw[raw.length - 1] + diff).toFixed(1));
    if (raw[raw.length - 1] < 0.5) raw[raw.length - 1] = 0.5;
    sum = raw.reduce((acc, n) => acc + n, 0);
    if (sum !== target) {
      raw[0] = Number((raw[0] + (target - sum)).toFixed(1));
      if (raw[0] < 0.5) raw[0] = 0.5;
    }
  }

  return raw;
}

function complexityWeight(complexity: number): number {
  return 1 + 0.15 * (complexity - 1);
}

function urgencyWeightFromDueInDays(dueInDays: number): number {
  if (dueInDays <= 2) return 1.5;
  if (dueInDays <= 5) return 1.2;
  return 1.0;
}

function complexityFromLoadRatio(loadRatio: number): number {
  if (loadRatio >= 1.5) return 5;
  if (loadRatio >= 1.25) return 4;
  if (loadRatio >= 1.0) return 3;
  if (loadRatio >= 0.75) return 2;
  return 1;
}

function complexityMixForTask(taskIndex: number, taskCount: number, baseComplexity: number): number {
  // Gradient target per user:
  // ~60% low (1-2), ~30% medium (2-3), ~10% high (4-5).
  // This keeps low-complexity tasks more frequent than high-complexity tasks.
  const position = taskCount <= 1 ? 0 : taskIndex / (taskCount - 1);

  if (position < 0.6) {
    return baseComplexity <= 2 ? 1 : 2;
  }

  if (position < 0.9) {
    return Math.max(2, Math.min(3, baseComplexity));
  }

  // Reserve top bucket for a small tail of harder tasks.
  if (baseComplexity >= 4) return 5;
  if (baseComplexity >= 3) return 4;
  return 3;
}

function statusFromPredictedRisk(predictedRiskClass: string): string {
  return predictedRiskClass === 'HIGH_RISK' ? 'in_progress' : 'todo';
}

function targetUtilizationForEmployee(employeeId: number): number {
  if (HIGH_UTIL_OUTLIERS.has(employeeId)) {
    // High-end outliers: intentionally overloaded.
    const highBand = [1.1, 1.2, 1.3, 1.4];
    return highBand[employeeId % highBand.length];
  }

  if (LOW_UTIL_OUTLIERS.has(employeeId)) {
    // Low-end outliers: intentionally under-loaded.
    const lowBand = [0.2, 0.25, 0.3, 0.35];
    return lowBand[employeeId % lowBand.length];
  }

  // Main cohort sits around 55-70% utilization.
  return 0.55 + ((employeeId * 7) % 16) / 100;
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '');
}

function buildEmployeeName(employeeId: number): string {
  const first = FIRST_NAMES[(employeeId - 1) % FIRST_NAMES.length];
  const last = LAST_NAMES[(employeeId - 1) % LAST_NAMES.length];
  return `${first} ${last}`;
}

function buildEmail(name: string, employeeId: number): string {
  const local = slugify(name);
  return `${local}.${employeeId}@taskhub.local`;
}

function buildTaskTitle(row: WorkloadRow, taskIndex: number): string {
  return `Task ${row.employee_id}-${taskIndex + 1}`;
}

async function main() {
  const csvPath = path.resolve(process.cwd(), 'backend/data/frontend_team_workload.csv');
  const csvRaw = await readFile(csvPath, 'utf8');
  const rows = parseWorkloadCsv(csvRaw);

  if (rows.length === 0) {
    throw new Error('No rows found in backend/data/frontend_team_workload.csv');
  }

  const managerHash = await hash(DEFAULT_MANAGER_PASSWORD, 12);
  const memberHash = await hash(DEFAULT_MEMBER_PASSWORD, 12);

  await prisma.taskSkill.deleteMany({});
  await prisma.task.deleteMany({});
  await prisma.userSkill.deleteMany({});
  await prisma.availabilityBlock.deleteMany({});
  await prisma.user.deleteMany({});

  const manager = await prisma.user.create({
    data: {
      name: 'Alice Manager',
      email: 'manager@example.com',
      passwordHash: managerHash,
      role: 'manager',
    },
  });

  const skillNames = new Set<string>(['management']);
  for (const row of rows) {
    for (const skill of row.skills) {
      skillNames.add(skill.toLowerCase());
    }
  }

  const skills = await Promise.all(
    Array.from(skillNames).map((name) =>
      prisma.skill.upsert({
        where: { name },
        update: {},
        create: { name },
      })
    )
  );

  const skillMap = Object.fromEntries(skills.map((s) => [s.name, s.id]));

  await prisma.userSkill.create({
    data: { userId: manager.id, skillId: skillMap.management },
  });

  const members = await Promise.all(
    rows.map((row) =>
      prisma.user.create({
        data: {
          name: buildEmployeeName(row.employee_id),
          email: buildEmail(buildEmployeeName(row.employee_id), row.employee_id),
          passwordHash: memberHash,
          role: 'member',
        },
      })
    )
  );

  await prisma.userSkill.createMany({
    data: rows.flatMap((row, idx) => {
      const userId = members[idx].id;
      const uniqueSkills = Array.from(new Set(row.skills.map((s) => s.toLowerCase())));
      return uniqueSkills.map((skillName) => ({
        userId,
        skillId: skillMap[skillName],
      }));
    }),
  });

  const now = new Date();
  const startBase = new Date(now);
  startBase.setHours(9, 0, 0, 0);

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const member = members[i];

    let remainingAvailable = row.available_hours;
    let dayOffset = 0;

    while (remainingAvailable > 0) {
      const start = addDays(startBase, dayOffset);
      const chunkHours = Math.min(8, remainingAvailable);
      const end = new Date(start);
      end.setHours(end.getHours() + chunkHours);

      await prisma.availabilityBlock.create({
        data: {
          userId: member.id,
          startDateTime: start,
          endDateTime: end,
          type: 'work',
        },
      });

      remainingAvailable = Number((remainingAvailable - chunkHours).toFixed(1));
      dayOffset++;
    }

    const targetUtilization = targetUtilizationForEmployee(row.employee_id);
    const csvScaledHours = row.assigned_hours * ASSIGNED_HOURS_SCALE;
    const capacityTargetHours = row.available_hours * targetUtilization;
    const targetAssignedHours = Number(
      (targetUtilization > 1
        ? Math.min(csvScaledHours, row.available_hours * 1.5)
        : Math.min(csvScaledHours, capacityTargetHours)
      ).toFixed(1)
    );
    const taskCount = Math.max(2, Math.ceil(Math.max(1, targetAssignedHours) / 8));
    const distributedHours = createTaskHourDistribution(targetAssignedHours, taskCount);
    const dueSoonCount = Math.min(
      row.due_48h_tasks,
      Math.max(0, Math.floor(taskCount * DUE_SOON_RATIO))
    );
    const baseComplexity = complexityFromLoadRatio(row.load_ratio);
    const taskStatus = statusFromPredictedRisk(row.predicted_risk_class);
    const requiredSkillIds = Array.from(new Set(row.skills.map((s) => skillMap[s.toLowerCase()]))).filter(Boolean);

    const plannedTasks = Array.from({ length: taskCount }, (_, taskIdx) => {
      const dueInDays = taskIdx < dueSoonCount ? (taskIdx % 2) + 1 : 4 + (taskIdx % 3); // 4..6 (inside 7-day window)
      const taskComplexity = complexityMixForTask(taskIdx, taskCount, baseComplexity);
      const rotatedSkillId = requiredSkillIds[taskIdx % Math.max(1, requiredSkillIds.length)];
      const selectedSkillIds =
        taskComplexity >= 4
          ? requiredSkillIds.slice(0, 2)
          : rotatedSkillId
            ? [rotatedSkillId]
            : [];

      return {
        taskIdx,
        dueInDays,
        taskComplexity,
        selectedSkillIds,
        rawHours: distributedHours[taskIdx],
      };
    });

    const weightedLoad = plannedTasks.reduce((acc, t) => {
      return acc + t.rawHours * complexityWeight(t.taskComplexity) * urgencyWeightFromDueInDays(t.dueInDays);
    }, 0);
    const targetWeightedLoad = row.available_hours * targetUtilization;
    const scaleToCapacity = weightedLoad > 0 ? targetWeightedLoad / weightedLoad : 1;

    for (const t of plannedTasks) {
      const dueDate = addDays(now, t.dueInDays);
      const estimatedHours = Math.max(0.5, Number((t.rawHours * scaleToCapacity).toFixed(1)));

      await prisma.task.create({
        data: {
          title: buildTaskTitle(row, t.taskIdx),
          description: `CSV employee ${row.employee_id} | overloadRisk=${row.overload_risk} | burnoutRule=${row.burnout_level_rule} | predicted=${row.predicted_risk_class}`,
          ownerId: member.id,
          status: taskStatus,
          dueDate,
          estimatedHours,
          complexity: t.taskComplexity,
          taskSkills: t.selectedSkillIds.length
            ? {
                create: t.selectedSkillIds.map((skillId) => ({ skillId })),
              }
            : undefined,
        },
      });
    }
  }

  console.log('Seed completed with backend CSV team dataset.');
  console.log(`Manager login: manager@example.com / ${DEFAULT_MANAGER_PASSWORD}`);
  console.log(`Member password for employee1-employee${rows.length}: ${DEFAULT_MEMBER_PASSWORD}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
