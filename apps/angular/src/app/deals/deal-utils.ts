import { format } from 'date-fns';
import { LabeledValue } from '../core/default-configuration';
import { Deal } from './deal.model';

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const MIN_CLOSING_DATE = '1900-01-01';
const MAX_CLOSING_DATE = '2900-12-31';
const MILLISECONDS_PER_DAY = 1000 * 60 * 60 * 24;
const ONE_WEEK_IN_DAYS = 7;

export function findDealLabel(stages: LabeledValue[], value: string): string | undefined {
  return stages.find((stage) => stage.value === value)?.label;
}

export function formatDealCategories(
  config: LabeledValue[],
  values: string[] | null | undefined,
): string {
  return (values ?? [])
    .map((value) => config.find((category) => category.value === value)?.label ?? value)
    .join(', ');
}

export function formatCompactAmount(amount: number, currency: string): string {
  return amount.toLocaleString('en-US', {
    notation: 'compact',
    style: 'currency',
    currency,
    currencyDisplay: 'narrowSymbol',
    minimumSignificantDigits: 3,
  });
}

export function columnTotal(deals: Deal[]): number {
  return deals.reduce((sum, deal) => sum + (deal.amount ?? 0), 0);
}

/**
 * Groups deals by configured stage, sorted by index ascending. A deal whose stage is not
 * configured goes to the first column without changing its stored stage. Never mutates input.
 */
export function getDealsByStage(
  deals: Deal[],
  stages: LabeledValue[],
): Record<string, Deal[]> {
  if (stages.length === 0) return {};

  const columns: Record<string, Deal[]> = {};
  for (const stage of stages) {
    columns[stage.value] = [];
  }
  const fallbackStage = stages[0].value;
  const configured = new Set(stages.map((stage) => stage.value));

  for (const deal of deals) {
    const column = configured.has(deal.stage) ? deal.stage : fallbackStage;
    columns[column] = [...columns[column], deal];
  }

  for (const key of Object.keys(columns)) {
    columns[key] = [...columns[key]].sort((a, b) => Number(a.index) - Number(b.index));
  }
  return columns;
}

export function getRelativeTimeString(dateString: string, locale = 'en'): string {
  const date = new Date(dateString);
  date.setHours(0, 0, 0, 0);

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const diff = date.getTime() - today.getTime();
  const unitDiff = Math.round(diff / MILLISECONDS_PER_DAY);

  if (Math.abs(unitDiff) > ONE_WEEK_IN_DAYS) {
    return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long' }).format(date);
  }

  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  return upperFirst(rtf.format(unitDiff, 'day'));
}

function upperFirst(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function isISODateString(value: unknown): value is string {
  return typeof value === 'string' && ISO_DATE_REGEX.test(value);
}

/** Closing date form check: empty is valid; otherwise YYYY-MM-DD within the database range. */
export function validateClosingDate(value: unknown): string | null {
  if (!value) return null;
  if (isISODateString(value) && value >= MIN_CLOSING_DATE && value <= MAX_CLOSING_DATE) {
    return null;
  }
  return 'Invalid date';
}

/** Formats a YYYY-MM-DD date in local time (e.g. 'Dec 1, 2026'); null for other input. */
export function formatISODateString(value: string): string | null {
  if (!isISODateString(value)) return null;
  const [year, month, day] = value.split('-').map(Number);
  return format(new Date(year, month - 1, day), 'PP');
}

/**
 * True when the closing date is before the given instant. `new Date('YYYY-MM-DD')` is
 * midnight UTC, so the comparison is against the instant, not the local day.
 */
export function isPastClosingDate(value: string | null, now: Date = new Date()): boolean {
  return isISODateString(value) && new Date(value) < now;
}
