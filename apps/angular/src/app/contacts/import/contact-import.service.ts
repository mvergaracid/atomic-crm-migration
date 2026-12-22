import { Injectable, inject } from '@angular/core';
import { AuthService } from '../../core/auth.service';
import { CompanyRecord, CompanyResolverService } from '../../deals/import/company-resolver.service';
import { Contact, Tag } from '../contact.model';
import { ContactsApiService } from '../contacts-api.service';
import { TagResolverService } from './tag-resolver.service';

/** One parsed CSV cell: PapaParse with dynamicTyping gives numbers and booleans too. */
export type ImportCell = string | number | boolean | null | undefined;

/** One parsed CSV row, keyed by the header names. */
export type ImportRow = Record<string, ImportCell>;

const EMAIL_COLUMNS: readonly [string, string][] = [
  ['email_work', 'Work'],
  ['email_home', 'Home'],
  ['email_other', 'Other'],
];

const PHONE_COLUMNS: readonly [string, string][] = [
  ['phone_work', 'Work'],
  ['phone_home', 'Home'],
  ['phone_other', 'Other'],
];

interface Lookups {
  companies: ReadonlyMap<string, CompanyRecord>;
  tags: ReadonlyMap<string, Tag>;
  salesId: number;
  today: string;
}

/** Trimmed company name, or undefined when the cell is empty. A non-text cell fails the batch (as React's trim does). */
export function trimCell(value: ImportCell): string | undefined {
  if (value === null || value === undefined) return undefined;
  if (typeof value !== 'string') throw new TypeError(`${typeof value} value has no trim`);
  return value.trim();
}

/** Tag names of a cell: split on commas, trimmed, empty names dropped. A non-text cell fails the batch. */
export function parseTags(value: ImportCell): string[] {
  if (value === null || value === undefined) return [];
  if (typeof value !== 'string') throw new TypeError(`${typeof value} value has no split`);
  return value
    .split(',')
    .map((name) => name.trim())
    .filter((name) => name !== '');
}

/** The cell as an ISO instant, or the fallback when it is empty. An unparsable value throws RangeError. */
function toIsoOrFallback(value: ImportCell, fallback: string): string {
  if (!value) return fallback;
  return new Date(String(value)).toISOString();
}

/**
 * Builds the contact of one row. Values are the raw cells (nothing is validated or converted, so
 * the database decides); the avatar column is ignored.
 */
function toPayload(row: ImportRow, lookups: Lookups): Partial<Contact> {
  const cell = (column: string): ImportCell => row[column];
  const companyName = trimCell(cell('company'));
  const tagNames = parseTags(cell('tags'));
  return {
    first_name: cell('first_name'),
    last_name: cell('last_name'),
    gender: cell('gender'),
    title: cell('title'),
    email_jsonb: EMAIL_COLUMNS.map(([column, type]) => ({ email: cell(column), type })).filter(
      (entry) => !!entry.email,
    ),
    phone_jsonb: PHONE_COLUMNS.map(([column, type]) => ({ number: cell(column), type })).filter(
      (entry) => !!entry.number,
    ),
    background: cell('background'),
    first_seen: toIsoOrFallback(cell('first_seen'), lookups.today),
    last_seen: toIsoOrFallback(cell('last_seen'), lookups.today),
    has_newsletter: cell('has_newsletter'),
    status: cell('status'),
    company_id: companyName ? lookups.companies.get(companyName)?.id : undefined,
    tags: tagNames
      .map((name) => lookups.tags.get(name)?.id)
      .filter((id): id is number => id !== undefined),
    sales_id: lookups.salesId,
    linkedin_url: cell('linkedin_url'),
  } as Partial<Contact>;
}

function logRejectedRow(reason: unknown): void {
  console.error('Failed to import a row', reason);
}

/**
 * Creates the contacts of one import batch. Each row is sent as soon as it is built, in order. A row
 * that cannot be built (a non-text company or tag cell, an unparsable date) throws before the rest of
 * the batch is built: the rows already sent stay created and the batch counts as failed. A row the
 * database refuses fails alone.
 */
@Injectable({ providedIn: 'root' })
export class ContactImportService {
  private readonly api = inject(ContactsApiService);
  private readonly auth = inject(AuthService);
  private readonly companies = inject(CompanyResolverService);
  private readonly tags = inject(TagResolverService);

  /** Returns how many contacts of the batch the database accepted. */
  async importBatch(batch: readonly ImportRow[], today: string): Promise<number> {
    const identity = this.auth.identity();
    if (!identity) throw new Error('Not signed in');

    const companyNames = batch
      .map((row) => trimCell(row['company']))
      .filter((name): name is string => !!name);
    const tagNames = batch.flatMap((row) => parseTags(row['tags']));
    const [companies, tags] = await Promise.all([
      this.companies.resolve(companyNames),
      this.tags.resolve(tagNames),
    ]);

    const lookups: Lookups = { companies, tags, salesId: identity.id, today };
    const creates: Promise<Contact>[] = [];
    try {
      for (const row of batch) {
        creates.push(this.api.create(toPayload(row, lookups)));
      }
    } catch (error: unknown) {
      creates.forEach((create) => void create.catch(logRejectedRow));
      throw error;
    }

    const results = await Promise.allSettled(creates);
    let accepted = 0;
    for (const result of results) {
      if (result.status === 'fulfilled') {
        accepted += 1;
      } else {
        logRejectedRow(result.reason);
      }
    }
    return accepted;
  }
}
