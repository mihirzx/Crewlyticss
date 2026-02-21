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

/**
 * --------------------------------------------------------------
 * Extended NoBurnOut-style team balancing + risk helper exports.
 * These are additive and do not break existing route/test imports.
 * --------------------------------------------------------------
 */

export interface TeamEmployeeInput {
  id: string;
  name: string;
  availableHours: number;
  skills: string[];
  meetingHours?: number;
}

export interface TeamTaskInput {
  id: string;
  title: string;
  ownerId: string;
  estHours: number;
  priority: number;
  requiredSkills: string[];
  deadlineDays: number;
}

export interface WorkloadByEmployeeRow {
  assignedHours: number;
  availableHours: number;
  workloadRatio: number;
}

export interface BurnoutFeatureRow {
  assignedHours: number;
  availableHours: number;
  workloadRatio: number;
  activeTasks: number;
  urgentHours: number;
  deadlinePressure: number;
  meetingHours: number;
}

export interface BurnoutRiskRow {
  riskScore: number;
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH';
  topDrivers: string[];
}

function safeRatio(assigned: number, available: number): number {
  if (available <= 0) return assigned === 0 ? 0 : Number.POSITIVE_INFINITY;
  return assigned / available;
}

export function calculateWorkloadByEmployee(
  employees: TeamEmployeeInput[],
  tasks: TeamTaskInput[]
): Record<string, WorkloadByEmployeeRow> {
  const workload: Record<string, WorkloadByEmployeeRow> = {};

  for (const employee of employees) {
    workload[employee.id] = {
      assignedHours: 0,
      availableHours: Number(employee.availableHours),
      workloadRatio: 0,
    };
  }

  for (const task of tasks) {
    if (workload[task.ownerId]) {
      workload[task.ownerId].assignedHours += Number(task.estHours);
    }
  }

  for (const row of Object.values(workload)) {
    row.workloadRatio = safeRatio(row.assignedHours, row.availableHours);
  }

  return workload;
}

export function detectImbalanceByEmployee(
  workload: Record<string, WorkloadByEmployeeRow>,
  overloadThreshold = 1.0,
  underloadThreshold = 0.7
): { overloadedIds: string[]; underloadedIds: string[] } {
  const overloadedIds: string[] = [];
  const underloadedIds: string[] = [];

  for (const [employeeId, row] of Object.entries(workload)) {
    if (row.workloadRatio > overloadThreshold) overloadedIds.push(employeeId);
    else if (row.workloadRatio < underloadThreshold) underloadedIds.push(employeeId);
  }

  return { overloadedIds, underloadedIds };
}

export function computeEmployeeBurnoutFeatures(
  employees: TeamEmployeeInput[],
  tasks: TeamTaskInput[]
): Record<string, BurnoutFeatureRow> {
  const features: Record<string, BurnoutFeatureRow> = {};

  for (const employee of employees) {
    features[employee.id] = {
      assignedHours: 0,
      availableHours: Number(employee.availableHours),
      workloadRatio: 0,
      activeTasks: 0,
      urgentHours: 0,
      deadlinePressure: 0,
      meetingHours: Number(employee.meetingHours ?? 0),
    };
  }

  for (const task of tasks) {
    const row = features[task.ownerId];
    if (!row) continue;
    row.assignedHours += Number(task.estHours);
    row.activeTasks += 1;
    if (task.deadlineDays <= 3) row.urgentHours += Number(task.estHours);
  }

  for (const row of Object.values(features)) {
    row.workloadRatio = safeRatio(row.assignedHours, row.availableHours);
    row.deadlinePressure = row.urgentHours / Math.max(row.assignedHours, 1);
  }

  return features;
}

function burnoutLevel(score: number): 'LOW' | 'MEDIUM' | 'HIGH' {
  if (score <= 34) return 'LOW';
  if (score <= 69) return 'MEDIUM';
  return 'HIGH';
}

function workloadContribution(workloadRatio: number): { points: number; reason: string } {
  if (workloadRatio <= 0.8) {
    return { points: 5, reason: `Workload ratio ${workloadRatio.toFixed(2)} within normal capacity` };
  }
  if (workloadRatio <= 1.0) {
    return { points: 20, reason: `Workload ratio ${workloadRatio.toFixed(2)} near full capacity` };
  }
  if (workloadRatio <= 1.2) {
    return { points: 40, reason: `Workload ratio ${workloadRatio.toFixed(2)} over capacity` };
  }
  return { points: 60, reason: `Workload ratio ${workloadRatio.toFixed(2)} heavily over capacity` };
}

export function scoreBurnoutRisk(
  features: Record<string, BurnoutFeatureRow>
): Record<string, BurnoutRiskRow> {
  const result: Record<string, BurnoutRiskRow> = {};

  for (const [employeeId, row] of Object.entries(features)) {
    const contributions: Array<{ points: number; reason: string }> = [];

    contributions.push(workloadContribution(row.workloadRatio));

    if (row.deadlinePressure > 0.5) {
      contributions.push({
        points: 20,
        reason: `${row.urgentHours.toFixed(1)} urgent hours due in <=3 days (pressure ${row.deadlinePressure.toFixed(2)})`,
      });
    } else if (row.deadlinePressure >= 0.3) {
      contributions.push({
        points: 10,
        reason: `${row.urgentHours.toFixed(1)} urgent hours due in <=3 days (pressure ${row.deadlinePressure.toFixed(2)})`,
      });
    }

    if (row.meetingHours >= 10) {
      contributions.push({ points: 15, reason: `${row.meetingHours.toFixed(1)} meeting hours reduce focus time` });
    } else if (row.meetingHours >= 5) {
      contributions.push({ points: 8, reason: `${row.meetingHours.toFixed(1)} meeting hours add coordination load` });
    }

    if (row.activeTasks >= 8) {
      contributions.push({ points: 10, reason: `${row.activeTasks} active tasks increase context switching` });
    } else if (row.activeTasks >= 5) {
      contributions.push({ points: 5, reason: `${row.activeTasks} active tasks require frequent switching` });
    }

    const score = Math.min(100, contributions.reduce((sum, c) => sum + c.points, 0));
    contributions.sort((a, b) => b.points - a.points);

    result[employeeId] = {
      riskScore: score,
      riskLevel: burnoutLevel(score),
      topDrivers: contributions.slice(0, 3).map((c) => c.reason),
    };
  }

  return result;
}

export function getBurnoutSnapshot(
  employees: TeamEmployeeInput[],
  tasks: TeamTaskInput[]
): Record<string, BurnoutRiskRow> {
  const features = computeEmployeeBurnoutFeatures(employees, tasks);
  return scoreBurnoutRisk(features);
}
