import { Injectable, computed, inject, signal } from '@angular/core';
import { ConfigurationService } from '../core/configuration.service';
import { DealsApiService } from './deals-api.service';
import { buildDealSearchOr } from './deal-search';
import { Deal, DealListFilters } from './deal.model';

/**
 * Shared state of the deals list (filters, loaded rows, company names). It lives in a root
 * service so the filters survive opening and closing the deal dialogs and navigating away.
 */
@Injectable({ providedIn: 'root' })
export class DealsBoardStore {
  private readonly api = inject(DealsApiService);
  private readonly configuration = inject(ConfigurationService);

  readonly filters = signal<DealListFilters>({});
  /** null while the board is loading. */
  readonly deals = signal<Deal[] | null>(null);
  readonly companyNames = signal<ReadonlyMap<number, string>>(new Map());
  /** Optimistic columns used while a drop is being saved. */
  readonly localColumns = signal<Record<string, Deal[]> | null>(null);
  readonly hiddenIds = signal<ReadonlySet<number>>(new Set());
  /** Bumped after every reload; lists that depend on the board read it to refresh. */
  readonly version = signal(0);
  readonly hasFilters = computed(() => Object.keys(this.filters()).length > 0);

  async reload(): Promise<void> {
    const rows = await this.api.listBoard(this.filters(), await this.searchExpression());

    this.deals.set(rows);
    this.localColumns.set(null);
    this.companyNames.set(await this.loadCompanyNames(rows));
    this.version.update((current) => current + 1);
  }

  setFilters(next: DealListFilters): Promise<void> {
    this.filters.set(withoutEmptyValues(next));
    return this.reload();
  }

  /** Rows of the current list for the CSV export: the same filters as the board, up to 1000. */
  async exportRows(): Promise<Deal[]> {
    return this.api.listForExport(this.filters(), await this.searchExpression());
  }

  /** The free-text search as a PostgREST `or` expression, or null when there is no search text. */
  private async searchExpression(): Promise<string | null> {
    const text = this.filters().q;
    return text ? buildDealSearchOr(text, () => this.configuration.fetchStoredConfig()) : null;
  }

  private async loadCompanyNames(rows: Deal[]): Promise<Map<number, string>> {
    const ids = [
      ...new Set(rows.map((row) => row.company_id).filter((id): id is number => id !== null)),
    ];
    if (ids.length === 0) return new Map();
    return this.api.companyNames(ids);
  }
}

/** Drops the keys that have no value (empty search text, empty category list). */
function withoutEmptyValues(filters: DealListFilters): DealListFilters {
  const cleaned: DealListFilters = {};
  if (filters.q) cleaned.q = filters.q;
  if (filters.company_id !== undefined) cleaned.company_id = filters.company_id;
  if (filters.categories && filters.categories.length > 0) cleaned.categories = filters.categories;
  if (filters.sales_id !== undefined) cleaned.sales_id = filters.sales_id;
  return cleaned;
}
