import {
  endOfToday,
  endOfTomorrow,
  endOfWeek,
  getDay,
  isAfter,
  startOfToday,
} from 'date-fns';
import type { Task } from './task.model';

const RECENTLY_DONE_WINDOW_MS = 5 * 60 * 1000;
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const FRIDAY = 5;
const WEEK_OPTIONS = { weekStartsOn: 0 } as const;

/** Browser-local day of the week is before Friday (the 'This week' section shows only then for contacts). */
export function isBeforeFriday(): boolean {
  return getDay(new Date()) < FRIDAY;
}

export function isDone(task: Task): boolean {
  return task.done_date != null;
}

/** Completed less than five minutes ago. Evaluated when the list recomputes; there is no timer. */
export function isRecentlyDone(task: Task): boolean {
  return (
    task.done_date != null &&
    isAfter(new Date(task.done_date), new Date(Date.now() - RECENTLY_DONE_WINDOW_MS))
  );
}

export function isOngoing(task: Task): boolean {
  return !isDone(task) || isRecentlyDone(task);
}

/** A null due date is treated as 1970, so it falls in the overdue section. */
export function dueDate(task: Task): Date {
  return new Date(task.due_date ?? 0);
}

export function isOverdue(task: Task): boolean {
  return dueDate(task) < startOfToday();
}

export function isDueToday(task: Task): boolean {
  const date = dueDate(task);
  return date >= startOfToday() && date < endOfToday();
}

export function isDueTomorrow(task: Task): boolean {
  const date = dueDate(task);
  return date >= endOfToday() && date < endOfTomorrow();
}

/** Empty on Friday and Saturday, when the end of the week is before the end of tomorrow. */
export function isDueThisWeek(task: Task): boolean {
  const date = dueDate(task);
  return date >= endOfTomorrow() && date < endOfWeek(new Date(), WEEK_OPTIONS);
}

export function isDueLater(task: Task): boolean {
  return dueDate(task) >= endOfWeek(new Date(), WEEK_OPTIONS);
}

/**
 * New due date, counted from now. Only the UTC calendar date is stored (UTC midnight),
 * so the value is formatted with toISOString, not with local date formatting.
 */
export function postponeDueDate(days: 1 | 7): string {
  return new Date(Date.now() + days * MS_PER_DAY).toISOString().slice(0, 10);
}
