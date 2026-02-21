/**
 * Workload scoring and matching utilities.
 * Window = next 7 days from now.
 */

export interface AvailabilityBlockInput {
  startDateTime: Date;
  endDateTime: Date;
  type: 'work' | 'pto';
}

export interface TaskInput {
  id: string;
  estimatedHours: number;
  complexity: number;
  dueDate: Date | null;
  status: string;
}

export function complexityWeight(complexity: number): number {
  return 1 + 0.15 * (complexity - 1);
}

export function urgencyWeight(dueDate: Date | null, now: Date): number {
  if (dueDate === null) return 1.0;
  const daysUntilDue = (dueDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24);
  if (daysUntilDue <= 2) return 1.5;
  if (daysUntilDue <= 5) return 1.2;
  return 1.0;
}

export function getWindowBounds(now: Date): { start: Date; end: Date } {
  const start = new Date(Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
    0,
    0,
    0,
    0
  ));
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 7);
  return { start, end };
}

function hoursBetween(start: Date, end: Date): number {
  return (end.getTime() - start.getTime()) / (1000 * 60 * 60);
}

function overlapHours(
  blockStart: Date,
  blockEnd: Date,
  windowStart: Date,
  windowEnd: Date
): number {
  const overlapStart = new Date(
    Math.max(blockStart.getTime(), windowStart.getTime())
  );
  const overlapEnd = new Date(
    Math.min(blockEnd.getTime(), windowEnd.getTime())
  );
  if (overlapStart >= overlapEnd) return 0;
  return hoursBetween(overlapStart, overlapEnd);
}

/**
 * Compute capacity hours for a user in the window.
 * capacityHours = sum(work block durations) - sum(pto block durations)
 */
export function computeCapacityHours(
  blocks: AvailabilityBlockInput[],
  now: Date = new Date()
): number {
  const { start: windowStart, end: windowEnd } = getWindowBounds(now);

  let workHours = 0;
  let ptoHours = 0;

  for (const block of blocks) {
    const bStart = new Date(block.startDateTime);
    const bEnd = new Date(block.endDateTime);
    const hrs = overlapHours(bStart, bEnd, windowStart, windowEnd);
    if (block.type === 'work') {
      workHours += hrs;
    } else if (block.type === 'pto') {
      ptoHours += hrs;
    }
  }

  return Math.max(0, workHours - ptoHours);
}

/**
 * Compute task load hours for a user in the window.
 * Counts tasks with status != "done" that are either:
 * - due within window, or
 * - dueDate is null
 */
export function computeTaskLoadHours(
  tasks: TaskInput[],
  now: Date = new Date()
): number {
  const { start: windowStart, end: windowEnd } = getWindowBounds(now);

  let total = 0;
  for (const task of tasks) {
    if (task.status === 'done') continue;

    const includeTask =
      task.dueDate === null ||
      (task.dueDate.getTime() >= windowStart.getTime() &&
        task.dueDate.getTime() <= windowEnd.getTime());

    if (!includeTask) continue;

    const cw = complexityWeight(task.complexity);
    const uw = urgencyWeight(task.dueDate, now);
    total += task.estimatedHours * cw * uw;
  }
  return total;
}

/**
 * WorkloadScore = taskLoadHours / max(capacityHours, 1)
 */
export function computeWorkloadScore(
  taskLoadHours: number,
  capacityHours: number
): number {
  return taskLoadHours / Math.max(capacityHours, 1);
}

/**
 * Overloaded if WorkloadScore > 1.0
 */
export function isOverloaded(workloadScore: number): boolean {
  return workloadScore > 1.0;
}

/**
 * Compute adjusted load for a single task (for reassignment projection).
 */
export function taskAdjustedLoad(task: TaskInput, now: Date = new Date()): number {
  const cw = complexityWeight(task.complexity);
  const uw = urgencyWeight(task.dueDate, now);
  return task.estimatedHours * cw * uw;
}

export interface ReassignmentCandidate {
  userId: string;
  skillMatchCount: number;
  matchedSkillNames: string[];
  currentWorkloadScore: number;
  projectedWorkloadScoreAfter: number;
}

export interface ReassignmentSuggestion extends ReassignmentCandidate {
  userId: string;
  userName?: string;
  skillMatchCount: number;
  matchedSkillNames: string[];
  currentWorkloadScore: number;
  projectedWorkloadScoreAfter: number;
}
