import { describe, it, expect } from 'vitest';
import {
  getReassignmentSuggestions,
  generateReallocationPlan,
  generateReallocationPlanForEmployee,
  simulateReallocationPlan,
} from './matching';
import {
  computeCapacityHours,
  computeWorkloadScore,
  computeTaskLoadHours,
  type TeamEmployeeInput,
  type TeamTaskInput,
} from './workload';

describe('getReassignmentSuggestions', () => {
  const now = new Date('2025-02-21T12:00:00Z');

  const task = {
    id: 't1',
    estimatedHours: 8,
    complexity: 2,
    dueDate: new Date('2025-02-25T00:00:00Z'),
    status: 'todo',
    skillIds: ['s1', 's2'],
  };

  const taskSkillNames: Record<string, string> = {
    s1: 'React',
    s2: 'TypeScript',
  };

  it('excludes current owner', () => {
    const candidates = [
      {
        id: 'u1',
        name: 'Alice',
        skillIds: ['s1'],
        blocks: [
          {
            startDateTime: new Date('2025-02-24T09:00:00Z'),
            endDateTime: new Date('2025-02-24T17:00:00Z'),
            type: 'work' as const,
          },
        ],
        tasks: [],
      },
    ];
    const suggestions = getReassignmentSuggestions(
      task,
      taskSkillNames,
      candidates,
      'u1',
      now
    );
    expect(suggestions).toHaveLength(0);
  });

  it('excludes candidates with WorkloadScore >= 0.9', () => {
    // Candidate with low capacity (8h) and high load to get score >= 0.9
    const candidates = [
      {
        id: 'u2',
        name: 'Bob',
        skillIds: ['s1', 's2'],
        blocks: [
          {
            startDateTime: new Date('2025-02-24T09:00:00Z'),
            endDateTime: new Date('2025-02-24T17:00:00Z'),
            type: 'work' as const,
          },
        ],
        tasks: [
          {
            id: 't2',
            estimatedHours: 8,
            complexity: 5,
            dueDate: new Date('2025-02-22T00:00:00Z'),
            status: 'todo',
          },
        ],
      },
    ];
    const cap = computeCapacityHours(candidates[0].blocks, now);
    const load = computeTaskLoadHours(candidates[0].tasks, now);
    const score = computeWorkloadScore(load, cap);
    expect(score).toBeGreaterThanOrEqual(0.9);

    const suggestions = getReassignmentSuggestions(
      task,
      taskSkillNames,
      candidates,
      'u1',
      now
    );
    expect(suggestions).toHaveLength(0);
  });

  it('excludes candidates with skillMatchCount < 1', () => {
    const candidates = [
      {
        id: 'u3',
        name: 'Carol',
        skillIds: ['s3'], // no overlap with task skills
        blocks: [
          {
            startDateTime: new Date('2025-02-24T09:00:00Z'),
            endDateTime: new Date('2025-02-24T17:00:00Z'),
            type: 'work' as const,
          },
        ],
        tasks: [],
      },
    ];
    const suggestions = getReassignmentSuggestions(
      task,
      taskSkillNames,
      candidates,
      'u1',
      now
    );
    expect(suggestions).toHaveLength(0);
  });

  it('returns and ranks valid candidates', () => {
    const candidates = [
      {
        id: 'u4',
        name: 'Dave',
        skillIds: ['s1', 's2'], // 2 matches
        blocks: [
          {
            startDateTime: new Date('2025-02-24T09:00:00Z'),
            endDateTime: new Date('2025-02-28T17:00:00Z'),
            type: 'work' as const,
          },
        ],
        tasks: [],
      },
      {
        id: 'u5',
        name: 'Eve',
        skillIds: ['s1'], // 1 match
        blocks: [
          {
            startDateTime: new Date('2025-02-24T09:00:00Z'),
            endDateTime: new Date('2025-02-28T17:00:00Z'),
            type: 'work' as const,
          },
        ],
        tasks: [],
      },
    ];
    const suggestions = getReassignmentSuggestions(
      task,
      taskSkillNames,
      candidates,
      'u1',
      now
    );
    expect(suggestions.length).toBeGreaterThanOrEqual(1);
    expect(suggestions[0].skillMatchCount).toBeGreaterThanOrEqual(
      suggestions[suggestions.length - 1]?.skillMatchCount ?? 0
    );
    expect(suggestions[0].matchedSkillNames).toContain('React');
  });
});

describe('extended team reallocation helpers', () => {
  const employees: TeamEmployeeInput[] = [
    { id: 'u1', name: 'Ava', availableHours: 30, skills: ['python', 'backend'], meetingHours: 11 },
    { id: 'u2', name: 'Ben', availableHours: 35, skills: ['frontend', 'react'], meetingHours: 4 },
    { id: 'u3', name: 'Chloe', availableHours: 40, skills: ['python', 'data'], meetingHours: 6 },
  ];

  const tasks: TeamTaskInput[] = [
    { id: 't1', title: 'API Refactor', ownerId: 'u1', estHours: 16, priority: 1, requiredSkills: ['backend'], deadlineDays: 4 },
    { id: 't2', title: 'Auth Service', ownerId: 'u1', estHours: 14, priority: 2, requiredSkills: ['python'], deadlineDays: 2 },
    { id: 't3', title: 'Incident Cleanup', ownerId: 'u1', estHours: 8, priority: 3, requiredSkills: ['python'], deadlineDays: 1 },
    { id: 't4', title: 'UI Polish', ownerId: 'u2', estHours: 10, priority: 2, requiredSkills: ['frontend'], deadlineDays: 5 },
    { id: 't5', title: 'Data Report', ownerId: 'u3', estHours: 12, priority: 2, requiredSkills: ['data'], deadlineDays: 2 },
  ];

  it('creates valid reallocation plan with constraints', () => {
    const plan = generateReallocationPlan(employees, tasks);
    expect(plan.length).toBeGreaterThan(0);

    const { workload } = simulateReallocationPlan(employees, tasks, plan);
    for (const move of plan) {
      expect(move.fromEmployeeId).toBeTruthy();
      expect(move.toEmployeeId).toBeTruthy();
      expect(workload[move.toEmployeeId].workloadRatio).toBeLessThanOrEqual(1.0);
    }
  });

  it('supports manager-targeted employee reassignment', () => {
    const plan = generateReallocationPlanForEmployee('u1', employees, tasks, 1.0, 0.7, true, 2);
    expect(plan.length).toBeGreaterThan(0);
    for (const move of plan) {
      expect(move.fromEmployeeId).toBe('u1');
    }
  });
});
