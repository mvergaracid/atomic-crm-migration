import { Component, OnInit, inject, input, signal } from '@angular/core';
import { AuthService } from '../core/auth.service';
import { ConfigurationService } from '../core/configuration.service';
import { ToastService } from '../core/toast.service';
import { createDebounced } from '../shared/debounce';
import { StatusDotComponent } from '../shared/status-dot.component';
import { ContactsApiService } from './contacts-api.service';
import { ContactListStore } from './contact-list.store';
import {
  PENDING_TASKS_FILTER_VALUE,
  dropSearch,
  LastActivityRange,
  isFilterActive,
  lastActivityRanges,
  salesFilterValue,
  statusFilterValue,
  tagFilterValue,
  toggleFilter,
} from './contact-list-filters';
import { ContactFilter, SalesPerson, Tag } from './contact.model';
import { TagsApiService } from './tags-api.service';

const SEARCH_DEBOUNCE_MS = 500;
const FILTER_TAGS_LIMIT = 10;

/**
 * Filter categories of the list: name search (desktop only), last activity, status, tags,
 * pending tasks and account manager. Every button is a toggle that writes the URL.
 */
@Component({
  selector: 'app-contact-list-filter',
  imports: [StatusDotComponent],
  template: `
    <aside class="contact-filters">
      @if (withSearch()) {
        <div class="search-row">
          <input
            type="text"
            placeholder="Search name, company..."
            aria-label="Search name, company..."
            [value]="searchText()"
            (input)="onSearchInput($event)"
          />
          @if (searchText()) {
            <button type="button" aria-label="Clear search" (click)="clearSearch()">&times;</button>
          }
        </div>
      }

      <h3>Last seen</h3>
      @for (range of ranges(); track range.label) {
        <button
          type="button"
          [attr.aria-pressed]="isActive(range.value)"
          (click)="toggle(range.value)"
        >{{ range.label }}</button>
      }

      <h3>Status</h3>
      @for (status of statuses(); track status.value) {
        <button
          type="button"
          [attr.aria-pressed]="isActive(statusValue(status.value))"
          (click)="toggle(statusValue(status.value))"
        >{{ status.label }} <app-status-dot [status]="status.value" /></button>
      }

      <h3>Tags</h3>
      @for (tag of tags(); track tag.id) {
        <button
          type="button"
          class="tag-badge"
          [style.background-color]="tag.color"
          [attr.aria-pressed]="isActive(tagValue(tag.id))"
          (click)="toggle(tagValue(tag.id))"
        >{{ tag.name }}</button>
      }

      <h3>Tasks</h3>
      <button
        type="button"
        [attr.aria-pressed]="isActive(pendingValue)"
        (click)="toggle(pendingValue)"
      >With pending tasks</button>

      <h3>Account manager</h3>
      <button
        type="button"
        [attr.aria-pressed]="isActive(meValue())"
        (click)="toggle(meValue())"
      >Me</button>
      @if (auth.identity()?.administrator) {
        @for (sale of otherSales(); track sale.id) {
          <button
            type="button"
            [attr.aria-pressed]="isActive(salesValue(sale.id))"
            (click)="toggle(salesValue(sale.id))"
          >{{ sale.first_name }} {{ sale.last_name }}</button>
        }
      }
    </aside>
  `,
  styleUrl: './contacts.css',
})
export class ContactListFilterComponent implements OnInit {
  /** False in the mobile "Add filter" panel, which has no search box. */
  readonly withSearch = input(true);

  protected readonly auth = inject(AuthService);
  protected readonly store = inject(ContactListStore);
  private readonly configuration = inject(ConfigurationService);
  private readonly tagsApi = inject(TagsApiService);
  private readonly api = inject(ContactsApiService);
  private readonly toast = inject(ToastService);

  protected readonly searchText = signal('');
  protected readonly tags = signal<Tag[]>([]);
  protected readonly otherSales = signal<SalesPerson[]>([]);
  protected readonly statuses = this.configuration.noteStatuses;
  protected readonly pendingValue: ContactFilter = PENDING_TASKS_FILTER_VALUE;

  private readonly searchDebounce = createDebounced(
    (text: string) => this.applySearch(text),
    SEARCH_DEBOUNCE_MS,
  );

  ngOnInit(): void {
    this.searchText.set(String(this.store.filter()['q'] ?? ''));
    void this.loadTags();
    void this.loadOtherSales();
  }

  /** Ranges are computed at paint time, so they use the browser clock when they are shown. */
  protected ranges(): LastActivityRange[] {
    return lastActivityRanges(new Date());
  }

  protected isActive(value: ContactFilter): boolean {
    return isFilterActive(this.store.filter(), value);
  }

  protected toggle(value: ContactFilter): void {
    this.store.setFilter(toggleFilter(this.store.filter(), value));
  }

  protected statusValue(status: string): ContactFilter {
    return statusFilterValue(status);
  }

  protected tagValue(tagId: number): ContactFilter {
    return tagFilterValue(tagId);
  }

  protected salesValue(salesId: number): ContactFilter {
    return salesFilterValue(salesId);
  }

  protected meValue(): ContactFilter {
    return salesFilterValue(this.auth.identity()?.id ?? -1);
  }

  protected onSearchInput(event: Event): void {
    const text = (event.target as HTMLInputElement).value;
    this.searchText.set(text);
    this.searchDebounce.call(text);
  }

  protected clearSearch(): void {
    this.searchText.set('');
    this.store.setFilter(dropSearch(this.store.filter()));
  }

  private applySearch(text: string): void {
    const trimmed = text.trim();
    const base = dropSearch(this.store.filter());
    this.store.setFilter(trimmed ? { ...base, q: trimmed } : base);
  }

  private async loadTags(): Promise<void> {
    try {
      this.tags.set(await this.tagsApi.firstTags(FILTER_TAGS_LIMIT));
    } catch (error: unknown) {
      this.reportError(error);
    }
  }

  private async loadOtherSales(): Promise<void> {
    const identity = this.auth.identity();
    if (!identity?.administrator) return;
    try {
      this.otherSales.set(await this.api.otherActiveSales(identity.id));
    } catch (error: unknown) {
      this.reportError(error);
    }
  }

  private reportError(error: unknown): void {
    this.toast.show(error instanceof Error ? error.message : 'Unexpected error');
  }
}
