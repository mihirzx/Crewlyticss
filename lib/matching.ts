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
