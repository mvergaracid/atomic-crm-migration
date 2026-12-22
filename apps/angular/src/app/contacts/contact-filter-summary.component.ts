import { Component, effect, inject, signal } from '@angular/core';
import { AuthService } from '../core/auth.service';
import { ConfigurationService } from '../core/configuration.service';
import { ToastService } from '../core/toast.service';
import { ContactsApiService } from './contacts-api.service';
import { ContactListStore } from './contact-list.store';
import {
  PENDING_TASKS_FILTER_VALUE,
  dropSearch,
  isFilterActive,
  lastActivityRanges,
  salesFilterValue,
  statusFilterValue,
  tagFilterValue,
  toggleFilter,
} from './contact-list-filters';
import { ContactFilter } from './contact.model';
import { TagsApiService } from './tags-api.service';

interface FilterChip {
  key: string;
  label: string;
  value: ContactFilter;
}

/**
 * Mobile summary of the active filters (every filter except the name search): one button per
 * filter that removes it. Tag and salesperson names are read from the database.
 */
@Component({
  selector: 'app-contact-filter-summary',
  template: `
    <div class="filter-summary">
      @for (chip of chips(); track chip.key) {
        <button type="button" (click)="remove(chip.value)">{{ chip.label }} &times;</button>
      }
    </div>
  `,
  styleUrl: './contacts.css',
})
export class ContactFilterSummaryComponent {
  protected readonly store = inject(ContactListStore);
  private readonly auth = inject(AuthService);
  private readonly configuration = inject(ConfigurationService);
  private readonly tagsApi = inject(TagsApiService);
  private readonly api = inject(ContactsApiService);
  private readonly toast = inject(ToastService);

  private readonly tagNames = signal(new Map<number, string>());
  private readonly salesNames = signal(new Map<number, string>());

  protected readonly chips = (): FilterChip[] => this.buildChips();

  constructor() {
    effect(() => {
      const filter = this.store.filter();
      void this.resolveNames(filter);
    });
  }

  protected remove(value: ContactFilter): void {
    this.store.setFilter(toggleFilter(this.store.filter(), value));
  }

  private buildChips(): FilterChip[] {
    const filter = dropSearch(this.store.filter());
    const chips: FilterChip[] = [];
    for (const status of this.configuration.noteStatuses()) {
      const value = statusFilterValue(status.value);
      if (isFilterActive(filter, value)) chips.push({ key: `status:${status.value}`, label: status.label, value });
    }
    for (const range of lastActivityRanges(new Date())) {
      if (isFilterActive(filter, range.value)) chips.push({ key: `range:${range.label}`, label: range.label, value: range.value });
    }
    if (isFilterActive(filter, PENDING_TASKS_FILTER_VALUE)) {
      chips.push({ key: 'pending', label: 'With pending tasks', value: PENDING_TASKS_FILTER_VALUE });
    }
    for (const [key, raw] of Object.entries(filter)) {
      const chip = this.tagOrSalesChip(key, raw);
      if (chip) chips.push(chip);
    }
    return chips;
  }

  private tagOrSalesChip(key: string, raw: unknown): FilterChip | null {
    if (key === 'tags@cs') {
      const tagId = Number(String(raw).replace(/[{}]/g, ''));
      const label = this.tagNames().get(tagId) ?? String(tagId);
      return { key, label, value: tagFilterValue(tagId) };
    }
    if (key === 'sales_id') {
      const salesId = Number(raw);
      const identity = this.auth.identity();
      const label =
        identity?.id === salesId ? 'Managed by me' : (this.salesNames().get(salesId) ?? String(salesId));
      return { key, label, value: salesFilterValue(salesId) };
    }
    return null;
  }

  private async resolveNames(filter: ContactFilter): Promise<void> {
    const tagIds = tagIdsIn(filter);
    const salesId = filter['sales_id'];
    try {
      if (tagIds.length > 0) {
        const tags = await this.tagsApi.byIds(tagIds);
        this.tagNames.set(new Map(tags.map((tag) => [tag.id, tag.name])));
      }
      if (typeof salesId === 'number' && salesId !== this.auth.identity()?.id) {
        const name = await this.api.salesName(salesId);
        if (name) this.salesNames.set(new Map([[salesId, name]]));
      }
    } catch (error: unknown) {
      this.toast.show(error instanceof Error ? error.message : 'Unexpected error');
    }
  }
}

function tagIdsIn(filter: ContactFilter): number[] {
  const raw = filter['tags@cs'];
  if (typeof raw !== 'string') return [];
  const id = Number(raw.replace(/[{}]/g, ''));
  return Number.isInteger(id) ? [id] : [];
}
