import { describe, expect, it } from 'vitest';
import { Deal } from '../deals/deal.model';
import { buildChartMonths, buildChartRange } from './deals-chart-data';

const MID_MONTH = '2040-02-10T12:00:00Z';

function buildDeal(overrides: Partial<Deal>): Deal {
  return {
    id: 1,
    name: 'deal',
    company_id: null,
    contact_ids: null,
    categories: null,
    stage: 'opportunity',
    description: null,
    amount: 0,
    created_at: MID_MONTH,
    updated_at: MID_MONTH,
    archived_at: null,
    expected_closing_date: null,
    sales_id: null,
    index: 0,
    ...overrides,
  };
}

describe('buildChartMonths', () => {
  it('adds won amounts and subtracts lost amounts in the same month', () => {
    const deals = [
      buildDeal({ id: 1, stage: 'won', amount: 700 }),
      buildDeal({ id: 2, stage: 'won', amount: 300 }),
      buildDeal({ id: 3, stage: 'lost', amount: 250 }),
      buildDeal({ id: 4, stage: 'lost', amount: 150 }),
    ];

    const [month] = buildChartMonths(deals);

    expect(month).toMatchObject({ date: 'Feb', won: 1000, lost: -400, pending: 0 });
  });

  it('weights pending amounts by stage: 0.2, 0.5, 0.8 and 0.3', () => {
    const deals = [
      buildDeal({ id: 1, stage: 'opportunity', amount: 10000 }),
      buildDeal({ id: 2, stage: 'proposal-sent', amount: 1000 }),
      buildDeal({ id: 3, stage: 'in-negociation', amount: 100 }),
      buildDeal({ id: 4, stage: 'delayed', amount: 10 }),
    ];

    const [month] = buildChartMonths(deals);

    expect(month.pending).toBeCloseTo(2583, 6);
  });

  it('makes the pending amount NaN when a stage has no weight', () => {
    const deals = [
      buildDeal({ id: 1, stage: 'opportunity', amount: 1000 }),
      buildDeal({ id: 2, stage: 'custom-stage', amount: 777 }),
    ];

    const [month] = buildChartMonths(deals);

    expect(Number.isNaN(month.pending)).toBe(true);
    expect(Number.isFinite(buildChartRange([month]).max)).toBe(false);
  });

  it('keeps months in the order their first deal arrived', () => {
    const deals = [
      buildDeal({ id: 1, stage: 'won', amount: 1, created_at: '2040-03-10T12:00:00Z' }),
      buildDeal({ id: 2, stage: 'won', amount: 1, created_at: '2040-02-10T12:00:00Z' }),
    ];

    expect(buildChartMonths(deals).map((month) => month.date)).toEqual(['Mar', 'Feb']);
  });
});

describe('buildChartRange', () => {
  it('spans from the lowest lost value to the highest won plus pending value, including zero', () => {
    const range = buildChartRange([
      { date: 'Feb', won: 1000, pending: 500, lost: -400 },
      { date: 'Mar', won: 0, pending: 0, lost: 0 },
    ]);

    expect(range).toEqual({ min: -400, max: 1500 });
  });
});
