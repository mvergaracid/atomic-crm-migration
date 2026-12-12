import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CdkMenu, CdkMenuItemCheckbox, CdkMenuTrigger } from '@angular/cdk/menu';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../core/auth.service';
import { ConfigurationService } from '../core/configuration.service';
import { ToastService } from '../core/toast.service';
import { AutocompleteComboboxComponent, AutocompleteOption } from '../shared/autocomplete-combobox.component';
import { createDebounced } from '../shared/debounce';
import { MultiSelectComboboxComponent, MultiSelectOption } from '../shared/multi-select-combobox.component';
import { DealsApiService } from './deals-api.service';
import { DealsBoardStore } from './deals-board.store';
import { DealListFilters } from './deal.model';
import { downloadCsv, toCsv } from './deals-export';
import { CsvImportRunnerService } from './import/csv-import-runner.service';

/**
 * List toolbar: free-text search, the optional filters added through "Add filter", the
 * account manager picker (administrators) or "Only deals I manage" (everyone else), and the
 * "New Deal" link. Filter changes go through the shared store, which reloads the board.
 */
@Component({
  selector: 'app-deals-toolbar',
  imports: [
    AutocompleteComboboxComponent,
    MultiSelectComboboxComponent,
    CdkMenu,
    CdkMenuItemCheckbox,
    CdkMenuTrigger,
    RouterLink,
  ],
  templateUrl: './deals-toolbar.component.html',
  styleUrl: './deals.css',
})
export class DealsToolbarComponent implements OnInit {
  protected readonly store = inject(DealsBoardStore);
  protected readonly auth = inject(AuthService);
  protected readonly runner = inject(CsvImportRunnerService);
  private readonly router = inject(Router);
  private readonly api = inject(DealsApiService);
  private readonly configuration = inject(ConfigurationService);
  private readonly toast = inject(ToastService);

  protected readonly isAdmin = computed(() => this.auth.identity()?.administrator === true);
  protected readonly categoryOptions = computed<MultiSelectOption[]>(() =>
    this.configuration.dealCategories().map((category) => ({
      value: category.value,
      label: category.label,
    })),
  );

  protected readonly searchText = signal(this.store.filters().q ?? '');
  protected readonly companyShown = signal(this.store.filters().company_id !== undefined);
  protected readonly categoriesShown = signal((this.store.filters().categories ?? []).length > 0);

  protected readonly companyOptions = signal<AutocompleteOption[]>([]);
  protected readonly companyLabel = signal<string | null>(null);
  protected readonly salesOptions = signal<AutocompleteOption[]>([]);
  protected readonly salesLabel = signal<string | null>(null);

  private readonly searchDebounce = createDebounced(
    (text: string) => this.applyFilters({ ...this.store.filters(), q: text }),
    500,
  );

  ngOnInit(): void {
    const filters = this.store.filters();
    if (filters.company_id !== undefined) {
      void this.loadCompanyLabel(filters.company_id);
    }
    if (filters.sales_id !== undefined && this.isAdmin()) {
      void this.loadSalesLabel(filters.sales_id);
    }
  }

  protected onSearchInput(event: Event): void {
    const text = (event.target as HTMLInputElement).value;
    this.searchText.set(text);
    this.searchDebounce.call(text);
  }

  protected toggleCompanyFilter(): void {
    if (this.companyShown()) {
      this.companyShown.set(false);
      this.companyLabel.set(null);
      this.applyFilters(withoutKey(this.store.filters(), 'company_id'));
      return;
    }
    this.companyShown.set(true);
  }

  protected toggleCategoriesFilter(): void {
    if (this.categoriesShown()) {
      this.categoriesShown.set(false);
      this.applyFilters(withoutKey(this.store.filters(), 'categories'));
      return;
    }
    this.categoriesShown.set(true);
  }

  protected async onCompanySearch(text: string): Promise<void> {
    try {
      const rows = await this.api.searchCompanies(text);
      this.companyOptions.set(rows.map((row) => ({ value: row.id, label: row.name })));
    } catch (error: unknown) {
      this.reportError(error);
    }
  }

  protected onCompanyChange(companyId: number | null): void {
    const filters = this.store.filters();
    if (companyId === null) {
      this.companyLabel.set(null);
      this.applyFilters(withoutKey(filters, 'company_id'));
      return;
    }
    const option = this.companyOptions().find((item) => item.value === companyId);
    this.companyLabel.set(option?.label ?? null);
    this.applyFilters({ ...filters, company_id: companyId });
  }

  protected onCategoriesChange(values: (string | number)[]): void {
    this.applyFilters({ ...this.store.filters(), categories: values.map(String) });
  }

  protected async onSalesSearch(text: string): Promise<void> {
    try {
      const rows = await this.api.searchSales(text);
      this.salesOptions.set(
        rows.map((row) => ({ value: row.id, label: `${row.first_name} ${row.last_name}` })),
      );
    } catch (error: unknown) {
      this.reportError(error);
    }
  }

  protected onSalesChange(salesId: number | null): void {
    const filters = this.store.filters();
    if (salesId === null) {
      this.salesLabel.set(null);
      this.applyFilters(withoutKey(filters, 'sales_id'));
      return;
    }
    const option = this.salesOptions().find((item) => item.value === salesId);
    this.salesLabel.set(option?.label ?? null);
    this.applyFilters({ ...filters, sales_id: salesId });
  }

  protected toggleOnlyMine(): void {
    if (this.store.filters().sales_id !== undefined) {
      this.applyFilters(withoutKey(this.store.filters(), 'sales_id'));
      return;
    }
    const identityId = this.auth.identity()?.id;
    if (identityId === undefined) return;
    this.applyFilters({ ...this.store.filters(), sales_id: identityId });
  }

  protected openImport(): void {
    void this.router.navigate(['/deals', 'import']);
  }

  /** Downloads the deals of the current list (same filters as the board) as deals.csv. */
  protected async exportDeals(): Promise<void> {
    try {
      downloadCsv(toCsv(await this.store.exportRows()), 'deals');
    } catch (error: unknown) {
      this.reportError(error);
    }
  }

  private applyFilters(filters: DealListFilters): void {
    this.store.setFilters(filters).catch((error: unknown) => this.reportError(error));
  }

  private async loadCompanyLabel(companyId: number): Promise<void> {
    try {
      const names = await this.api.companyNames([companyId]);
      this.companyLabel.set(names.get(companyId) ?? null);
    } catch (error: unknown) {
      this.reportError(error);
    }
  }

  private async loadSalesLabel(salesId: number): Promise<void> {
    try {
      const rows = await this.api.salesByIds([salesId]);
      const row = rows.find((item) => item.id === salesId);
      this.salesLabel.set(row ? `${row.first_name} ${row.last_name}` : null);
    } catch (error: unknown) {
      this.reportError(error);
    }
  }

  private reportError(error: unknown): void {
    this.toast.show(error instanceof Error ? error.message : 'Unexpected error');
  }
}

function withoutKey(filters: DealListFilters, key: keyof DealListFilters): DealListFilters {
  const next: DealListFilters = { ...filters };
  delete next[key];
  return next;
}
