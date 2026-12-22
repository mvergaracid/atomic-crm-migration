import { describe, expect, it } from 'vitest';
import { toCsv } from '../deals/deals-export';
import { ContactSummary, Tag } from './contact.model';
import { flattenForCsv, toExportRows } from './contacts-export';

function buildSummary(overrides: Partial<ContactSummary>): ContactSummary {
  return {
    id: 1,
    first_name: 'Rich',
    last_name: 'Person',
    gender: null,
    title: null,
    background: null,
    avatar: null,
    first_seen: null,
    last_seen: null,
    has_newsletter: null,
    status: null,
    tags: [],
    company_id: null,
    sales_id: null,
    linkedin_url: null,
    email_jsonb: null,
    phone_jsonb: null,
    email_fts: 'search text',
    phone_fts: 'search phone',
    company_name: null,
    nb_tasks: 0,
    ...overrides,
  };
}

const TAGS = new Map<number, Tag>([
  [1, { id: 1, name: 'X alpha', color: '#000000' }],
  [2, { id: 2, name: 'X beta', color: '#ffffff' }],
]);

const RICH = buildSummary({
  id: 10,
  background: 'Likes, commas',
  tags: [2, 1],
  email_jsonb: [
    { email: 'first-work@example.invalid', type: 'Work' },
    { email: 'home@example.invalid', type: 'Home' },
    { email: 'second-work@example.invalid', type: 'Work' },
  ],
  phone_jsonb: [
    { number: '111', type: 'Other' },
    { number: '222', type: 'Work' },
  ],
});

describe('toExportRows', () => {
  it('removes the search columns from the export rows but not from the record', () => {
    const [row] = toExportRows([RICH], new Map(), new Map(), TAGS);

    expect(row).not.toHaveProperty('email_fts');
    expect(row).not.toHaveProperty('phone_fts');
    expect(RICH.email_fts).toBe('search text');
  });

  it('uses the first email of each type and leaves a missing type empty', () => {
    const [row] = toExportRows([RICH], new Map(), new Map(), TAGS);

    expect(row['email_work']).toBe('first-work@example.invalid');
    expect(row['email_home']).toBe('home@example.invalid');
    expect(row['email_other']).toBeUndefined();
  });

  it('exports the phone of each type', () => {
    const [row] = toExportRows([RICH], new Map(), new Map(), TAGS);

    expect(row['phone_other']).toBe('111');
    expect(row['phone_work']).toBe('222');
  });

  it('lists the tag names in the order of the record', () => {
    const [row] = toExportRows([RICH], new Map(), new Map(), TAGS);

    expect(row['tags']).toBe('X beta, X alpha');
  });

  it('writes the JSON columns as parseable text', () => {
    const [row] = toExportRows([RICH], new Map(), new Map(), TAGS);

    expect(JSON.parse(row['email_jsonb'] as string)).toEqual(RICH.email_jsonb);
  });

  it('names the company and the salesperson of the record', () => {
    const contact = buildSummary({ company_id: 5, sales_id: 7 });
    const companies = new Map([[5, { name: 'Card Corp' }]]);
    const sales = new Map([[7, { id: 7, first_name: 'Sam', last_name: 'Seller' }]]);

    const [row] = toExportRows([contact], companies, sales, TAGS);

    expect(row['company']).toBe('Card Corp');
    expect(row['sales']).toBe('Sam Seller');
  });
});

describe('flattenForCsv and the CSV text', () => {
  it('flattens the avatar object into an avatar.src column', () => {
    const flat = flattenForCsv({ id: 1, avatar: { src: 'https://example.invalid/a.png' } });

    expect(flat).toEqual({ id: 1, 'avatar.src': 'https://example.invalid/a.png' });
  });

  it('quotes a background that contains a comma', () => {
    const [row] = toExportRows([RICH], new Map(), new Map(), TAGS);

    const csv = toCsv([flattenForCsv(row)]);
    const header = csv.split('\n')[0].split(',');

    expect(header).toContain('email_work');
    expect(header).not.toContain('email_fts');
    expect(csv).toContain('"Likes, commas"');
  });
});
