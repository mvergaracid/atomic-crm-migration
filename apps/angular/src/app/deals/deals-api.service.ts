import { Injectable, inject } from '@angular/core';
import { SupabaseClient } from '@supabase/supabase-js';
import { SupabaseService } from '../core/supabase.service';
import { Deal, DealListFilters } from './deal.model';
import { splitWords } from './deal-search';

/** Query returned by `from(...).select(...)`, so list filters can be chained on it. */
type SelectQuery = ReturnType<ReturnType<SupabaseClient['from']>['select']>;

interface ErrorLike {
  message: string;
}

export interface CompanyOption {
  id: number;
  name: string;
}

export interface ContactOption {
  id: number;
  first_name: string;
  last_name: string;
  title: string | null;
  company_name: string | null;
}

export interface SalesOption {
  id: number;
  first_name: string;
  last_name: string;
}

const SEARCH_PAGE_SIZE = 25;
const BOARD_LIMIT = 100;
const EXPORT_LIMIT = 1000;
const COMPANY_SEARCH_COLUMNS = ['name', 'phone_number', 'website', 'zipcode', 'city', 'state_abbr'];
const DESCENDING_NULLS_LAST = { ascending: false, nullsFirst: false } as const;

function throwOnError(error: ErrorLike | null): void {
  if (error) throw new Error(error.message);
}

/**
 * Returns the rows of a successful query. The untyped client yields `unknown` rows, so the
 * caller names the expected row type through T.
 */
function unwrap<T>(result: { data: unknown; error: ErrorLike | null }): T {
  throwOnError(result.error);
  if (result.data === null || result.data === undefined) throw new Error('No data returned');
  return result.data as T;
}

/** OR expression matching every word in each of the given columns (ilike, unescaped). */
function wordsOr(columns: string[], query: string): string {
  return columns
    .flatMap((column) => splitWords(query).map((word) => `${column}.ilike.*${word}*`))
    .join(',');
}

/** OR expression matching every word in first_name and last_name, word by word. */
function personWordsOr(query: string): string {
  return splitWords(query)
    .flatMap((word) => [`first_name.ilike.*${word}*`, `last_name.ilike.*${word}*`])
    .join(',');
}

/**
 * Data access for deals, reproducing the React Supabase provider's queries (filters, order
 * and limits). Every method throws Error(error.message) when Supabase returns an error.
 */
@Injectable({ providedIn: 'root' })
export class DealsApiService {
  private readonly supabase = inject(SupabaseService);

  /** Board query: list filters, index descending, at most 100 rows (no pagination). */
  async listBoard(filters: DealListFilters, searchOr: string | null): Promise<Deal[]> {
    const query = this.applyListFilters(this.from().select('*'), filters, searchOr)
      .order('index', DESCENDING_NULLS_LAST)
      .range(0, BOARD_LIMIT - 1);
    return unwrap(await query);
  }

  /** Same list as the board, up to 1000 rows, for the CSV export. */
  async listForExport(filters: DealListFilters, searchOr: string | null): Promise<Deal[]> {
    const query = this.applyListFilters(this.from().select('*'), filters, searchOr)
      .order('index', DESCENDING_NULLS_LAST)
      .range(0, EXPORT_LIMIT - 1);
    return unwrap(await query);
  }

  /** Archived deals, most recently archived first, with no list filters. */
  async listArchived(): Promise<Deal[]> {
    const query = this.from()
      .select('*')
      .not('archived_at', 'is', null)
      .order('archived_at', DESCENDING_NULLS_LAST)
      .range(0, EXPORT_LIMIT - 1);
    return unwrap(await query);
  }

  async getOne(id: number): Promise<Deal> {
    return unwrap(await this.from().select('*').eq('id', id).single());
  }

  async create(payload: Partial<Deal>): Promise<Deal> {
    return unwrap(await this.from().insert(payload).select('*').single());
  }

  async update(id: number, patch: Partial<Deal>): Promise<Deal> {
    return unwrap(await this.from().update(patch).eq('id', id).select('*').single());
  }

  async remove(id: number): Promise<void> {
    const { error } = await this.from().delete().eq('id', id);
    throwOnError(error);
  }

  /** Deals of one stage (archived included), index ascending; the limit is 100 or 1000. */
  async stageDeals(stage: string, limit: 100 | 1000): Promise<Deal[]> {
    const query = this.from()
      .select('*')
      .eq('stage', stage)
      .order('index', { ascending: true })
      .range(0, limit - 1);
    return unwrap(await query);
  }

  /** Highest index in a stage (nulls last), or -1 when there is none. */
  async lastIndexOf(stage: string): Promise<number> {
    const rows = unwrap<Deal[]>(
      await this.from()
        .select('*')
        .eq('stage', stage)
        .order('index', DESCENDING_NULLS_LAST)
        .range(0, 0),
    );
    return rows[0]?.index ?? -1;
  }

  /** Number of deals, read with a GET (not HEAD) so rule tests can intercept it. */
  async countAll(): Promise<number> {
    const { count, error } = await this.from()
      .select('id', { count: 'exact' })
      .order('id', DESCENDING_NULLS_LAST)
      .range(0, 0);
    throwOnError(error);
    return count ?? 0;
  }

  async hasAnyContact(): Promise<boolean> {
    const rows = unwrap<unknown[]>(
      await this.supabase.client
        .from('contacts_summary')
        .select('*')
        .order('id', DESCENDING_NULLS_LAST)
        .range(0, 0),
    );
    return rows.length > 0;
  }

  async companyNames(ids: number[]): Promise<Map<number, string>> {
    if (ids.length === 0) return new Map();
    const rows = unwrap<CompanyOption[]>(
      await this.supabase.client.from('companies').select('id, name').in('id', ids),
    );
    return new Map(rows.map((row) => [row.id, row.name]));
  }

  async searchCompanies(query: string): Promise<CompanyOption[]> {
    let request = this.supabase.client.from('companies_summary').select('id, name');
    if (query) {
      request = request.or(wordsOr(COMPANY_SEARCH_COLUMNS, query));
    }
    return unwrap(
      await request.order('id', DESCENDING_NULLS_LAST).range(0, SEARCH_PAGE_SIZE - 1),
    );
  }

  async searchContacts(query: string): Promise<ContactOption[]> {
    let request = this.supabase.client
      .from('contacts_summary')
      .select('id, first_name, last_name, title, company_name');
    if (query) {
      request = request.or(personWordsOr(query));
    }
    return unwrap(
      await request.order('id', DESCENDING_NULLS_LAST).range(0, SEARCH_PAGE_SIZE - 1),
    );
  }

  async contactsByIds(ids: number[]): Promise<ContactOption[]> {
    if (ids.length === 0) return [];
    return unwrap(
      await this.supabase.client
        .from('contacts_summary')
        .select('id, first_name, last_name, title, company_name')
        .in('id', ids),
    );
  }

  /** Enabled salespeople, by last name ascending. */
  async searchSales(query: string): Promise<SalesOption[]> {
    let request = this.supabase.client
      .from('sales')
      .select('id, first_name, last_name')
      .neq('disabled', true);
    if (query) {
      request = request.or(personWordsOr(query));
    }
    return unwrap(
      await request.order('last_name', { ascending: true }).range(0, SEARCH_PAGE_SIZE - 1),
    );
  }

  async salesByIds(ids: number[]): Promise<SalesOption[]> {
    if (ids.length === 0) return [];
    return unwrap(
      await this.supabase.client
        .from('sales')
        .select('id, first_name, last_name')
        .in('id', ids),
    );
  }

  /** All deals for the settings page, id descending (the default list order). */
  async listDealsForSettings(): Promise<Deal[]> {
    return unwrap(
      await this.from()
        .select('*')
        .order('id', DESCENDING_NULLS_LAST)
        .range(0, EXPORT_LIMIT - 1),
    );
  }

  private from() {
    return this.supabase.client.from('deals');
  }

  /**
   * Applies the permanent non-archived filter and the list filters. Categories use overlap
   * (`ov`), as in React. Only the keys that are present are applied.
   */
  private applyListFilters(
    query: SelectQuery,
    filters: DealListFilters,
    searchOr: string | null,
  ): SelectQuery {
    let request = query.is('archived_at', null);
    if (filters.sales_id !== undefined) {
      request = request.eq('sales_id', filters.sales_id);
    }
    if (filters.company_id !== undefined) {
      request = request.eq('company_id', filters.company_id);
    }
    if (filters.categories && filters.categories.length > 0) {
      const values = filters.categories.map((value) => `"${value}"`).join(',');
      request = request.filter('categories', 'ov', `{${values}}`);
    }
    if (searchOr) {
      request = request.or(searchOr);
    }
    return request;
  }
}
