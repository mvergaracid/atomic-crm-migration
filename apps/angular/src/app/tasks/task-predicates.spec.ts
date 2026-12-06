import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Task } from './task.model';
import {
  isBeforeFriday,
  isDueLater,
  isDueThisWeek,
  isDueTomorrow,
  isDueToday,
  isOverdue,
  isRecentlyDone,
  postponeDueDate,
} from './task-predicates';

function buildTask(overrides: Partial<Task>): Task {
  return {
    id: 1,
    contact_id: 1,
    type: 'call',
    text: 'Call back',
    due_date: null,
    done_date: null,
    sales_id: 1,
    created_at: '2026-11-01T00:00:00Z',
    ...overrides,
  };
}

describe('task predicates', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('due date sections on a Wednesday at noon UTC', () => {
    beforeEach(() => {
      vi.setSystemTime(new Date('2026-12-02T12:00:00Z'));
    });

    it('places a task due yesterday in the overdue section', () => {
      const task = buildTask({ due_date: '2026-12-01T12:00:00Z' });
      expect(isOverdue(task)).toBe(true);
    });

    it('places a task due one hour from now in today', () => {
      const task = buildTask({ due_date: '2026-12-02T13:00:00Z' });
      expect(isDueToday(task)).toBe(true);
    });

    it('places a task due one day from now in tomorrow', () => {
      const task = buildTask({ due_date: '2026-12-03T12:00:00Z' });
      expect(isDueTomorrow(task)).toBe(true);
    });

    it('places a task due two days from now in this week', () => {
      const task = buildTask({ due_date: '2026-12-04T12:00:00Z' });
      expect(isDueThisWeek(task)).toBe(true);
    });

    it('places a task due five days from now in later', () => {
      const task = buildTask({ due_date: '2026-12-07T12:00:00Z' });
      expect(isDueLater(task)).toBe(true);
    });

    it('places a task without due date in overdue', () => {
      const task = buildTask({ due_date: null });
      expect(isOverdue(task)).toBe(true);
    });
  });

  describe('this week section on a Saturday', () => {
    it('has an empty this-week range', () => {
      vi.setSystemTime(new Date('2026-12-05T12:00:00Z'));
      const task = buildTask({ due_date: '2026-12-07T12:00:00Z' });
      expect(isDueThisWeek(task)).toBe(false);
      expect(isDueLater(task)).toBe(true);
    });
  });

  describe('recently done', () => {
    beforeEach(() => {
      vi.setSystemTime(new Date('2026-12-02T12:00:00Z'));
    });

    it('is true for a task completed one minute ago', () => {
      const task = buildTask({ done_date: '2026-12-02T11:59:00Z' });
      expect(isRecentlyDone(task)).toBe(true);
    });

    it('is false for a task completed ten minutes ago', () => {
      const task = buildTask({ done_date: '2026-12-02T11:50:00Z' });
      expect(isRecentlyDone(task)).toBe(false);
    });
  });

  describe('isBeforeFriday', () => {
    it('is true on a Wednesday', () => {
      vi.setSystemTime(new Date('2026-12-02T12:00:00Z'));
      expect(isBeforeFriday()).toBe(true);
    });
  });

  describe('postponeDueDate', () => {
    beforeEach(() => {
      vi.setSystemTime(new Date('2026-12-02T12:00:00Z'));
    });

    it('postpones one day from now', () => {
      expect(postponeDueDate(1)).toBe('2026-12-03');
    });

    it('postpones seven days from now', () => {
      expect(postponeDueDate(7)).toBe('2026-12-09');
    });
  });
});
