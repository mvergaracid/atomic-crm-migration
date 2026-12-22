export interface EmailEntry {
  email: string | null;
  type: string | null;
}

export interface PhoneEntry {
  number: string | null;
  type: string | null;
}

/** One row of the contacts table, as stored. */
export interface Contact {
  id: number;
  first_name: string | null;
  last_name: string | null;
  gender: string | null;
  title: string | null;
  background: string | null;
  avatar: { src?: string | null } | null;
  first_seen: string | null;
  last_seen: string | null;
  has_newsletter: boolean | null;
  status: string | null;
  tags: number[];
  company_id: number | null;
  sales_id: number | null;
  linkedin_url: string | null;
  email_jsonb: EmailEntry[] | null;
  phone_jsonb: PhoneEntry[] | null;
}

/** One row of the contacts_summary view: the contact plus computed columns. */
export interface ContactSummary extends Contact {
  email_fts: string | null;
  phone_fts: string | null;
  company_name: string | null;
  nb_tasks: number;
}

export interface Tag {
  id: number;
  name: string;
  color: string;
}

/** One row of the contact_notes table. */
export interface ContactNote {
  id: number;
  contact_id: number;
  sales_id: number | null;
  text: string | null;
  date: string | null;
  status: string | null;
  attachments: unknown[] | null;
}

export interface SalesPerson {
  id: number;
  first_name: string;
  last_name: string;
}

/**
 * List filter: field names map to values; a key with an operator suffix ('last_seen@gte') is a comparison.
 * An undefined value means "no condition" (ignored when applied, removed by toggling).
 */
export type ContactFilter = Record<string, string | number | boolean | undefined>;

export interface ContactSort {
  field: string;
  order: 'ASC' | 'DESC';
}
