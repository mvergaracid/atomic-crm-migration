import { Contact } from './contact.model';

const VCARD_MAX_LINE_LENGTH = 75;
const VCARD_CONTINUATION_CHUNK = VCARD_MAX_LINE_LENGTH - 1;

/**
 * Folds a long line according to the vCard specification (max 75 characters per line).
 * Continuation lines start with a space and carry 74 more characters.
 */
export function foldLine(line: string): string {
  if (line.length <= VCARD_MAX_LINE_LENGTH) return line;

  const result: string[] = [line.substring(0, VCARD_MAX_LINE_LENGTH)];
  let remaining = line.substring(VCARD_MAX_LINE_LENGTH);
  while (remaining.length > 0) {
    result.push(' ' + remaining.substring(0, VCARD_CONTINUATION_CHUNK));
    remaining = remaining.substring(VCARD_CONTINUATION_CHUNK);
  }
  return result.join('\r\n');
}

/** Escapes a note for vCard: backslash first, then line breaks, commas and semicolons. */
function escapeNote(note: string): string {
  return note
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

/**
 * Converts a contact to vCard 3.0 text, CRLF line breaks. Like the React version, an email or phone
 * entry without a type makes this throw a TypeError (type.toUpperCase), which is kept on purpose
 * for parity with the original.
 */
export function exportToVCard(
  contact: Contact,
  companyName?: string,
  photo?: { base64: string; mimeType: string },
): string {
  const lines: string[] = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `N:${contact.last_name};${contact.first_name};;;`,
    `FN:${contact.first_name} ${contact.last_name}`,
  ];

  if (contact.title) lines.push(`TITLE:${contact.title}`);
  if (companyName) lines.push(`ORG:${companyName}`);

  for (const emailObj of contact.email_jsonb ?? []) {
    lines.push(`EMAIL;TYPE=${(emailObj.type as string).toUpperCase()}:${emailObj.email}`);
  }
  for (const phoneObj of contact.phone_jsonb ?? []) {
    lines.push(`TEL;TYPE=${(phoneObj.type as string).toUpperCase()}:${phoneObj.number}`);
  }

  if (contact.linkedin_url) lines.push(`URL:${contact.linkedin_url}`);
  if (contact.background) lines.push(`NOTE:${escapeNote(contact.background)}`);

  if (photo) {
    const imageType = photo.mimeType.split('/')[1]?.toUpperCase() || 'PNG';
    lines.push(foldLine(`PHOTO;ENCODING=b;TYPE=${imageType}:${photo.base64}`));
  }

  lines.push('END:VCARD');
  return lines.join('\r\n');
}

/** Download name of the vCard file (R-48). */
export function vcardFileName(contact: Contact): string {
  return `${contact.first_name}_${contact.last_name}.vcf`;
}
