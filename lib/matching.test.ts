import { describe, it, expect } from 'vitest';
import { getReassignmentSuggestions } from './matching';
import { computeCapacityHours, computeWorkloadScore, computeTaskLoadHours } from './workload';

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
