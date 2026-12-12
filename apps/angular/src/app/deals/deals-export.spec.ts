import { describe, expect, it } from 'vitest';
import { toCsv } from './deals-export';

describe('toCsv', () => {
  it('writes the union of the record keys as the header, in first-seen order', () => {
    const csv = toCsv([
      { id: 1, name: 'Alpha' },
      { name: 'Beta', amount: 10 },
    ]);

    expect(csv).toBe('id,name,amount\n1,Alpha,\n,Beta,10');
  });

  it('writes null and undefined as an empty cell', () => {
    const csv = toCsv([{ id: 1, description: null, amount: undefined }]);

    expect(csv).toBe('id,description,amount\n1,,');
  });

  it('joins array values with a semicolon', () => {
    const csv = toCsv([{ id: 1, categories: ['copywriting', 'ui-design'] }]);

    expect(csv).toBe('id,categories\n1,copywriting;ui-design');
  });

  it('quotes cells that contain a comma, a quote or a line break, doubling inner quotes', () => {
    const csv = toCsv([{ name: 'Say "hi", then\nleave' }]);

    expect(csv).toBe('name\n"Say ""hi"", then\nleave"');
  });

  it('writes numbers and booleans as their text', () => {
    const csv = toCsv([{ amount: 4500, archived: false }]);

    expect(csv).toBe('amount,archived\n4500,false');
  });
});
