/** Error shape returned by supabase-js; the app turns it into Error(message) so callers see the backend text. */
export interface ErrorLike {
  message: string;
}

/** Descending order with nulls last, as ra-data-postgrest sends it ('desc,nullslast'). */
export const DESCENDING_NULLS_LAST = { ascending: false, nullsFirst: false } as const;

export function throwOnError(error: ErrorLike | null): void {
  if (error) throw new Error(error.message);
}

/**
 * Returns the rows of a successful query. The untyped client yields `unknown` rows, so the caller
 * names the expected row type through T.
 */
export function unwrap<T>(result: { data: unknown; error: ErrorLike | null }): T {
  throwOnError(result.error);
  if (result.data === null || result.data === undefined) throw new Error('No data returned');
  return result.data as T;
}
