import { describe, expect, it } from 'vitest';
import { DEFAULT_DEAL_CATEGORIES, DEFAULT_DEAL_STAGES } from '../../core/default-configuration';
import {
  toClosingDate,
  toConfiguredValue,
  toConfiguredValues,
  toInteger,
  toIsoDate,
} from './parse-cell';

describe('toInteger', () => {
  it('rounds a decimal amount to the nearest integer', () => {
    expect(toInteger('4500.50')).toBe(4501);
    expect(toInteger('4500.4')).toBe(4500);
  });

  it('leaves an empty or non numeric amount undefined', () => {
    expect(toInteger('abc')).toBeUndefined();
    expect(toInteger('')).toBeUndefined();
    expect(toInteger(null)).toBeUndefined();
  });
});

describe('toConfiguredValue', () => {
  it('matches a stage by its label ignoring case', () => {
    expect(toConfiguredValue('IN NEGOTIATION', DEFAULT_DEAL_STAGES)).toBe('in-negociation');
  });

  it('matches a stage by its stored value', () => {
    expect(toConfiguredValue('proposal-sent', DEFAULT_DEAL_STAGES)).toBe('proposal-sent');
  });

  it('returns undefined for a value that matches no option', () => {
    expect(toConfiguredValue('no such stage', DEFAULT_DEAL_STAGES)).toBeUndefined();
  });
});

describe('toConfiguredValues', () => {
  it('splits on semicolons and accepts labels, dropping unknown entries', () => {
    expect(toConfiguredValues('Website design; UI Design', DEFAULT_DEAL_CATEGORIES)).toEqual([
      'website-design',
      'ui-design',
    ]);
  });

  it('splits on commas and drops unknown entries', () => {
    expect(
      toConfiguredValues('copywriting, NOT A CATEGORY, Other', DEFAULT_DEAL_CATEGORIES),
    ).toEqual(['copywriting', 'other']);
  });

  it('returns an empty list when no entry is known', () => {
    expect(toConfiguredValues('nothing known', DEFAULT_DEAL_CATEGORIES)).toEqual([]);
  });
});

describe('toIsoDate', () => {
  it('accepts a plain YYYY-MM-DD date as UTC midnight', () => {
    expect(toIsoDate('2026-09-30')).toBe('2026-09-30T00:00:00.000Z');
  });

  it('refuses an impossible day that would roll over', () => {
    expect(toIsoDate('2026-02-31')).toBeUndefined();
  });

  it('refuses a date in another format', () => {
    expect(toIsoDate('09/30/2026')).toBeUndefined();
  });
});

describe('toClosingDate', () => {
  it('keeps a valid date in the allowed range', () => {
    expect(toClosingDate('2026-09-30')).toBe('2026-09-30');
  });

  it('drops dates outside the allowed range or impossible ones', () => {
    expect(toClosingDate('1899-12-31')).toBeUndefined();
    expect(toClosingDate('2901-01-01')).toBeUndefined();
    expect(toClosingDate('2026-02-31')).toBeUndefined();
    expect(toClosingDate('09/30/2026')).toBeUndefined();
  });
});
