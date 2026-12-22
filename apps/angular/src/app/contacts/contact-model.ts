import { EmailEntry, PhoneEntry } from './contact.model';

export const PERSONAL_INFO_TYPES: readonly string[] = ['Work', 'Home', 'Other'];

export const CONTACT_GENDERS: readonly { value: string; label: string }[] = [
  { value: 'male', label: 'He/Him' },
  { value: 'female', label: 'She/Her' },
  { value: 'nonbinary', label: 'They/Them' },
];

/** Fields of the form that hold the email and phone arrays; other form fields pass through. */
export interface ContactArrayFields {
  email_jsonb?: EmailEntry[] | null;
  phone_jsonb?: PhoneEntry[] | null;
  [field: string]: unknown;
}

/** New email row of the form: empty address, type 'Work' (what the select shows and saves). */
export function newEmailRow(): EmailEntry {
  return { email: null, type: 'Work' };
}

/** New phone row of the form: empty number, type 'Work'. */
export function newPhoneRow(): PhoneEntry {
  return { number: null, type: 'Work' };
}

/**
 * Returns a NEW object with the empty rows removed from email_jsonb (kept when email is not null)
 * and phone_jsonb (kept when number is not null). An array left empty becomes null, not [].
 */
export function cleanContactArrayFields<T extends ContactArrayFields>(
  data: T,
): T & { email_jsonb: EmailEntry[] | null; phone_jsonb: PhoneEntry[] | null } {
  const emails = (data.email_jsonb ?? []).filter((row) => row.email != null);
  const phones = (data.phone_jsonb ?? []).filter((row) => row.number != null);
  return {
    ...data,
    email_jsonb: emails.length > 0 ? emails : null,
    phone_jsonb: phones.length > 0 ? phones : null,
  };
}

/** Create payload: first_seen and last_seen are both now, tags is empty, whatever the form sent. */
export function cleanupContactForCreate<T extends ContactArrayFields>(
  data: T,
  now: Date = new Date(),
) {
  const timestamp = now.toISOString();
  return cleanContactArrayFields({
    ...data,
    first_seen: timestamp,
    last_seen: timestamp,
    tags: [] as number[],
  });
}

export const cleanupContactForEdit = cleanContactArrayFields;

// Copied literally from ra-core (src/form/validation/validate.ts).
const EMAIL_REGEX =
  /^(([^<>()\[\]\\.,;:\s@"]+(\.[^<>()\[\]\\.,;:\s@"]+)*)|(".+"))@((\[[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}])|(([a-zA-Z\-0-9]+\.)+[a-zA-Z]{2,}))$/;

// Copied literally from the React LinkedIn validator (misc/isLinkedInUrl.ts). The dot is not escaped on purpose.
const LINKEDIN_URL_REGEX = /^http(?:s)?:\/\/(?:www\.)?linkedin.com\//;

/** Returns the error message for a non-empty value that is not an email, otherwise null. */
export function validateEmail(value: unknown): string | null {
  if (typeof value === 'string' && value !== '' && !EMAIL_REGEX.test(value)) {
    return 'Must be a valid email';
  }
  return null;
}

/** Returns the error message for a LinkedIn URL that is not a valid linkedin.com URL, otherwise null. */
export function validateLinkedinUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const href = new URL(value).href;
    if (!LINKEDIN_URL_REGEX.test(href)) return 'URL must be from linkedin.com';
  } catch {
    return 'Must be a valid URL';
  }
  return null;
}

/** Capitalises the first letter of a name part. */
function capitalise(part: string): string {
  return part.charAt(0).toUpperCase() + part.slice(1);
}

/**
 * Suggests first and last name from an email ('john.smith@x' -> John Smith). Returns null when a
 * name is already filled or there is no email, so the current values are left alone.
 */
export function namesFromEmail(
  email: string | null | undefined,
  current: { first_name: string | null; last_name: string | null },
): { first_name: string; last_name: string } | null {
  if (current.first_name || current.last_name || !email) return null;
  const [first, last] = email.split('@')[0].split('.');
  return {
    first_name: capitalise(first),
    last_name: last ? capitalise(last) : '',
  };
}

/** tel: link for a phone number; an extension ('x123', 'ext. 45') becomes a pause (',123'). */
export function toTelHref(number: string): string {
  const withPause = number.replace(/\s*(?:x|ext\.?)\s*(\d+)\s*$/i, ',$1');
  return `tel:${withPause.replace(/[^\d+,]/g, '')}`;
}

/** Prefix shown before the company name: 'CTO at ' when there is a title and a company. */
export function positionPrefix(
  title: string | null | undefined,
  companyId: number | null | undefined,
): string {
  if (title && companyId != null) return `${title} at `;
  return title ?? '';
}

export function taskCountLabel(count: number): string {
  return count === 1 ? '1 task' : `${count} tasks`;
}
