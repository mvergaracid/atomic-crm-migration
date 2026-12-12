import { DEFAULT_DEAL_CATEGORIES, LabeledValue } from '../core/default-configuration';

const SEARCH_COLUMNS = ['name', 'description'] as const;

/** Splits a free-text query into its words, like ra-data-postgrest does. */
export function splitWords(query: string): string[] {
  return query.trim().split(/\s+/).filter((word) => word.length > 0);
}

function isLabeledValueList(value: unknown): value is LabeledValue[] {
  return Array.isArray(value);
}

/**
 * Builds the PostgREST `or` expression for a deal full-text search, reproducing the React
 * provider: each word is matched in name and description, plus the categories whose value
 * or label contains a word. The stored configuration is read fresh on every search, as
 * React does. Special characters are not escaped, as in React.
 */
export async function buildDealSearchOr(
  query: string,
  fetchStoredConfig: () => Promise<Record<string, unknown>>,
): Promise<string> {
  const words = splitWords(query);
  const parts = SEARCH_COLUMNS.flatMap((column) =>
    words.map((word) => `${column}.ilike.*${word}*`),
  );

  const stored = await fetchStoredConfig();
  const categories = isLabeledValueList(stored['dealCategories'])
    ? stored['dealCategories']
    : DEFAULT_DEAL_CATEGORIES;
  const lowerWords = splitWords(query.toLowerCase());
  const matches = categories.filter((category) =>
    lowerWords.some(
      (word) =>
        category.value.toLowerCase().includes(word) || category.label.toLowerCase().includes(word),
    ),
  );
  if (matches.length > 0) {
    const values = matches.map((match) => `"${match.value}"`).join(',');
    parts.push(`categories.ov.{${values}}`);
  }
  return parts.join(',');
}
