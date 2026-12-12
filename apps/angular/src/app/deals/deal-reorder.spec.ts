import { describe, expect, it } from 'vitest';
import { Deal } from './deal.model';
import {
  DealPatch,
  isNoopDrop,
  localMove,
  planCreateShift,
  planDealMove,
  planUnarchive,
} from './deal-reorder';

function buildDeal(id: number, index: number | null, overrides: Partial<Deal> = {}): Deal {
  return {
    id,
    name: `Deal ${id}`,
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
    index,
    ...overrides,
  };
}

function patchesById(patches: DealPatch[]): Map<number, DealPatch['patch']> {
  return new Map(patches.map((entry) => [entry.id, entry.patch]));
}

describe('planDealMove within one column', () => {
  it('moves a deal up and shifts the deals it passes down', () => {
    // Arrange: a0, b1, c2, d3 in 'opportunity'; c is dropped on b's position
    const [a, b, c, d] = [buildDeal(1, 0), buildDeal(2, 1), buildDeal(3, 2), buildDeal(4, 3)];
    const column = [a, b, c, d];

    // Act
    const patches = patchesById(
      planDealMove(c, { stage: 'opportunity', index: b.index ?? undefined }, column, column),
    );

    // Assert
    expect(patches.get(2)).toEqual({ index: 2 });
    expect(patches.get(3)).toEqual({ index: 1 });
  });

  it('moves a deal down and shifts the deals it passes up', () => {
    // Arrange: e0, f1, g2, h3; f is dropped on g's position
    const column = [buildDeal(5, 0), buildDeal(6, 1), buildDeal(7, 2), buildDeal(8, 3)];
    const f = column[1];
    const g = column[2];

    // Act
    const patches = patchesById(
      planDealMove(f, { stage: 'opportunity', index: g.index ?? undefined }, column, column),
    );

    // Assert
    expect(patches.get(6)).toEqual({ index: 2 });
    expect(patches.get(7)).toEqual({ index: 1 });
  });

  it('leaves archived deals with indexes outside the moved range untouched', () => {
    // Arrange: a0, b1, c2 plus an archived deal at 9 in the same stage
    const archived = buildDeal(9, 9, { archived_at: '2026-11-01T00:00:00Z' });
    const [a, b, c] = [buildDeal(1, 0), buildDeal(2, 1), buildDeal(3, 2)];
    const column = [a, b, c, archived];

    // Act: a is dropped on c's position
    const patches = patchesById(planDealMove(a, { stage: 'opportunity', index: 2 }, column, column));

    // Assert
    expect(patches.get(1)).toEqual({ index: 2 });
    expect(patches.get(2)).toEqual({ index: 0 });
    expect(patches.get(3)).toEqual({ index: 1 });
    expect(patches.has(9)).toBe(false);
  });

  it('does not touch deals beyond the first 100 loaded when moving to index 101', () => {
    // Arrange: indexes 0..99 loaded (the stage query is capped at 100 rows)
    const column = Array.from({ length: 100 }, (_, index) => buildDeal(index, index));
    const source = column[2];

    // Act
    const patches = planDealMove(source, { stage: 'opportunity', index: 101 }, column, column);
    const patchedIds = patches.map((entry) => entry.id);

    // Assert
    expect(patchedIds).not.toContain(100);
    expect(patchedIds).not.toContain(101);
    expect(patchesById(patches).get(3)).toEqual({ index: 2 });
    expect(patchesById(patches).get(99)).toEqual({ index: 98 });
    expect(patchesById(patches).get(2)).toEqual({ index: 101 });
  });
});

describe('planDealMove across columns', () => {
  it('moves a deal to another column and shifts both columns', () => {
    // Arrange: b (index 1) leaves opportunity for the position 1 of proposal-sent
    const [a, b, c] = [buildDeal(1, 0), buildDeal(2, 1), buildDeal(3, 2)];
    const sourceColumn = [a, b, c];
    const destinationColumn = [
      buildDeal(10, 0, { stage: 'proposal-sent' }),
      buildDeal(11, 1, { stage: 'proposal-sent' }),
      buildDeal(12, 2, { stage: 'proposal-sent' }),
    ];

    // Act
    const patches = planDealMove(
      b,
      { stage: 'proposal-sent', index: 1 },
      sourceColumn,
      destinationColumn,
    );

    // Assert
    const byId = patchesById(patches);
    expect(byId.get(3)).toEqual({ index: 1 });
    expect(byId.get(11)).toEqual({ index: 2 });
    expect(byId.get(12)).toEqual({ index: 3 });
    expect(byId.get(2)).toEqual({ index: 1, stage: 'proposal-sent' });
  });

  it('uses the destination length plus one when dropped after the last deal', () => {
    // Arrange: an empty column with two archived deals at 3 and 5
    const source = buildDeal(1, 0);
    const destinationColumn = [
      buildDeal(20, 3, { stage: 'won', archived_at: '2026-11-01T00:00:00Z' }),
      buildDeal(21, 5, { stage: 'won', archived_at: '2026-11-02T00:00:00Z' }),
    ];

    // Act
    const patches = patchesById(
      planDealMove(source, { stage: 'won', index: undefined }, [source], destinationColumn),
    );

    // Assert
    expect(patches.get(1)).toEqual({ index: 3, stage: 'won' });
    expect(patches.get(20)).toEqual({ index: 4 });
    expect(patches.get(21)).toEqual({ index: 6 });
  });
});

describe('isNoopDrop', () => {
  it('is true when dropped outside any column', () => {
    expect(isNoopDrop({ stage: 'won', index: 1 }, null)).toBe(true);
  });

  it('is true when dropped on the same position', () => {
    expect(isNoopDrop({ stage: 'won', index: 1 }, { stage: 'won', index: 1 })).toBe(true);
  });

  it('is false when the stage changes', () => {
    expect(isNoopDrop({ stage: 'won', index: 1 }, { stage: 'lost', index: 1 })).toBe(false);
  });
});

describe('localMove', () => {
  it('moves a deal between columns without mutating the input', () => {
    // Arrange
    const a = buildDeal(1, 0);
    const b = buildDeal(2, 1);
    const columns = { opportunity: [a, b], won: [] as Deal[] };

    // Act
    const next = localMove(columns, b, { stage: 'opportunity', index: 1 }, { stage: 'won', index: 0 });

    // Assert
    expect(next['opportunity'].map((d) => d.id)).toEqual([1]);
    expect(next['won'].map((d) => d.id)).toEqual([2]);
    expect(columns['opportunity'].map((d) => d.id)).toEqual([1, 2]);
  });
});

describe('planCreateShift', () => {
  it('shifts only the loaded deals of the created stage', () => {
    // Arrange: a0 and b1 in opportunity, w0 in won; the created deal is in opportunity
    const created = buildDeal(99, 0);
    const loaded = [
      buildDeal(1, 0),
      buildDeal(2, 1),
      buildDeal(3, 0, { stage: 'won' }),
    ];

    // Act
    const patches = patchesById(planCreateShift(created, loaded));

    // Assert
    expect(patches.get(1)).toEqual({ index: 1 });
    expect(patches.get(2)).toEqual({ index: 2 });
    expect(patches.has(3)).toBe(false);
  });
});

describe('planUnarchive', () => {
  it('moves the deal to index 0 and renumbers the others by position', () => {
    // Arrange: a0, b1, back4 (archived, being restored), z7
    const back = buildDeal(4, 4, { archived_at: '2026-11-01T00:00:00Z' });
    const stageDeals = [buildDeal(1, 0), buildDeal(2, 1), back, buildDeal(26, 7)];

    // Act
    const patches = patchesById(planUnarchive(back, stageDeals));

    // Assert
    expect(patches.get(1)).toEqual({ index: 1 });
    expect(patches.get(2)).toEqual({ index: 2 });
    expect(patches.get(4)).toEqual({ index: 0, archived_at: null });
    expect(patches.get(26)).toEqual({ index: 4 });
  });
});
