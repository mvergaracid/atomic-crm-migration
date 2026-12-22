import {
  endOfYesterday,
  startOfMonth,
  startOfWeek,
  subMonths,
} from 'date-fns';
import { SupabaseClient } from '@supabase/supabase-js';
import { splitWords } from '../deals/deal-search';
import { ContactFilter } from './contact.model';

/** Query returned by `from(...).select(...)`, so list filters can be chained on it. */
type SelectQuery = ReturnType<ReturnType<SupabaseClient['from']>['select']>;

export const LIST_PER_PAGE = 25;
export const DEFAULT_SORT_FIELD = 'last_seen';

/** Columns matched by the list's free-text search (q); each word must appear in one of them. */
const SEARCH_COLUMNS = [
  'first_name',
  'last_name',
  'company_name',
  'title',
  'email_fts',
  'phone_fts',
  'background',
] as const;

export interface LastActivityRange {
  label: string;
  value: ContactFilter;
}

export interface ListQueryParams {
  filter?: string;
  sort?: string;
  order?: string;
  page?: string;
}

export interface ListParams {
  filter?: string;
  sort: string;
  order: 'ASC' | 'DESC';
  page: number;
  perPage: number;
}

/** The "Last activity" presets, in the order the React filter lists them (last_seen, local time). */
export function lastActivityRanges(now: Date = new Date()): LastActivityRange[] {
  return [
    {
      label: 'Today',
      value: { 'last_seen@gte': endOfYesterday().toISOString(), 'last_seen@lte': undefined },
    },
    {
      label: 'This week',
      value: { 'last_seen@gte': startOfWeek(now).toISOString(), 'last_seen@lte': undefined },
    },
    {
      label: 'Before this week',
      value: { 'last_seen@gte': undefined, 'last_seen@lte': startOfWeek(now).toISOString() },
    },
    {
      label: 'Before this month',
      value: { 'last_seen@gte': undefined, 'last_seen@lte': startOfMonth(now).toISOString() },
    },
    {
      label: 'Before last month',
      value: {
        'last_seen@gte': undefined,
        'last_seen@lte': subMonths(startOfMonth(now), 1).toISOString(),
      },
    },
  ];
}

/** Filter value of a note status chip (status is stored on the contact). */
export function statusFilterValue(status: string): ContactFilter {
  return { status };
}

/** Filter value of a tag (tags is an array column, matched with 'contains'). */
export function tagFilterValue(tagId: number): ContactFilter {
  return { 'tags@cs': `{${tagId}}` };
}

/** Filter value of the "pending tasks" toggle. */
export const PENDING_TASKS_FILTER_VALUE: ContactFilter = { 'nb_tasks@gt': 0 };

/** Filter value of a salesperson (the "Me" entry uses the signed-in identity). */
export function salesFilterValue(salesId: number): ContactFilter {
  return { sales_id: salesId };
}

/** True when every key of `value` matches the filter: equal values, or absence for undefined values. */
export function isFilterActive(filter: ContactFilter, value: ContactFilter): boolean {
  return Object.entries(value).every(([key, expected]) =>
    expected === undefined ? filter[key] === undefined : filter[key] === expected,
  );
}

/**
 * Toggles a filter chip like ToggleFilterButton: an active chip is removed (its keys dropped), an
 * inactive one is merged in, replacing the same keys and dropping keys whose value is undefined.
 * Always returns a new object.
 */
export function toggleFilter(filter: ContactFilter, value: ContactFilter): ContactFilter {
  if (isFilterActive(filter, value)) {
    return Object.fromEntries(Object.entries(filter).filter(([key]) => !(key in value)));
  }
  const merged = { ...filter, ...value };
  return Object.fromEntries(Object.entries(merged).filter(([, item]) => item !== undefined));
}

/** Parses the list parameters of the URL, falling back to the defaults (sort last_seen, DESC, page 1). */
export function parseListParams(query: ListQueryParams): {
  filter: ContactFilter;
  sort: string;
  order: 'ASC' | 'DESC';
  page: number;
} {
  return {
    filter: parseFilter(query.filter),
    sort: query.sort || DEFAULT_SORT_FIELD,
    order: query.order === 'ASC' ? 'ASC' : 'DESC',
    page: parsePage(query.page),
  };
}

function parseFilter(raw: string | undefined): ContactFilter {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    return isPlainObject(parsed) ? (parsed as ContactFilter) : {};
  } catch {
    return {};
  }
}

function parsePage(raw: string | undefined): number {
  const page = Number(raw);
  return Number.isInteger(page) && page >= 1 ? page : 1;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Builds the URL parameters of the list; the filter is omitted when empty. */
export function serializeListParams(params: {
  filter: ContactFilter;
  sort: string;
  order: 'ASC' | 'DESC';
  page: number;
}): ListParams {
  const filter = Object.keys(params.filter).length > 0 ? JSON.stringify(params.filter) : undefined;
  return {
    ...(filter === undefined ? {} : { filter }),
    sort: params.sort,
    order: params.order,
    page: params.page,
    perPage: LIST_PER_PAGE,
  };
}

/** The filter without its free-text search (q), as a new object. */
export function dropSearch(filter: ContactFilter): ContactFilter {
  return Object.fromEntries(Object.entries(filter).filter(([key]) => key !== 'q'));
}

/**
 * PostgREST `or` expression for the free-text search: each word may match any search column
 * (OR between words and columns). Special characters are not escaped, as in React.
 */
export function buildContactSearchOr(query: string): string {
  const words = splitWords(query);
  return SEARCH_COLUMNS.flatMap((column) => words.map((word) => `${column}.ilike.*${word}*`)).join(
    ',',
  );
}

/**
 * Applies the list filters to a Supabase query: q becomes the search OR, 'field@op' keys are
 * comparisons (gte, lte, gt, neq, cs), other keys are equalities. undefined values are ignored.
 */
export function applyContactFilters(query: SelectQuery, filter: ContactFilter): SelectQuery {
  let request = query;
  for (const [key, value] of Object.entries(filter)) {
    if (value === undefined) continue;
    if (key === 'q') {
      if (splitWords(String(value)).length > 0) {
        request = request.or(buildContactSearchOr(String(value)));
      }
      continue;
    }
    const [field, operator] = key.split('@');
    if (operator === undefined) {
      request = request.eq(field, value);
    } else if (operator === 'gte') {
      request = request.gte(field, value);
    } else if (operator === 'lte') {
      request = request.lte(field, value);
    } else if (operator === 'gt') {
      request = request.gt(field, value);
    } else if (operator === 'neq') {
      request = request.neq(field, value);
    } else {
      request = request.filter(field, operator, value);
    }
  }
  return request;
}
