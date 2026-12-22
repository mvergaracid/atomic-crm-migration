import { Component, computed, inject } from '@angular/core';
import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { RouterLink } from '@angular/router';
import { ContactListStore } from './contact-list.store';
import { ContactSort } from './contact.model';

interface SortOption {
  field: string;
  label: string;
}

const SORT_OPTIONS: readonly SortOption[] = [
  { field: 'first_name', label: 'First name' },
  { field: 'last_name', label: 'Last name' },
  { field: 'last_seen', label: 'Last seen' },
];

/** The order a sort option takes when chosen: the opposite of the current one, or ascending for a new field. */
function nextOrder(current: ContactSort, field: string): ContactSort['order'] {
  if (field !== current.field) return 'ASC';
  return current.order === 'ASC' ? 'DESC' : 'ASC';
}

function orderWord(order: ContactSort['order']): string {
  return order === 'ASC' ? 'ascending' : 'descending';
}

/** Toolbar above the desktop list: the sort menu, the import button and the "Create contact" link. */
@Component({
  selector: 'app-contact-list-toolbar',
  imports: [CdkMenu, CdkMenuItem, CdkMenuTrigger, RouterLink],
  template: `
    <div class="list-toolbar">
      <button type="button" [cdkMenuTriggerFor]="sortMenu">{{ sortLabel() }}</button>
      <ng-template #sortMenu>
        <div class="sort-menu" cdkMenu>
          @for (option of sortOptions; track option.field) {
            <button
              type="button"
              cdkMenuItem
              (cdkMenuItemTriggered)="sortBy(option.field)"
            >{{ option.label }} {{ optionOrderWord(option.field) }}</button>
          }
        </div>
      </ng-template>
      <button type="button" (click)="store.importDialogOpen.set(true)">Import CSV</button>
      <button type="button" (click)="store.exportList()">Export</button>
      <a routerLink="/contacts/create" aria-label="Create contact">Create contact</a>
    </div>
  `,
  styleUrl: './contacts.css',
})
export class ContactListToolbarComponent {
  protected readonly store = inject(ContactListStore);
  protected readonly sortOptions = SORT_OPTIONS;

  protected readonly sortLabel = computed(() => {
    const sort = this.store.sort();
    const option = SORT_OPTIONS.find((item) => item.field === sort.field);
    const field = option ? lowerFirst(option.label) : sort.field;
    return `Sort by ${field} ${orderWord(sort.order)}`;
  });

  protected optionOrderWord(field: string): string {
    return orderWord(nextOrder(this.store.sort(), field));
  }

  protected sortBy(field: string): void {
    this.store.setSort({ field, order: nextOrder(this.store.sort(), field) });
  }
}

function lowerFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}
