import { Deal } from '../deals/deal.model';
import { LabeledValue } from '../core/default-configuration';

/** Port of src/lib/toSlug.ts: the value of an item is derived from its label. */
export function toSlug(label: string): string {
  return label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/** Gives every item a value, deriving it from the label when it is empty. */
export function ensureValues<T extends LabeledValue>(items: T[]): T[] {
  return items.map((item) => ({ ...item, value: item.value || toSlug(item.label) }));
}

export type SettingsListField = 'stage' | 'categories';

function valuesUsedBy(deal: Deal, field: SettingsListField): string[] {
  const raw: string | string[] | null = field === 'stage' ? deal.stage : deal.categories;
  return [raw]
    .flat()
    .filter((value): value is string => typeof value === 'string' && value !== '');
}

/**
 * Validates a stages or categories list before saving (port of SettingsPage.tsx validateItemsInUse).
 * Returns null when valid, otherwise the message to show under the list.
 */
export function validateItemsInUse(
  items: LabeledValue[],
  deals: Deal[] | null,
  field: SettingsListField,
  displayName: 'stages' | 'categories',
): string | null {
  const slugs = items.map((item) => item.value || toSlug(item.label));

  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const slug of slugs) {
    if (seen.has(slug)) duplicates.add(slug);
    seen.add(slug);
  }
  if (duplicates.size > 0) {
    return `Duplicate ${displayName}: ${[...duplicates].join(', ')}`;
  }

  if (deals === null) return 'Validating…';

  const values = new Set(slugs);
  const inUse = new Set<string>();
  for (const deal of deals) {
    for (const value of valuesUsedBy(deal, field)) {
      if (!values.has(value)) inUse.add(value);
    }
  }
  if (inUse.size > 0) {
    return `Cannot remove ${displayName} that are still used by deals: ${[...inUse].join(', ')}`;
  }
  return null;
}
