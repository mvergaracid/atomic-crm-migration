import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildContactSearchOr,
  dropSearch,
  isFilterActive,
  lastActivityRanges,
  parseListParams,
  serializeListParams,
  toggleFilter,
} from './contact-list-filters';

// Wednesday 2026-12-02 12:00 UTC.
const WEDNESDAY_NOON = new Date('2026-12-02T12:00:00Z');

describe('lastActivityRanges', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(WEDNESDAY_NOON);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('lists the five presets in order', () => {
    const labels = lastActivityRanges().map((range) => range.label);

    expect(labels).toEqual([
      'Today',
      'This week',
      'Before this week',
      'Before this month',
      'Before last month',
    ]);
  });

  it('starts "This week" on the Sunday before the given day, at local midnight', () => {
    const thisWeek = lastActivityRanges(WEDNESDAY_NOON).find((range) => range.label === 'This week');

    expect(thisWeek?.value['last_seen@gte']).toBe(new Date(2026, 10, 29).toISOString());
    expect(thisWeek?.value['last_seen@lte']).toBeUndefined();
  });
});

describe('toggleFilter and isFilterActive', () => {
  it('adds a chip when it is not active and removes it when it is', () => {
    const chip = { status: 'hot' };

    const added = toggleFilter({}, chip);
    const removed = toggleFilter(added, chip);

    expect(isFilterActive(added, chip)).toBe(true);
    expect(removed).toEqual({});
  });

  it('replaces the previous chip of the same field when a different one is toggled', () => {
    const afterHot = toggleFilter({}, { status: 'hot' });

    const afterCold = toggleFilter(afterHot, { status: 'cold' });

    expect(afterCold).toEqual({ status: 'cold' });
  });

  it('drops the upper bound when a preset with no upper bound is toggled', () => {
    const before = { 'last_seen@lte': '2026-11-01T00:00:00.000Z' };

    const after = toggleFilter(before, {
      'last_seen@gte': '2026-12-01T00:00:00.000Z',
      'last_seen@lte': undefined,
    });

    expect(after).toEqual({ 'last_seen@gte': '2026-12-01T00:00:00.000Z' });
  });

  it('returns a new object and does not change the filter it was given', () => {
    const filter = { status: 'hot' };

    const next = toggleFilter(filter, { sales_id: 3 });

    expect(next).not.toBe(filter);
    expect(filter).toEqual({ status: 'hot' });
  });
});

describe('parseListParams and serializeListParams', () => {
  it('reads the list parameters back and serializes them to the same values', () => {
    const query = { filter: '{"status":"hot"}', sort: 'first_name', order: 'ASC', page: '3' };

    const params = parseListParams(query);
    const serialized = serializeListParams(params);

    expect(serialized).toEqual({
      filter: '{"status":"hot"}',
      sort: 'first_name',
      order: 'ASC',
      page: 3,
      perPage: 25,
    });
  });

  it('uses last_seen, DESC and page 1 when the URL has no list parameters', () => {
    const params = parseListParams({});

    expect(params).toEqual({ filter: {}, sort: 'last_seen', order: 'DESC', page: 1 });
  });

  it('treats an invalid filter as an empty filter, and omits it when serializing', () => {
    const params = parseListParams({ filter: '{not json' });

    expect(params.filter).toEqual({});
    expect(serializeListParams(params)).not.toHaveProperty('filter');
  });

  it('falls back to page 1 for a page that is not a positive integer', () => {
    expect(parseListParams({ page: '0' }).page).toBe(1);
    expect(parseListParams({ page: 'abc' }).page).toBe(1);
  });
});

describe('dropSearch', () => {
  it('removes the free-text search and keeps the other filters', () => {
    const filter = { q: 'ada', status: 'hot' };

    const dropped = dropSearch(filter);

    expect(dropped).toEqual({ status: 'hot' });
    expect(filter).toEqual({ q: 'ada', status: 'hot' });
  });
});

describe('buildContactSearchOr', () => {
  it('produces one condition per word and search column', () => {
    const conditions = buildContactSearchOr('a b').split(',');

    expect(conditions).toHaveLength(14);
    expect(conditions[0]).toBe('first_name.ilike.*a*');
  });
});
