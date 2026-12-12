import { Injectable, inject } from '@angular/core';
import { AuthService } from '../../core/auth.service';
import { SupabaseService } from '../../core/supabase.service';

export interface CompanyRecord {
  id: number;
  name: string;
}

interface ErrorLike {
  message: string;
}

/** A name as a quoted PostgREST `in` list item, with backslashes and quotes escaped. */
function quoteName(name: string): string {
  return `"${name.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`;
}

/**
 * Resolves company names of an import to company records, creating the unknown ones. Matching is
 * exact after trimming (case sensitive); when several companies share a name the lowest id wins.
 * The cache lasts for the signed-in salesperson, so a sign-out or a user change clears it.
 */
@Injectable({ providedIn: 'root' })
export class CompanyResolverService {
  private readonly supabase = inject(SupabaseService);
  private readonly auth = inject(AuthService);

  private readonly cache = new Map<string, CompanyRecord>();
  private cacheOwner: number | undefined;

  /** Companies by trimmed name, creating the missing ones once each. */
  async resolve(names: readonly string[]): Promise<Map<string, CompanyRecord>> {
    this.clearCacheOfOtherUser();
    const trimmed = [...new Set(names.map((name) => name.trim()))];
    await this.fetchExisting(trimmed.filter((name) => !this.cache.has(name)), trimmed.length);
    await Promise.all(
      trimmed.filter((name) => !this.cache.has(name)).map((name) => this.createCompany(name)),
    );

    const resolved = new Map<string, CompanyRecord>();
    for (const name of trimmed) {
      const company = this.cache.get(name);
      if (company) resolved.set(name, company);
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
   * Reads the companies with the given names, page after page (names are not unique, so duplicates
   * can fill a page), until every name is cached or a short page ends the search.
   */
  private async fetchExisting(uncached: string[], perPage: number): Promise<void> {
    if (uncached.length === 0) return;
    const filter = `(${uncached.map(quoteName).join(',')})`;
    for (let page = 0; uncached.some((name) => !this.cache.has(name)); page += 1) {
      const from = page * perPage;
      const rows = await this.unwrap<{ id: number; name: string }[]>(
        await this.supabase.client
          .from('companies_summary')
          .select('*')
          .filter('name', 'in', filter)
          .order('id', { ascending: true })
          .range(from, from + perPage - 1),
      );
      for (const row of rows) {
        const key = row.name.trim();
        if (!this.cache.has(key)) this.cache.set(key, { id: row.id, name: row.name });
      }
      if (rows.length < perPage) return;
    }
  }

  private async createCompany(name: string): Promise<void> {
    if (this.cache.has(name)) return;
    const identity = this.auth.identity();
    if (!identity) throw new Error('Not signed in');
    const created = await this.unwrap<CompanyRecord>(
      await this.supabase.client
        .from('companies')
        .insert({ name, created_at: new Date().toISOString(), sales_id: identity.id })
        .select('*')
        .single(),
    );
    this.cache.set(name, created);
  }

  private unwrap<T>(result: { data: unknown; error: ErrorLike | null }): T {
    if (result.error) throw new Error(result.error.message);
    return result.data as T;
  }
}
