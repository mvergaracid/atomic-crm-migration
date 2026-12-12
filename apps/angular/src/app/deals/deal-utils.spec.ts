import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_DEAL_CATEGORIES, DEFAULT_DEAL_STAGES } from '../core/default-configuration';
import { Deal } from './deal.model';
import {
  columnTotal,
  formatCompactAmount,
  formatDealCategories,
  formatISODateString,
  getDealsByStage,
  getRelativeTimeString,
  isPastClosingDate,
  validateClosingDate,
} from './deal-utils';

function buildDeal(overrides: Partial<Deal> = {}): Deal {
  return {
    id: 1,
    name: 'Deal',
    company_id: null,
    contact_ids: null,
    categories: null,
    stage: 'opportunity',
    description: null,
    amount: null,
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
    archived_at: null,
    expected_closing_date: null,
    sales_id: null,
    index: 0,
    ...overrides,
  };
}

describe('getDealsByStage', () => {
  it('puts a deal with an unconfigured stage in the first column and keeps its stored stage', () => {
    const deal = buildDeal({ id: 7, stage: 'won-deal', index: 0 });

    const columns = getDealsByStage([deal], DEFAULT_DEAL_STAGES);

    expect(columns['opportunity'].map((d) => d.id)).toEqual([7]);
    expect(columns['opportunity'][0].stage).toBe('won-deal');
  });

  it('sorts each column by index ascending', () => {
    const deals = [
      buildDeal({ id: 1, index: 5 }),
      buildDeal({ id: 2, index: 0 }),
      buildDeal({ id: 3, index: 3 }),
    ];

    const columns = getDealsByStage(deals, DEFAULT_DEAL_STAGES);

    expect(columns['opportunity'].map((d) => d.index)).toEqual([0, 3, 5]);
  });

  it('returns an empty object when there are no configured stages', () => {
    expect(getDealsByStage([buildDeal()], [])).toEqual({});
  });

  it('does not mutate the input array', () => {
    const deals = [buildDeal({ id: 1, index: 2 }), buildDeal({ id: 2, index: 1 })];

    getDealsByStage(deals, DEFAULT_DEAL_STAGES);

    expect(deals.map((d) => d.id)).toEqual([1, 2]);
  });
});

describe('formatCompactAmount', () => {
  it.each([
    [3500, '$3.50K'],
    [120000, '$120K'],
    [0, '$0.00'],
  ])('formats %s as %s', (amount, expected) => {
    expect(formatCompactAmount(amount, 'USD')).toBe(expected);
  });
});

describe('columnTotal', () => {
  it('counts a null amount as zero', () => {
    const deals = [buildDeal({ amount: 1000 }), buildDeal({ amount: null }), buildDeal({ amount: 500 })];

    expect(columnTotal(deals)).toBe(1500);
  });
});

describe('formatDealCategories', () => {
  it('shows an unconfigured category with its raw value', () => {
    expect(formatDealCategories(DEFAULT_DEAL_CATEGORIES, ['copywriting', 'legacy-category'])).toBe(
      'Copywriting, legacy-category',
    );
  });

  it('returns an empty string for null categories', () => {
    expect(formatDealCategories(DEFAULT_DEAL_CATEGORIES, null)).toBe('');
  });
});

describe('validateClosingDate', () => {
  it.each([
    ['', null],
    ['1900-01-01', null],
    ['2900-12-31', null],
    ['1899-12-31', 'Invalid date'],
    ['2901-01-01', 'Invalid date'],
    ['2026/12/02', 'Invalid date'],
  ])('validates %j as %s', (value, expected) => {
    expect(validateClosingDate(value)).toBe(expected);
  });
});

describe('formatISODateString', () => {
  it('returns null for a value that is not YYYY-MM-DD', () => {
    expect(formatISODateString('2026/12/02')).toBeNull();
  });

  it('formats a YYYY-MM-DD date in local time', () => {
    expect(formatISODateString('2026-12-01')).toBe('Dec 1, 2026');
  });
});

describe('isPastClosingDate', () => {
  const now = new Date('2026-12-02T12:00:00Z');

  it('is true when the date is before the instant', () => {
    expect(isPastClosingDate('2026-12-02', now)).toBe(true);
  });

  it('is false when the date is after the instant', () => {
    expect(isPastClosingDate('2026-12-03', now)).toBe(false);
  });

  it('is false when there is no date', () => {
    expect(isPastClosingDate(null, now)).toBe(false);
  });
});

describe('getRelativeTimeString', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 7, 12, 0, 0));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('returns Today for the current day', () => {
    expect(getRelativeTimeString(new Date(2026, 11, 7).toDateString())).toBe('Today');
  });

  it('returns Yesterday for the previous day', () => {
    expect(getRelativeTimeString(new Date(2026, 11, 6).toDateString())).toBe('Yesterday');
  });

  it('returns a relative label for three days ago', () => {
    expect(getRelativeTimeString(new Date(2026, 11, 4).toDateString())).toBe('3 days ago');
  });
});
