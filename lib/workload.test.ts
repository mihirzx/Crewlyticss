import { describe, it, expect } from 'vitest';
import {
  complexityWeight,
  urgencyWeight,
  getWindowBounds,
  computeCapacityHours,
  computeTaskLoadHours,
  computeWorkloadScore,
  isOverloaded,
  taskAdjustedLoad,
  calculateWorkloadByEmployee,
  detectImbalanceByEmployee,
  computeEmployeeBurnoutFeatures,
  scoreBurnoutRisk,
  type TeamEmployeeInput,
  type TeamTaskInput,
} from './workload';

describe('complexityWeight', () => {
  it('returns 1 for complexity 1', () => {
    expect(complexityWeight(1)).toBe(1);
  });
  it('returns 1.15 for complexity 2', () => {
    expect(complexityWeight(2)).toBeCloseTo(1.15);
  });
  it('returns 1.6 for complexity 5', () => {
    expect(complexityWeight(5)).toBeCloseTo(1.6);
  });
});

describe('urgencyWeight', () => {
  const now = new Date('2025-02-21T12:00:00Z');

  it('returns 1.0 for null dueDate', () => {
    expect(urgencyWeight(null, now)).toBe(1.0);
  });
  it('returns 1.5 when due in <= 2 days', () => {
    const due = new Date('2025-02-22T12:00:00Z'); // 1 day
    expect(urgencyWeight(due, now)).toBe(1.5);
  });
  it('returns 1.2 when due in <= 5 days', () => {
    const due = new Date('2025-02-25T12:00:00Z'); // 4 days
    expect(urgencyWeight(due, now)).toBe(1.2);
  });
  it('returns 1.0 when due after 5 days', () => {
    const due = new Date('2025-03-01T12:00:00Z');
    expect(urgencyWeight(due, now)).toBe(1.0);
  });
});

describe('getWindowBounds', () => {
  it('returns 7-day window from midnight', () => {
    const now = new Date('2025-02-21T14:30:00Z');
    const { start, end } = getWindowBounds(now);
    expect(start.toISOString()).toMatch(/2025-02-21T00:00:00/);
    expect(end.toISOString()).toMatch(/2025-02-28T00:00:00/);
  });
});

describe('computeCapacityHours', () => {
  const now = new Date('2025-02-21T12:00:00Z');

  it('sums work hours and subtracts PTO', () => {
    const blocks = [
      {
        startDateTime: new Date('2025-02-24T09:00:00Z'),
        endDateTime: new Date('2025-02-24T17:00:00Z'),
        type: 'work' as const,
      },
      {
        startDateTime: new Date('2025-02-25T09:00:00Z'),
        endDateTime: new Date('2025-02-25T13:00:00Z'),
        type: 'pto' as const,
      },
    ];
    const cap = computeCapacityHours(blocks, now);
    expect(cap).toBe(8 - 4); // 4 hours
  });

  it('returns 0 when no blocks', () => {
    expect(computeCapacityHours([], now)).toBe(0);
  });
});

describe('computeTaskLoadHours', () => {
  const now = new Date('2025-02-21T12:00:00Z');

  it('excludes done tasks', () => {
    const tasks = [
      {
        id: '1',
        estimatedHours: 10,
        complexity: 1,
        dueDate: new Date('2025-02-24T00:00:00Z'),
        status: 'done',
      },
    ];
    expect(computeTaskLoadHours(tasks, now)).toBe(0);
  });

  it('includes todo task due in window with urgency 1.5', () => {
    const tasks = [
      {
        id: '1',
        estimatedHours: 10,
        complexity: 1,
        dueDate: new Date('2025-02-22T00:00:00Z'), // <= 2 days
        status: 'todo',
      },
    ];
    expect(computeTaskLoadHours(tasks, now)).toBe(10 * 1 * 1.5); // 15
  });

  it('includes task with null dueDate', () => {
    const tasks = [
      {
        id: '1',
        estimatedHours: 4,
        complexity: 2,
        dueDate: null,
        status: 'in_progress',
      },
    ];
    expect(computeTaskLoadHours(tasks, now)).toBe(4 * 1.15 * 1.0); // 4.6
  });
});

describe('computeWorkloadScore', () => {
  it('divides load by capacity', () => {
    expect(computeWorkloadScore(40, 40)).toBe(1);
    expect(computeWorkloadScore(20, 40)).toBe(0.5);
  });
  it('uses min 1 for capacity to avoid div by zero', () => {
    expect(computeWorkloadScore(10, 0)).toBe(10);
  });
});

describe('isOverloaded', () => {
  it('true when > 1', () => {
    expect(isOverloaded(1.1)).toBe(true);
  });
  it('false when <= 1', () => {
    expect(isOverloaded(1.0)).toBe(false);
    expect(isOverloaded(0.9)).toBe(false);
  });
});

describe('taskAdjustedLoad', () => {
  const now = new Date('2025-02-21T12:00:00Z');

  it('computes adjusted load', () => {
    const task = {
      id: '1',
      estimatedHours: 10,
      complexity: 3,
      dueDate: new Date('2025-02-23T00:00:00Z'),
      status: 'todo',
    };
    expect(taskAdjustedLoad(task, now)).toBe(10 * complexityWeight(3) * 1.5);
  });
});

describe('extended team workload + burnout helpers', () => {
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

  it('calculates per-employee workload and imbalance', () => {
    const workload = calculateWorkloadByEmployee(employees, tasks);
    expect(workload.u1.assignedHours).toBe(38);
    expect(workload.u1.workloadRatio).toBeCloseTo(38 / 30, 5);

    const imbalance = detectImbalanceByEmployee(workload, 1.0, 0.7);
    expect(imbalance.overloadedIds).toEqual(['u1']);
    expect(imbalance.underloadedIds.sort()).toEqual(['u2', 'u3']);
  });

  it('scores burnout in [0,100] with valid levels', () => {
    const features = computeEmployeeBurnoutFeatures(employees, tasks);
    const risk = scoreBurnoutRisk(features);

    for (const id of ['u1', 'u2', 'u3']) {
      expect(risk[id].riskScore).toBeGreaterThanOrEqual(0);
      expect(risk[id].riskScore).toBeLessThanOrEqual(100);
      expect(['LOW', 'MEDIUM', 'HIGH']).toContain(risk[id].riskLevel);
      expect(risk[id].topDrivers.length).toBeGreaterThan(0);
    }
  });
});
