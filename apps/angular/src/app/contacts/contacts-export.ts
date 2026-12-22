import { downloadCsv, toCsv } from '../deals/deals-export';
import { Contact, EmailEntry, PhoneEntry, SalesPerson, Tag } from './contact.model';

const EXPORT_FILENAME = 'contacts';

/** Row of the export: the contact record plus the flattened columns, before CSV flattening. */
export type ContactExportRow = Record<string, unknown>;

function firstEmailOf(entries: EmailEntry[] | null, type: string): string | null | undefined {
  return entries?.find((entry) => entry.type === type)?.email;
}

function firstPhoneOf(entries: PhoneEntry[] | null, type: string): string | null | undefined {
  return entries?.find((entry) => entry.type === type)?.number;
}

/**
 * Maps the contacts to export rows, as the React list exporter does: company, sales and tag names,
 * the first email and phone of each type, the JSON columns as text. The search columns are removed.
 * Returns new objects; the records are not changed.
 */
export function toExportRows(
  records: readonly Contact[],
  companies: ReadonlyMap<number, { name: string }>,
  sales: ReadonlyMap<number, SalesPerson>,
  tags: ReadonlyMap<number, Tag>,
): ContactExportRow[] {
  return records.map((record) => {
    const salesPerson = record.sales_id != null ? sales.get(record.sales_id) : undefined;
    const row: ContactExportRow = {
      ...record,
      company: record.company_id != null ? companies.get(record.company_id)?.name : undefined,
      sales: salesPerson ? `${salesPerson.first_name} ${salesPerson.last_name}` : undefined,
      tags: record.tags.map((tagId) => tags.get(tagId)?.name).join(', '),
      email_work: firstEmailOf(record.email_jsonb, 'Work'),
      email_home: firstEmailOf(record.email_jsonb, 'Home'),
      email_other: firstEmailOf(record.email_jsonb, 'Other'),
      email_jsonb: JSON.stringify(record.email_jsonb),
      phone_work: firstPhoneOf(record.phone_jsonb, 'Work'),
      phone_home: firstPhoneOf(record.phone_jsonb, 'Home'),
      phone_other: firstPhoneOf(record.phone_jsonb, 'Other'),
      phone_jsonb: JSON.stringify(record.phone_jsonb),
    };
    delete row['email_fts'];
    delete row['phone_fts'];
    return row;
  });
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Flattens nested objects with '.' in the key, as jsonexport does: { avatar: { src } } becomes
 * 'avatar.src'. Arrays and primitive values are kept as they are.
 */
export function flattenForCsv(row: ContactExportRow, prefix = ''): ContactExportRow {
  const flat: ContactExportRow = {};
  for (const [key, value] of Object.entries(row)) {
    const name = `${prefix}${key}`;
    if (isPlainObject(value)) {
      Object.assign(flat, flattenForCsv(value, `${name}.`));
    } else {
      flat[name] = value;
    }
  }
  return flat;
}

/** Downloads the export rows as contacts.csv. */
export function exportContactsCsv(rows: readonly ContactExportRow[]): void {
  downloadCsv(toCsv(rows.map((row) => flattenForCsv(row))), EXPORT_FILENAME);
}
