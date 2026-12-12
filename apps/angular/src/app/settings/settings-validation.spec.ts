import { describe, expect, it } from 'vitest';
import { DEFAULT_DEAL_STAGES } from '../core/default-configuration';
import { Deal } from '../deals/deal.model';
import { ensureValues, toSlug, validateItemsInUse } from './settings-validation';

function buildDeal(overrides: Partial<Deal>): Deal {
  return {
    id: 1,
    name: 'deal',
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

describe('toSlug and ensureValues', () => {
  it('derives the value from the label and keeps an explicit value', () => {
    expect(toSlug('Proposal Sent!')).toBe('proposal-sent');
    expect(ensureValues([{ value: '', label: 'UI Design' }])).toEqual([
      { value: 'ui-design', label: 'UI Design' },
    ]);
    expect(ensureValues([{ value: 'keep', label: 'Anything' }])[0].value).toBe('keep');
  });
});

describe('validateItemsInUse', () => {
  it('rejects two items whose values collide and names the duplicated value', () => {
    const stages = [...DEFAULT_DEAL_STAGES, { value: '', label: 'Opportunity' }].map((item) => ({
      ...item,
      value: item.value || toSlug(item.label),
    }));

    expect(validateItemsInUse(stages, [], 'stage', 'stages')).toBe('Duplicate stages: opportunity');
  });

  it('rejects a duplicated category value', () => {
    const categories = [
      { value: 'ui-design', label: 'UI Design' },
      { value: '', label: 'UI Design' },
    ].map((item) => ({ ...item, value: item.value || toSlug(item.label) }));

    expect(validateItemsInUse(categories, [], 'categories', 'categories')).toBe(
      'Duplicate categories: ui-design',
    );
  });

  it('reports validation as pending while the deals are not loaded', () => {
    expect(validateItemsInUse(DEFAULT_DEAL_STAGES, null, 'stage', 'stages')).toBe('Validating…');
  });

  it('blocks removing a stage used only by an archived deal', () => {
    const deals = [buildDeal({ stage: 'zeta', archived_at: '2026-12-01T00:00:00Z' })];

    expect(validateItemsInUse(DEFAULT_DEAL_STAGES, deals, 'stage', 'stages')).toBe(
      'Cannot remove stages that are still used by deals: zeta',
    );
  });

  it('blocks removing a category used by a deal', () => {
    const deals = [buildDeal({ categories: ['legacy', 'other'] })];

    expect(
      validateItemsInUse([{ value: 'other', label: 'Other' }], deals, 'categories', 'categories'),
    ).toBe('Cannot remove categories that are still used by deals: legacy');
  });

  it('accepts a list that keeps every value in use', () => {
    const deals = [buildDeal({ stage: 'won' })];

    expect(validateItemsInUse(DEFAULT_DEAL_STAGES, deals, 'stage', 'stages')).toBeNull();
  });
});
