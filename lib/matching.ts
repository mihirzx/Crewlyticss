/**
 * Task reassignment suggestion logic.
 * Filters and ranks candidates for reassigning a task.
 */

import {
  computeCapacityHours,
  computeTaskLoadHours,
  computeWorkloadScore,
  taskAdjustedLoad,
  type AvailabilityBlockInput,
  type TaskInput,
  type ReassignmentSuggestion,
  calculateWorkloadByEmployee,
  detectImbalanceByEmployee,
  type TeamEmployeeInput,
  type TeamTaskInput,
  type WorkloadByEmployeeRow,
} from './workload';

export interface UserWithSkills {
  id: string;
  name?: string;
  skillIds: string[];
  skillNames?: Record<string, string>;
}

export interface CandidateData extends UserWithSkills {
  blocks: AvailabilityBlockInput[];
  tasks: TaskInput[];
}

/**
 * Get reassignment suggestions for a task.
 * - Exclude current owner
 * - Candidate must have WorkloadScore < 0.9
 * - Candidate must have skillMatchCount >= 1
 * - Rank by: higher skillMatchCount first, then lower WorkloadScore
 */
export function getReassignmentSuggestions(
  task: TaskInput & { skillIds: string[] },
  taskSkillNames: Record<string, string>,
  candidates: CandidateData[],
  currentOwnerId: string,
  now: Date = new Date()
): ReassignmentSuggestion[] {
  const adjustedLoad = taskAdjustedLoad(task, now);
  const results: ReassignmentSuggestion[] = [];

  for (const candidate of candidates) {
    if (candidate.id === currentOwnerId) continue;

    const capacityHours = computeCapacityHours(candidate.blocks, now);
    const taskLoadHours = computeTaskLoadHours(candidate.tasks, now);
    const workloadScore = computeWorkloadScore(taskLoadHours, capacityHours);

    if (workloadScore >= 0.9) continue;

    const skillMatchCount = intersectionSize(
      new Set(task.skillIds),
      new Set(candidate.skillIds)
    );
    if (skillMatchCount < 1) continue;

    const matchedSkillNames = task.skillIds
      .filter((sid) => candidate.skillIds.includes(sid))
      .map((sid) => taskSkillNames[sid] ?? sid);

    const projectedTaskLoad = taskLoadHours + adjustedLoad;
    const projectedWorkloadScoreAfter = computeWorkloadScore(
      projectedTaskLoad,
      capacityHours
    );

    results.push({
      userId: candidate.id,
      userName: candidate.name,
      skillMatchCount,
      matchedSkillNames,
      currentWorkloadScore: workloadScore,
      projectedWorkloadScoreAfter,
    });
  }

  // Rank: higher skillMatchCount first, then lower WorkloadScore
  results.sort((a, b) => {
    if (b.skillMatchCount !== a.skillMatchCount) {
      return b.skillMatchCount - a.skillMatchCount;
    }
    return a.currentWorkloadScore - b.currentWorkloadScore;
  });

  return results;
}

function intersectionSize<T>(a: Set<T>, b: Set<T>): number {
  let count = 0;
  for (const x of a) {
    if (b.has(x)) count++;
  }
  return count;
}

/**
 * --------------------------------------------------------------
 * Extended NoBurnOut-style reallocation planning exports.
 * These are additive and do not break existing route/test imports.
 * --------------------------------------------------------------
 */

export interface ReassignmentImpact {
  fromRatioBefore: number;
  fromRatioAfter: number;
  toRatioBefore: number;
  toRatioAfter: number;
}

export interface ReassignmentMove {
  taskId: string;
  fromEmployeeId: string;
  toEmployeeId: string;
  reason: string;
  impact?: ReassignmentImpact;
}

function safeRatio(assignedHours: number, availableHours: number): number {
  if (availableHours <= 0) return assignedHours === 0 ? 0 : Number.POSITIVE_INFINITY;
  return assignedHours / availableHours;
}

function buildReallocationPlan(
  targetEmployeeId: string | null,
  employees: TeamEmployeeInput[],
  tasks: TeamTaskInput[],
  overloadThreshold: number,
  underloadThreshold: number,
  includeImpact: boolean,
  maxMoves: number | null
): ReassignmentMove[] {
  const skillsByEmployee: Record<string, Set<string>> = {};
  for (const employee of employees) {
    skillsByEmployee[employee.id] = new Set(employee.skills);
  }

  const workingTasks: TeamTaskInput[] = tasks.map((task) => ({ ...task }));
  const workload = calculateWorkloadByEmployee(employees, workingTasks);
  const plan: ReassignmentMove[] = [];

  while (true) {
    const { overloadedIds, underloadedIds } = detectImbalanceByEmployee(
      workload,
      overloadThreshold,
      underloadThreshold
    );
    if (overloadedIds.length === 0) break;

    const sourceId = targetEmployeeId ?? overloadedIds.reduce((best, next) => {
      return workload[next].workloadRatio > workload[best].workloadRatio ? next : best;
    });

    if (!overloadedIds.includes(sourceId)) break;

    const ownedTasks = workingTasks
      .filter((task) => task.ownerId === sourceId)
      .sort((a, b) => a.priority - b.priority);

    let movedInThisRound = false;
    for (const task of ownedTasks) {
      const taskHours = Number(task.estHours);
      const requiredSkills = new Set(task.requiredSkills);

      let bestReceiverId: string | null = null;
      let bestReceiverRatioAfter = Number.POSITIVE_INFINITY;

      const fromAssignedBefore = workload[sourceId].assignedHours;
      const fromAvailable = workload[sourceId].availableHours;
      const fromRatioBefore = workload[sourceId].workloadRatio;

      for (const candidateId of underloadedIds) {
        if (candidateId === sourceId) continue;

        const candidateSkills = skillsByEmployee[candidateId] ?? new Set<string>();
        const hasAllSkills = [...requiredSkills].every((skill) => candidateSkills.has(skill));
        if (!hasAllSkills) continue;

        const toAssignedBefore = workload[candidateId].assignedHours;
        const toAvailable = workload[candidateId].availableHours;
        const toRatioAfter = safeRatio(toAssignedBefore + taskHours, toAvailable);

        if (toRatioAfter > overloadThreshold) continue;

        if (toRatioAfter < bestReceiverRatioAfter) {
          bestReceiverId = candidateId;
          bestReceiverRatioAfter = toRatioAfter;
        }
      }

      if (!bestReceiverId) continue;

      const toAssignedBefore = workload[bestReceiverId].assignedHours;
      const toAvailable = workload[bestReceiverId].availableHours;
      const toRatioBefore = workload[bestReceiverId].workloadRatio;

      task.ownerId = bestReceiverId;

      workload[sourceId].assignedHours = fromAssignedBefore - taskHours;
      workload[sourceId].workloadRatio = safeRatio(
        workload[sourceId].assignedHours,
        fromAvailable
      );

      workload[bestReceiverId].assignedHours = toAssignedBefore + taskHours;
      workload[bestReceiverId].workloadRatio = safeRatio(
        workload[bestReceiverId].assignedHours,
        toAvailable
      );

      const move: ReassignmentMove = {
        taskId: task.id,
        fromEmployeeId: sourceId,
        toEmployeeId: bestReceiverId,
        reason: `Moved task ${task.id} (priority ${task.priority}) from employee ${sourceId} to ${bestReceiverId}; receiver had required skills and remained within capacity.`,
      };

      if (includeImpact) {
        move.impact = {
          fromRatioBefore: Number(fromRatioBefore.toFixed(4)),
          fromRatioAfter: Number(workload[sourceId].workloadRatio.toFixed(4)),
          toRatioBefore: Number(toRatioBefore.toFixed(4)),
          toRatioAfter: Number(workload[bestReceiverId].workloadRatio.toFixed(4)),
        };
      }

      plan.push(move);
      movedInThisRound = true;
      break;
    }

    if (maxMoves !== null && plan.length >= maxMoves) break;
    if (!movedInThisRound) break;
  }

  return plan;
}

export function generateReallocationPlan(
  employees: TeamEmployeeInput[],
  tasks: TeamTaskInput[],
  overloadThreshold = 1.0,
  underloadThreshold = 0.7,
  includeImpact = true
): ReassignmentMove[] {
  return buildReallocationPlan(
    null,
    employees,
    tasks,
    overloadThreshold,
    underloadThreshold,
    includeImpact,
    null
  );
}

export function generateReallocationPlanForEmployee(
  employeeId: string,
  employees: TeamEmployeeInput[],
  tasks: TeamTaskInput[],
  overloadThreshold = 1.0,
  underloadThreshold = 0.7,
  includeImpact = true,
  maxMoves: number | null = null
): ReassignmentMove[] {
  return buildReallocationPlan(
    employeeId,
    employees,
    tasks,
    overloadThreshold,
    underloadThreshold,
    includeImpact,
    maxMoves
  );
}

export function simulateReallocationPlan(
  employees: TeamEmployeeInput[],
  tasks: TeamTaskInput[],
  plan: ReassignmentMove[]
): { tasks: TeamTaskInput[]; workload: Record<string, WorkloadByEmployeeRow> } {
  const copiedTasks: TeamTaskInput[] = tasks.map((task) => ({ ...task }));
  const taskById: Record<string, TeamTaskInput> = {};
  for (const task of copiedTasks) {
    taskById[task.id] = task;
  }

  for (const move of plan) {
    const task = taskById[move.taskId];
    if (!task) continue;
    if (task.ownerId !== move.fromEmployeeId) continue;
    task.ownerId = move.toEmployeeId;
  }

  return {
    tasks: copiedTasks,
    workload: calculateWorkloadByEmployee(employees, copiedTasks),
  };
}
