import { Component, computed, inject, output, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ToastService } from '../core/toast.service';
import { ContactAvatarComponent } from '../contacts/contact-avatar.component';
import { Contact } from '../contacts/contact.model';
import { ContactsApiService } from '../contacts/contacts-api.service';
import { RecentContactsService } from '../contacts/recent-contacts.service';
import { ModalComponent } from '../shared/modal.component';

const MIN_SEARCH_LENGTH = 2;

/**
 * Header search dialog, partial port of src/components/atomic-crm/search/GlobalSearchButton.tsx.
 * With no text it lists the contacts viewed lately ("Recently viewed"). Search results are not
 * ported yet (the global search function is a pending feature), so 2 or more characters only show
 * "No result found". Choosing a contact opens its page.
 */
@Component({
  selector: 'app-global-search-dialog',
  imports: [ContactAvatarComponent, ModalComponent],
  template: `
    <app-modal labelledBy="global-search-title" (closed)="closed.emit()">
      <span id="global-search-title" class="sr-only">Search</span>
      <input
        type="text"
        class="global-search-input"
        placeholder="Search contacts, companies, deals, tasks and notes..."
        [value]="query()"
        (input)="onInput($event)"
      />

      @if (showRecent()) {
        <p class="global-search-group">Recently viewed</p>
        <div class="global-search-results" role="listbox">
          @for (contact of recentContacts(); track contact.id) {
            <div
              role="option"
              tabindex="0"
              class="global-search-result"
              (click)="open(contact.id)"
              (keydown.enter)="open(contact.id)"
            >
              <app-contact-avatar [contact]="contact" [size]="25" />
              <span>{{ fullName(contact) }}</span>
            </div>
          }
        </div>
      }

      @if (message(); as text) {
        <div class="global-search-message">{{ text }}</div>
      }
    </app-modal>
  `,
  styles: `
    .sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip: rect(0 0 0 0);
      white-space: nowrap;
    }

    .global-search-input {
      width: 100%;
      padding: 0.5rem 0.75rem;
      border: 1px solid #d1d5db;
      border-radius: 0.375rem;
      font-size: 1rem;
    }

    .global-search-group {
      margin: 1rem 0 0.5rem;
      font-size: 0.75rem;
      font-weight: 600;
      color: #6b7280;
    }

    .global-search-results {
      display: flex;
      flex-direction: column;
    }

    .global-search-result {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.5rem;
      border-radius: 0.375rem;
      cursor: pointer;
    }

    .global-search-result:hover,
    .global-search-result:focus {
      background: #f3f4f6;
    }

    .global-search-message {
      margin-top: 1rem;
      color: #6b7280;
      font-size: 0.875rem;
    }
  `,
})
export class GlobalSearchDialogComponent {
  readonly closed = output<void>();

  private readonly api = inject(ContactsApiService);
  private readonly recent = inject(RecentContactsService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);

  protected readonly query = signal('');
  protected readonly recentContacts = signal<Contact[]>([]);
  private readonly trimmed = computed(() => this.query().trim());

  protected readonly showRecent = computed(
    () => this.trimmed() === '' && this.recentContacts().length > 0,
  );

  /** Hint or "no result" line; null while the recent group is the content. */
  protected readonly message = computed<string | null>(() => {
    const length = this.trimmed().length;
    if (length >= MIN_SEARCH_LENGTH) return 'No result found';
    if (length === 0 && this.recentContacts().length > 0) return null;
    return `Type at least ${MIN_SEARCH_LENGTH} characters to search`;
  });

  constructor() {
    void this.loadRecent();
  }

  protected onInput(event: Event): void {
    this.query.set((event.target as HTMLInputElement).value);
  }

  protected fullName(contact: Contact): string {
    return [contact.first_name, contact.last_name].filter(Boolean).join(' ');
  }

  protected open(id: number): void {
    this.closed.emit();
    void this.router.navigate(['/contacts', id, 'show']);
  }

  /** Reads the viewed contacts from the table (as React's getMany) and keeps the recent order. */
  private async loadRecent(): Promise<void> {
    const ids = this.recent.recentIds();
    if (ids.length === 0) return;
    try {
      const rows = await this.api.getManyFromTable(ids);
      const byId = new Map(rows.map((row) => [row.id, row]));
      this.recentContacts.set(
        ids.flatMap((id) => {
          const contact = byId.get(id);
          return contact ? [contact] : [];
        }),
      );
    } catch (error: unknown) {
      this.toast.show(error instanceof Error ? error.message : 'Unexpected error');
    }
  }
}
