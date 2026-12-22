import { newEmailRow, newPhoneRow } from './contact-model';
import { Contact } from './contact.model';
import type { ContactFormValues } from './contact-form.component';

/**
 * Form values of an existing contact. A contact without emails or phones (null or empty) shows one
 * empty row of each (R-06); existing rows are kept as they are.
 */
export function toFormValues(contact: Contact): ContactFormValues {
  const emails = contact.email_jsonb ?? [];
  const phones = contact.phone_jsonb ?? [];
  return {
    gender: contact.gender,
    first_name: contact.first_name,
    last_name: contact.last_name,
    title: contact.title,
    company_id: contact.company_id,
    email_jsonb: emails.length > 0 ? [...emails] : [newEmailRow()],
    phone_jsonb: phones.length > 0 ? [...phones] : [newPhoneRow()],
    linkedin_url: contact.linkedin_url,
    background: contact.background,
    has_newsletter: contact.has_newsletter ?? false,
    sales_id: contact.sales_id,
  };
}

/**
 * Only the fields whose value differs from the loaded contact, as a NEW object: the PATCH body
 * (same idea as ra-data-postgrest getChanges). Values are compared by their JSON form.
 */
export function changedFields(loaded: Partial<Contact>, payload: Partial<Contact>): Partial<Contact> {
  const keys = Object.keys(payload) as (keyof Contact)[];
  const changed = keys.filter(
    (key) => JSON.stringify(payload[key]) !== JSON.stringify(loaded[key]),
  );
  return Object.fromEntries(changed.map((key) => [key, payload[key]])) as Partial<Contact>;
}
