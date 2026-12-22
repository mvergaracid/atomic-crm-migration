import { Injectable, inject } from '@angular/core';
import { SupabaseClient } from '@supabase/supabase-js';
import { SupabaseService } from '../core/supabase.service';
import { splitWords } from '../deals/deal-search';
import { applyContactFilters, buildContactSearchOr, LIST_PER_PAGE } from './contact-list-filters';
import { Contact, ContactFilter, ContactSort, ContactSummary, SalesPerson } from './contact.model';
import { DESCENDING_NULLS_LAST, ErrorLike, throwOnError, unwrap } from './supabase-result';

export type { ContactSummary } from './contact.model';

/** Query returned by `from(...).select(...)`, so list filters can be chained on it. */
type SelectQuery = ReturnType<ReturnType<SupabaseClient['from']>['select']>;

export interface ContactListPage {
  rows: ContactSummary[];
  total: number;
}

export interface CompanyOption {
  id: number;
  name: string;
}

interface IdRow {
  id: number;
}

const SELECT_ALL_LIMIT = 250;
const EXPORT_LIMIT = 1000;
const ACTIVE_SALES_LIMIT = 25;
const OTHER_SALES_LIMIT = 10;
const COMPANY_PICKER_LIMIT = 10;
const MERGE_CANDIDATES_LIMIT = 25;
const SAME_NAME_LIMIT = 10;
const COMPANY_SEARCH_COLUMNS = ['name', 'phone_number', 'website', 'zipcode', 'city', 'state_abbr'];

/** OR expression matching every word in each of the given columns (ilike, unescaped), as the deals search. */
function wordsOr(columns: string[], query: string): string {
  return columns
    .flatMap((column) => splitWords(query).map((word) => `${column}.ilike.*${word}*`))
    .join(',');
}

/**
 * Data calls on the contacts_summary view (reads) and the contacts table (writes), reproducing the
 * queries of the React Supabase provider. Every method throws Error(error.message) on a backend error.
 */
@Injectable({ providedIn: 'root' })
export class ContactsApiService {
  private readonly supabase = inject(SupabaseService);

  /** One page of the list: filters, order, LIST_PER_PAGE rows, with the total count. */
  async list(filter: ContactFilter, sort: ContactSort, page: number): Promise<ContactListPage> {
    const first = (page - 1) * LIST_PER_PAGE;
    const query = this.sorted(
      applyContactFilters(this.summaries().select('*', { count: 'exact' }), filter),
      sort,
    ).range(first, first + LIST_PER_PAGE - 1);
    const { data, error, count } = await query;
    throwOnError(error);
    return { rows: unwrap<ContactSummary[]>({ data, error }), total: count ?? 0 };
  }

  /** Ids of up to 250 contacts matching the list (the "select all" action). */
  async selectAllIds(filter: ContactFilter, sort: ContactSort): Promise<number[]> {
    const query = this.sorted(
      applyContactFilters(this.summaries().select('id'), filter),
      sort,
    ).range(0, SELECT_ALL_LIMIT - 1);
    const rows = unwrap<IdRow[]>(await query);
    return rows.map((row) => row.id);
  }

  /** Same list as the screen, up to 1000 rows, for the CSV export. */
  async listForExport(filter: ContactFilter, sort: ContactSort): Promise<ContactSummary[]> {
    const query = this.sorted(
      applyContactFilters(this.summaries().select('*'), filter),
      sort,
    ).range(0, EXPORT_LIMIT - 1);
    return unwrap(await query);
  }

  /** One contact from the view, with the computed columns (used by the show page and the edit form). */
  async getSummary(id: number): Promise<ContactSummary> {
    return unwrap(await this.summaries().select('*').eq('id', id).single());
  }

  /** Rows of the contacts table (not the view) for the given ids; used by bulk tagging and recent contacts. */
  async getManyFromTable(ids: number[]): Promise<Contact[]> {
    if (ids.length === 0) return [];
    return unwrap(await this.supabase.client.from('contacts').select('*').in('id', ids));
  }

  async create(payload: Partial<Contact>): Promise<Contact> {
    return unwrap(await this.contacts().insert(payload).select('*').single());
  }

  /** PATCH with only the changed fields; the caller decides which fields are sent. */
  async update(id: number, patch: Partial<Contact>): Promise<Contact> {
    return unwrap(await this.contacts().update(patch).eq('id', id).select('*').single());
  }

  async remove(id: number): Promise<void> {
    const { error } = await this.contacts().delete().eq('id', id);
    throwOnError(error);
  }

  async removeMany(ids: number[]): Promise<void> {
    const { error } = await this.contacts().delete().in('id', ids);
    throwOnError(error);
  }

  /** Active salespeople (not disabled) for the sales picker of the form, by last name, 25 rows. */
  async activeSales(): Promise<SalesPerson[]> {
    return unwrap(
      await this.salesQuery()
        .neq('disabled', true)
        .order('last_name', { ascending: true })
        .range(0, ACTIVE_SALES_LIMIT - 1),
    );
  }

  /** Active salespeople other than the given identity, at most 10 (the "Me" and other-sales filters). */
  async otherActiveSales(identityId: number): Promise<SalesPerson[]> {
    return unwrap(
      await this.salesQuery()
        .neq('disabled', true)
        .neq('id', identityId)
        .order('last_name', { ascending: true })
        .range(0, OTHER_SALES_LIMIT - 1),
    );
  }

  async salesByIds(ids: number[]): Promise<SalesPerson[]> {
    if (ids.length === 0) return [];
    return unwrap(await this.salesQuery().in('id', ids));
  }

  /** Full name of one salesperson, or null when there is none. */
  async salesName(id: number): Promise<string | null> {
    const [sale] = await this.salesByIds([id]);
    return sale ? `${sale.first_name} ${sale.last_name}` : null;
  }

  async companiesByIds(ids: number[]): Promise<CompanyOption[]> {
    if (ids.length === 0) return [];
    return unwrap(await this.supabase.client.from('companies').select('id, name').in('id', ids));
  }

  /** Companies matching the picker's words, newest id first, 10 rows. */
  async searchCompanies(query: string): Promise<CompanyOption[]> {
    let request = this.supabase.client.from('companies_summary').select('id, name');
    if (query) {
      request = request.or(wordsOr(COMPANY_SEARCH_COLUMNS, query));
    }
    return unwrap(
      await request.order('id', DESCENDING_NULLS_LAST).range(0, COMPANY_PICKER_LIMIT - 1),
    );
  }

  /** Candidates for a merge: every other contact, optionally matching a search, newest first. */
  async mergeCandidates(loserId: number, query: string): Promise<ContactSummary[]> {
    let request = this.summaries().select('*').neq('id', loserId);
    if (query) {
      request = request.or(buildContactSearchOr(query));
    }
    return unwrap(
      await request.order('id', DESCENDING_NULLS_LAST).range(0, MERGE_CANDIDATES_LIMIT - 1),
    );
  }

  /** Other contacts with the same first and last name as the given one (never itself). */
  async sameNameContacts(contact: Contact): Promise<ContactSummary[]> {
    return unwrap(
      await this.summaries()
        .select('*')
        .eq('first_name', contact.first_name)
        .eq('last_name', contact.last_name)
        .neq('id', contact.id)
        .order('id', DESCENDING_NULLS_LAST)
        .range(0, SAME_NAME_LIMIT - 1),
    );
  }

  /** Number of tasks of a contact, read with a GET (not HEAD) so rule tests can intercept it. */
  async countTasks(contactId: number): Promise<number> {
    const query = this.supabase.client
      .from('tasks')
      .select('id', { count: 'exact' })
      .eq('contact_id', contactId)
      .range(0, 0);
    return countResult(await query);
  }

  async countNotes(contactId: number): Promise<number> {
    const query = this.supabase.client
      .from('contact_notes')
      .select('id', { count: 'exact' })
      .eq('contact_id', contactId)
      .range(0, 0);
    return countResult(await query);
  }

  async countDeals(contactId: number): Promise<number> {
    const query = this.supabase.client
      .from('deals')
      .select('id', { count: 'exact' })
      .filter('contact_ids', 'cs', `{${contactId}}`)
      .range(0, 0);
    return countResult(await query);
  }

  /**
   * Merges the loser into the winner through the merge_contacts Edge Function, the same call as
   * React. The merge itself (tasks, notes, deals, counters) happens on the server.
   */
  async merge(loserId: number, winnerId: number): Promise<unknown> {
    const { data, error } = await this.supabase.client.functions.invoke('merge_contacts', {
      method: 'POST',
      body: { loserId, winnerId },
    });
    if (error) throw new Error('Failed to merge contacts');
    return data;
  }

  private summaries(): ReturnType<SupabaseClient['from']> {
    return this.supabase.client.from('contacts_summary');
  }

  private contacts(): ReturnType<SupabaseClient['from']> {
    return this.supabase.client.from('contacts');
  }

  private salesQuery(): SelectQuery {
    return this.supabase.client.from('sales').select('id, first_name, last_name');
  }

  /** Orders a list query: ascending, or descending with nulls last (as React). */
  private sorted(query: SelectQuery, sort: ContactSort): SelectQuery {
    return query.order(
      sort.field,
      sort.order === 'ASC' ? { ascending: true } : DESCENDING_NULLS_LAST,
    );
  }
}

/** Exact count of a range(0, 0) GET; throws the backend message on error. */
function countResult(result: { count: number | null; error: ErrorLike | null }): number {
  throwOnError(result.error);
  return result.count ?? 0;
}
