import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ToastService } from '../core/toast.service';
import { ContactsApiService } from './contacts-api.service';
import {
  DEFAULT_SORT_FIELD,
  LIST_PER_PAGE,
  ListQueryParams,
  parseListParams,
  serializeListParams,
} from './contact-list-filters';
import {
  Contact,
  ContactFilter,
  ContactSort,
  ContactSummary,
  SalesPerson,
  Tag,
} from './contact.model';
import { exportContactsCsv, toExportRows } from './contacts-export';
import { TagsApiService } from './tags-api.service';

/**
 * State of the contact list. The URL is the source of truth for the filter, the sort and the
 * page: applyUrl reads it and loads the page, and every change is written back to the URL.
 */
@Injectable({ providedIn: 'root' })
export class ContactListStore {
  private readonly api = inject(ContactsApiService);
  private readonly tagsApi = inject(TagsApiService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);

  readonly filter = signal<ContactFilter>({});
  readonly sort = signal<ContactSort>({ field: DEFAULT_SORT_FIELD, order: 'DESC' });
  readonly page = signal(1);
  /** null while the first page is loading. */
  readonly rows = signal<ContactSummary[] | null>(null);
  readonly total = signal(0);
  readonly tagsById = signal<ReadonlyMap<number, Tag>>(new Map());
  /** Contacts deleted with Undo still pending are hidden from the list. */
  readonly hiddenIds = signal<ReadonlySet<number>>(new Set());
  readonly visibleRows = computed(() => {
    const rows = this.rows();
    const hidden = this.hiddenIds();
    return rows === null ? null : rows.filter((row) => !hidden.has(row.id));
  });
  readonly hasFilters = computed(() => Object.keys(this.filter()).length > 0);
  readonly selectedIds = signal<ReadonlySet<number>>(new Set());
  /** The CSV import dialog is not a route: the "Import CSV" buttons open it through this signal. */
  readonly importDialogOpen = signal(false);

  private readonly lastSelectedId = signal<number | null>(null);
  private requestCount = 0;
  private loadingMore = false;

  /**
   * Row checkbox. A plain click toggles the row. Shift+click applies the state of the clicked row
   * to the range between it and the last row clicked, when that one is on the page.
   */
  toggleRow(id: number, shiftKey: boolean): void {
    const ids = (this.visibleRows() ?? []).map((row) => row.id);
    const last = this.lastSelectedId();
    const current = new Set(this.selectedIds());
    const from = last === null ? -1 : ids.indexOf(last);
    const to = ids.indexOf(id);

    if (shiftKey && from !== -1 && to !== -1) {
      const range = ids.slice(Math.min(from, to), Math.max(from, to) + 1);
      const shouldSelect = !current.has(id);
      for (const rangeId of range) {
        if (shouldSelect) current.add(rangeId);
        else current.delete(rangeId);
      }
    } else if (current.has(id)) {
      current.delete(id);
    } else {
      current.add(id);
    }
    this.selectedIds.set(current);
    this.lastSelectedId.set(id);
  }

  /** "Select all": the ids of the whole list (up to 250), not only the rows on screen. */
  async selectAll(): Promise<void> {
    try {
      const ids = await this.api.selectAllIds(this.filter(), this.sort());
      this.selectedIds.set(new Set(ids));
    } catch (error: unknown) {
      this.reportError(error);
    }
  }

  clearSelection(): void {
    this.selectedIds.set(new Set());
    this.lastSelectedId.set(null);
  }

  /** Downloads the whole list (same filters and order, up to 1000 rows) as contacts.csv. */
  async exportList(): Promise<void> {
    try {
      await this.downloadCsv(await this.api.listForExport(this.filter(), this.sort()));
    } catch (error: unknown) {
      this.reportError(error);
    }
  }

  /**
   * Downloads the selected contacts as contacts.csv. Like React's BulkExportButton (dataProvider.getMany),
   * they are read from the contacts table, so the bulk CSV has the table columns only (no company_name,
   * nb_tasks). This read happens on click, never when the list opens (R-24).
   */
  async exportSelected(): Promise<void> {
    try {
      const rows = await this.api.getManyFromTable([...this.selectedIds()]);
      await this.downloadCsv(rows);
    } catch (error: unknown) {
      this.reportError(error);
    }
  }

  /** Reads the list state from the URL parameters and loads the page. */
  applyUrl(query: ListQueryParams): void {
    const parsed = parseListParams(query);
    this.filter.set(parsed.filter);
    this.sort.set({ field: parsed.sort, order: parsed.order });
    this.page.set(parsed.page);
    void this.reload();
  }

  /** Changing the filter goes back to the first page, as react-admin does. */
  setFilter(filter: ContactFilter): void {
    this.navigate(filter, this.sort(), 1);
  }

  setSort(sort: ContactSort): void {
    this.navigate(this.filter(), sort, 1);
  }

  setPage(page: number): void {
    this.navigate(this.filter(), this.sort(), page);
  }

  /** Loads the current page; a response that a newer request has overtaken is dropped. */
  async reload(): Promise<void> {
    const request = ++this.requestCount;
    try {
      const page = await this.api.list(this.filter(), this.sort(), this.page());
      const tags = await this.tagsApi.byIds(tagIdsOf(page.rows));
      if (request !== this.requestCount) return;
      this.rows.set(page.rows);
      this.total.set(page.total);
      this.tagsById.set(new Map<number, Tag>(tags.map((tag): [number, Tag] => [tag.id, tag])));
    } catch (error: unknown) {
      if (request === this.requestCount) {
        this.toast.show(error instanceof Error ? error.message : 'Unexpected error');
      }
    }
  }

  private async downloadCsv(records: readonly Contact[]): Promise<void> {
    const companyIds = uniqueIds(records.map((row) => row.company_id));
    const salesIds = uniqueIds(records.map((row) => row.sales_id));
    const tagIds = uniqueIds(records.flatMap((row) => row.tags));
    const [companies, sales, tags] = await Promise.all([
      this.api.companiesByIds(companyIds),
      this.api.salesByIds(salesIds),
      this.tagsApi.byIds(tagIds),
    ]);
    exportContactsCsv(
      toExportRows(
        records,
        new Map<number, { name: string }>(
          companies.map((company): [number, { name: string }] => [
            company.id,
            { name: company.name },
          ]),
        ),
        new Map<number, SalesPerson>(sales.map((sale): [number, SalesPerson] => [sale.id, sale])),
        new Map<number, Tag>(tags.map((tag): [number, Tag] => [tag.id, tag])),
      ),
    );
  }

  private reportError(error: unknown): void {
    this.toast.show(error instanceof Error ? error.message : 'Unexpected error');
  }

  /**
   * Appends the next page to the loaded rows (mobile infinite scroll). The next page is derived
   * from the rows already loaded; a URL change in between invalidates the append.
   */
  async loadMore(): Promise<void> {
    const loaded = this.rows();
    if (this.loadingMore || loaded === null || loaded.length >= this.total()) return;
    const request = this.requestCount;
    const nextPage = Math.floor(loaded.length / LIST_PER_PAGE) + 1;
    this.loadingMore = true;
    try {
      const page = await this.api.list(this.filter(), this.sort(), nextPage);
      const tags = await this.tagsApi.byIds(tagIdsOf(page.rows));
      if (request !== this.requestCount) return;
      this.rows.set([...(this.rows() ?? []), ...page.rows]);
      this.total.set(page.total);
      this.mergeTags(tags);
    } catch (error: unknown) {
      if (request === this.requestCount) {
        this.toast.show(error instanceof Error ? error.message : 'Unexpected error');
      }
    } finally {
      this.loadingMore = false;
    }
  }

  private mergeTags(tags: readonly Tag[]): void {
    const next = new Map(this.tagsById());
    for (const tag of tags) next.set(tag.id, tag);
    this.tagsById.set(next);
  }

  private navigate(filter: ContactFilter, sort: ContactSort, page: number): void {
    const queryParams = serializeListParams({
      filter,
      sort: sort.field,
      order: sort.order,
      page,
    });
    void this.router.navigate(['/contacts'], { queryParams });
  }
}

function tagIdsOf(rows: readonly ContactSummary[]): number[] {
  return uniqueIds(rows.flatMap((row) => row.tags));
}

function uniqueIds(ids: readonly (number | null)[]): number[] {
  return [...new Set(ids.filter((id): id is number => id !== null))];
}
