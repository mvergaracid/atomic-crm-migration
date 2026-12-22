import { describe, expect, it } from 'vitest';
import { Contact } from './contact.model';
import { exportToVCard, foldLine, vcardFileName } from './vcard';

function buildContact(overrides: Partial<Contact> = {}): Contact {
  return {
    id: 1,
    first_name: 'Ada',
    last_name: 'Lovelace',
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
    ...overrides,
  };
}

describe('exportToVCard', () => {
  it('writes only the mandatory lines for a contact without title, company, url or note', () => {
    const text = exportToVCard(buildContact({ first_name: 'Bare', last_name: 'Token' }));

    expect(text.split('\r\n')).toEqual([
      'BEGIN:VCARD',
      'VERSION:3.0',
      'N:Token;Bare;;;',
      'FN:Bare Token',
      'END:VCARD',
    ]);
  });

  it('writes the title, organisation, typed emails and phones, url and escaped note', () => {
    const contact = buildContact({
      first_name: 'Vee',
      last_name: 'Tok',
      title: 'CTO, Jr',
      email_jsonb: [
        { email: 'w@example.invalid', type: 'Work' },
        { email: 'h@example.invalid', type: 'Home' },
      ],
      phone_jsonb: [{ number: '+34 600', type: 'Other' }],
      linkedin_url: 'https://linkedin.example.invalid/in/vee',
      background: 'line one\nline, two; three \\ end',
    });

    const lines = exportToVCard(contact, 'Card Corp').split('\r\n');

    expect(lines).toContain('N:Tok;Vee;;;');
    expect(lines).toContain('FN:Vee Tok');
    expect(lines).toContain('TITLE:CTO, Jr');
    expect(lines).toContain('ORG:Card Corp');
    expect(lines).toContain('EMAIL;TYPE=WORK:w@example.invalid');
    expect(lines).toContain('EMAIL;TYPE=HOME:h@example.invalid');
    expect(lines).toContain('TEL;TYPE=OTHER:+34 600');
    expect(lines).toContain('URL:https://linkedin.example.invalid/in/vee');
    expect(lines).toContain('NOTE:line one\\nline\\, two\\; three \\\\ end');
    expect(lines[lines.length - 1]).toBe('END:VCARD');
  });

  it('throws a TypeError mentioning toUpperCase when an email has no type', () => {
    const contact = buildContact({ email_jsonb: [{ email: 'x@example.invalid', type: null }] });

    expect(() => exportToVCard(contact)).toThrow(TypeError);
    expect(() => exportToVCard(contact)).toThrow(/toUpperCase/);
  });

  it('writes the photo as a folded base64 PHOTO line', () => {
    const base64 = 'A'.repeat(100);

    const lines = exportToVCard(buildContact(), undefined, {
      base64,
      mimeType: 'image/png',
    }).split('\r\n');

    const photoStart = lines.indexOf('PHOTO;ENCODING=b;TYPE=PNG:' + base64.slice(0, 75 - 'PHOTO;ENCODING=b;TYPE=PNG:'.length));
    expect(photoStart).toBeGreaterThan(-1);
    expect(lines[photoStart + 1].startsWith(' ')).toBe(true);
  });
});

describe('foldLine', () => {
  it('splits a 200 character line into 75 character lines, continuations starting with a space', () => {
    const line = 'a'.repeat(200);

    const folded = foldLine(line).split('\r\n');

    expect(folded).toHaveLength(3);
    expect(folded[0]).toHaveLength(75);
    expect(folded[1]).toHaveLength(75);
    expect(folded[1].startsWith(' ')).toBe(true);
    expect(folded.map((part, index) => (index === 0 ? part : part.slice(1))).join('')).toBe(line);
  });

  it('leaves a short line unchanged', () => {
    expect(foldLine('SHORT:line')).toBe('SHORT:line');
  });
});

describe('vcardFileName', () => {
  it('names the file after first and last name', () => {
    expect(vcardFileName(buildContact({ first_name: 'Vee', last_name: 'Tok' }))).toBe(
      'Vee_Tok.vcf',
    );
  });
});
