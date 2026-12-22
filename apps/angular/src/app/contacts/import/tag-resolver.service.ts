import { Injectable, inject } from '@angular/core';
import { AuthService } from '../../core/auth.service';
import { SupabaseService } from '../../core/supabase.service';
import { Tag } from '../contact.model';
import { TagsApiService } from '../tags-api.service';
import { throwOnError } from '../supabase-result';

/** Color of the tags an import creates (React's createEachRow default). */
export const IMPORTED_TAG_COLOR = '#f9f9f9';

/** A name as a quoted PostgREST `in` list item, with backslashes and quotes escaped. */
function quoteName(name: string): string {
  return `"${name.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`;
}

/**
 * Resolves the tag names of an import to tag records, creating the unknown ones once each. Names are
 * matched exactly after trimming; the cache lasts for the signed-in salesperson, like the company cache.
 */
@Injectable({ providedIn: 'root' })
export class TagResolverService {
  private readonly supabase = inject(SupabaseService);
  private readonly auth = inject(AuthService);
  private readonly tagsApi = inject(TagsApiService);

  private readonly cache = new Map<string, Tag>();
  private cacheOwner: number | undefined;

  /** Tags by trimmed name, creating the missing ones (in parallel, once per name). */
  async resolve(names: readonly string[]): Promise<Map<string, Tag>> {
    this.clearCacheOfOtherUser();
    const trimmed = [...new Set(names.map((name) => name.trim()).filter((name) => name !== ''))];
    await this.fetchExisting(trimmed.filter((name) => !this.cache.has(name)), trimmed.length);
    await Promise.all(
      trimmed
        .filter((name) => !this.cache.has(name))
        .map(async (name) => {
          const created = await this.tagsApi.create({ name, color: IMPORTED_TAG_COLOR });
          this.cache.set(name, created);
        }),
    );

    const resolved = new Map<string, Tag>();
    for (const name of trimmed) {
      const tag = this.cache.get(name);
      if (tag) resolved.set(name, tag);
    }
    return resolved;
  }

  private clearCacheOfOtherUser(): void {
    const owner = this.auth.identity()?.id;
    if (owner !== this.cacheOwner) {
      this.cache.clear();
      this.cacheOwner = owner;
    }
  }

  /**
   * Reads the tags with the given names, page after page (names are not unique, so duplicates can
   * fill a page), until every name is cached or a short page ends the search.
   */
  private async fetchExisting(uncached: string[], perPage: number): Promise<void> {
    if (uncached.length === 0) return;
    const filter = `(${uncached.map(quoteName).join(',')})`;
    for (let page = 0; uncached.some((name) => !this.cache.has(name)); page += 1) {
      const from = page * perPage;
      const { data, error } = await this.supabase.client
        .from('tags')
        .select('*')
        .filter('name', 'in', filter)
        .order('id', { ascending: true })
        .range(from, from + perPage - 1);
      throwOnError(error);
      const rows = (data ?? []) as Tag[];
      for (const row of rows) {
        const key = row.name.trim();
        if (!this.cache.has(key)) this.cache.set(key, row);
      }
      if (rows.length < perPage) return;
    }
  }
}
