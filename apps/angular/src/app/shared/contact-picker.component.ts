import { Component, ElementRef, OnDestroy, inject, output, signal } from '@angular/core';
import { SupabaseService } from '../core/supabase.service';

export interface ContactOption {
  id: number;
  first_name: string | null;
  last_name: string | null;
}

const SEARCH_DEBOUNCE_MS = 300;
const RESULT_LIMIT = 25;

let nextPickerId = 0;

/**
 * Contact search over contacts_summary. Typing (debounced) narrows the list; choosing an
 * option emits its id. Typing again clears the choice until a new option is picked.
 */
@Component({
  selector: 'app-contact-picker',
  template: `
    <span [id]="labelId">Contact</span>
    <input
      type="text"
      role="combobox"
      autocomplete="off"
      [attr.aria-labelledby]="labelId"
      aria-autocomplete="list"
      [attr.aria-expanded]="open()"
      [attr.aria-controls]="listId"
      [value]="queryText()"
      (focus)="openAndSearch('')"
      (input)="onInput($event)"
    />
    @if (open()) {
      <div role="listbox" class="picker-list" [id]="listId">
        @for (contact of contacts(); track contact.id) {
          <div
            role="option"
            tabindex="-1"
            [attr.aria-selected]="contact.id === selectedId()"
            (click)="choose(contact)"
          >{{ contact.first_name }} {{ contact.last_name }}</div>
        }
      </div>
    }
  `,
  styles: `
    .picker-list {
      margin-top: 0.25rem;
      border: 1px solid #d1d5db;
      border-radius: 0.375rem;
      background: #ffffff;
    }

    .picker-list [role='option'] {
      padding: 0.5rem;
      cursor: pointer;
    }
  `,
  host: {
    '(document:click)': 'onDocumentClick($event)',
    '(document:keydown.escape)': 'open.set(false)',
  },
})
export class ContactPickerComponent implements OnDestroy {
  readonly valueChange = output<number | null>();

  private readonly supabase = inject(SupabaseService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly instanceId = nextPickerId++;
  private debounceTimer: ReturnType<typeof setTimeout> | undefined;

  protected readonly labelId = `contact-picker-label-${this.instanceId}`;
  protected readonly listId = `contact-picker-list-${this.instanceId}`;
  protected readonly open = signal(false);
  protected readonly queryText = signal('');
  protected readonly contacts = signal<ContactOption[]>([]);
  protected readonly selectedId = signal<number | null>(null);

  ngOnDestroy(): void {
    clearTimeout(this.debounceTimer);
  }

  protected openAndSearch(query: string): void {
    this.open.set(true);
    void this.search(query);
  }

  protected onInput(event: Event): void {
    const query = (event.target as HTMLInputElement).value;
    this.queryText.set(query);
    this.selectedId.set(null);
    this.valueChange.emit(null);
    this.open.set(true);
    clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(() => void this.search(query), SEARCH_DEBOUNCE_MS);
  }

  protected choose(contact: ContactOption): void {
    this.selectedId.set(contact.id);
    this.queryText.set(`${contact.first_name ?? ''} ${contact.last_name ?? ''}`.trim());
    this.open.set(false);
    this.valueChange.emit(contact.id);
  }

  protected onDocumentClick(event: Event): void {
    const target = event.target;
    if (target instanceof Node && this.host.nativeElement.contains(target)) return;
    this.open.set(false);
  }

  private async search(query: string): Promise<void> {
    const base = this.supabase.client
      .from('contacts_summary')
      .select('id, first_name, last_name')
      .order('last_name')
      .limit(RESULT_LIMIT);
    const request =
      query === '' ? base : base.or(`first_name.ilike.*${query}*,last_name.ilike.*${query}*`);
    const { data, error } = await request;
    if (error) {
      console.error('Searching contacts failed', error);
      return;
    }
    this.contacts.set(data ?? []);
  }
}
