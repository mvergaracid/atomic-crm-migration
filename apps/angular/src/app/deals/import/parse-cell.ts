import { LabeledValue } from '../../core/default-configuration';
import { validateClosingDate } from '../deal-utils';

/** One value of a parsed CSV row (PapaParse with dynamicTyping). */
export type ImportCell = string | number | boolean | null;

/** One parsed CSV row, keyed by the header names. */
export type ImportRow = Record<string, ImportCell>;

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** Trimmed cell content, or undefined when the cell is empty. */
export function toText(cell: ImportCell | undefined): string | undefined {
  if (cell === null || cell === undefined) return undefined;
  const text = String(cell).trim();
  return text === '' ? undefined : text;
}

/** Cell content as a finite number, or undefined when it is empty or not numeric. */
export function toNumber(cell: ImportCell | undefined): number | undefined {
  const text = toText(cell);
  if (text === undefined) return undefined;
  const value = Number(text);
  return Number.isFinite(value) ? value : undefined;
}

/**
 * Cell content as a whole number, for the integer columns of the database: an amount of
 * `4500.50` would make PostgREST reject the row, so it is rounded to the nearest integer.
 */
export function toInteger(cell: ImportCell | undefined): number | undefined {
  const value = toNumber(cell);
  return value === undefined ? undefined : Math.round(value);
}

/**
 * Cell content as an ISO 8601 date, or undefined when it is empty or not a plain `YYYY-MM-DD`
 * date. Other formats are refused because `new Date(text)` reads them as local midnight, which
 * shifts the day in timezones ahead of UTC. An impossible day (2026-02-31) is refused too.
 */
export function toIsoDate(cell: ImportCell | undefined): string | undefined {
  const text = toText(cell);
  if (text === undefined || !ISO_DATE_PATTERN.test(text)) return undefined;
  const date = new Date(`${text}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return undefined;
  const iso = date.toISOString();
  return iso.startsWith(text) ? iso : undefined;
}

/**
 * Closing date of an imported deal: kept only when it is a real YYYY-MM-DD date inside the range
 * the deal form allows. Otherwise the date is dropped and the deal is still created.
 */
export function toClosingDate(cell: ImportCell | undefined): string | undefined {
  const date = toIsoDate(cell)?.slice(0, 10);
  return date && validateClosingDate(date) === null ? date : undefined;
}

/**
 * Cell content matched against configured options by value or by label, ignoring case, so a CSV
 * may carry either the stored value or the label users see. Undefined when nothing matches.
 */
export function toConfiguredValue(
  cell: ImportCell | undefined,
  options: readonly LabeledValue[],
): string | undefined {
  const text = toText(cell)?.toLowerCase();
  if (text === undefined) return undefined;
  return options.find(
    (option) => option.value.toLowerCase() === text || option.label.toLowerCase() === text,
  )?.value;
}

/** Cell holding several options separated by ',' or ';'. Unknown entries are dropped. */
export function toConfiguredValues(
  cell: ImportCell | undefined,
  options: readonly LabeledValue[],
): string[] {
  return (toText(cell)?.split(/[,;]/) ?? [])
    .map((entry) => toConfiguredValue(entry, options))
    .filter((value): value is string => value !== undefined);
}
