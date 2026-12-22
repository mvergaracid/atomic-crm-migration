import { describe, expect, it } from 'vitest';
import {
  cleanContactArrayFields,
  cleanupContactForCreate,
  namesFromEmail,
  positionPrefix,
  taskCountLabel,
  toTelHref,
  validateEmail,
  validateLinkedinUrl,
} from './contact-model';

describe('cleanContactArrayFields', () => {
  it('removes email and phone rows that have no value and keeps the rest', () => {
    const cleaned = cleanContactArrayFields({
      email_jsonb: [
        { email: null, type: 'Work' },
        { email: 'ada@example.com', type: 'Home' },
      ],
      phone_jsonb: [{ number: null, type: 'Work' }],
    });

    expect(cleaned.email_jsonb).toEqual([{ email: 'ada@example.com', type: 'Home' }]);
  });

  it('stores null, not an empty array, when no row is left', () => {
    const cleaned = cleanContactArrayFields({
      email_jsonb: [{ email: null, type: 'Work' }],
      phone_jsonb: [],
    });

    expect(cleaned.email_jsonb).toBeNull();
    expect(cleaned.phone_jsonb).toBeNull();
  });

  it('returns a new object and leaves the input untouched', () => {
    const input = { email_jsonb: [{ email: null, type: 'Work' }], phone_jsonb: null };

    const cleaned = cleanContactArrayFields(input);

    expect(cleaned).not.toBe(input);
    expect(input.email_jsonb).toHaveLength(1);
  });
});

describe('cleanupContactForCreate', () => {
  it('sets first_seen and last_seen to the given moment and empties the tags', () => {
    const now = new Date('2026-12-02T12:00:00Z');

    const payload = cleanupContactForCreate({ first_name: 'Ada', tags: [4, 5] }, now);

    expect(payload.first_seen).toBe('2026-12-02T12:00:00.000Z');
    expect(payload.last_seen).toBe('2026-12-02T12:00:00.000Z');
    expect(payload.tags).toEqual([]);
  });
});

describe('validateEmail', () => {
  it('reports a non-empty value that is not an email address', () => {
    expect(validateEmail('not-an-email')).toBe('Must be a valid email');
  });

  it('accepts a valid address and an empty value', () => {
    expect(validateEmail('ada@example.com')).toBeNull();
    expect(validateEmail('')).toBeNull();
  });
});

describe('validateLinkedinUrl', () => {
  it('accepts a linkedin.com profile link, with or without www', () => {
    expect(validateLinkedinUrl('https://example.com/in/ada')).toBe('URL must be from linkedin.com');
    expect(validateLinkedinUrl('https://www.linkedin.com/in/ada')).toBeNull();
  });

  it('reports a value that is not a URL at all', () => {
    expect(validateLinkedinUrl('not a url')).toBe('Must be a valid URL');
  });

  it('accepts a host that only loosely matches linkedin.com, as the original does', () => {
    expect(validateLinkedinUrl('http://linkedinxcom/in/loose')).toBeNull();
  });

  it('accepts an empty value', () => {
    expect(validateLinkedinUrl('')).toBeNull();
  });
});

describe('namesFromEmail', () => {
  it('suggests capitalised first and last names from a dotted address', () => {
    const names = namesFromEmail('john.smith@x', { first_name: null, last_name: null });

    expect(names).toEqual({ first_name: 'John', last_name: 'Smith' });
  });

  it('suggests an empty last name when the address has no dot', () => {
    const names = namesFromEmail('cher@x', { first_name: null, last_name: null });

    expect(names).toEqual({ first_name: 'Cher', last_name: '' });
  });

  it('leaves names alone when a name is already filled in', () => {
    const names = namesFromEmail('john.smith@x', { first_name: 'Ada', last_name: null });

    expect(names).toBeNull();
  });
});

describe('toTelHref', () => {
  it('keeps digits and plus signs and turns an extension into a pause', () => {
    expect(toTelHref('+34 600 123 456 x123')).toBe('tel:+34600123456,123');
  });

  it('turns a written extension into a pause', () => {
    expect(toTelHref('(555) 010-2000 ext. 45')).toBe('tel:5550102000,45');
  });

  it('strips separators from a plain number', () => {
    expect(toTelHref('555.010.3000')).toBe('tel:5550103000');
  });
});

describe('positionPrefix', () => {
  it('adds " at " after the title only when there is also a company', () => {
    expect(positionPrefix('CTO', 3)).toBe('CTO at ');
    expect(positionPrefix('CTO', null)).toBe('CTO');
  });
});

describe('taskCountLabel', () => {
  it('uses the singular only for exactly one task', () => {
    expect(taskCountLabel(1)).toBe('1 task');
    expect(taskCountLabel(0)).toBe('0 tasks');
    expect(taskCountLabel(2)).toBe('2 tasks');
  });
});
