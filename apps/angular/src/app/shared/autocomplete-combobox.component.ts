import {
  Component,
  ElementRef,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { createDebounced } from './debounce';

export interface AutocompleteOption {
  value: number;
  label: string;
}

let nextAutocompleteId = 0;

/**
 * Single-choice combobox with a text input that searches asynchronously. Focus or click opens
 * the list and asks the parent for all options (search('')); typing asks again, debounced.
 * Choosing an option emits its id and closes the list. `clearable` adds a "Clear value" button.
 */
@Component({
  selector: 'app-autocomplete-combobox',
  template: `
    @if (label()) {
      <span [id]="labelId">{{ label() }}</span>
    }
    <div class="autocomplete-field">
      <input
        type="text"
        role="combobox"
        autocomplete="off"
        [attr.aria-labelledby]="label() ? labelId : null"
        [attr.aria-label]="label() ? null : ariaLabel() ?? null"
        [attr.placeholder]="placeholder() ?? null"
        aria-autocomplete="list"
        [attr.aria-expanded]="open()"
        [attr.aria-controls]="listId"
        [value]="displayText()"
        (click)="openList()"
        (focus)="openList()"
        (input)="onInput($event)"
      />
      @if (clearable() && value() !== null) {
        <button type="button" class="autocomplete-clear" aria-label="Clear value" (click)="clear()">
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" focusable="false">
            <line x1="2" y1="2" x2="10" y2="10" stroke="currentColor" stroke-width="1.5" />
            <line x1="10" y1="2" x2="2" y2="10" stroke="currentColor" stroke-width="1.5" />
          </svg>
        </button>
      }
    </div>
    @if (open()) {
      <div role="listbox" class="autocomplete-list" [id]="listId">
        @for (option of options(); track option.value) {
          <div
            role="option"
            tabindex="-1"
            [attr.aria-selected]="option.value === value()"
            (click)="choose(option.value)"
          >{{ option.label }}</div>
        }
      </div>
    }
  `,
  styles: `
    .autocomplete-field {
      display: flex;
      align-items: center;
      gap: 0.25rem;
      padding: 0.25rem 0.5rem;
      border: 1px solid #d1d5db;
      border-radius: 0.375rem;
      background: #ffffff;
    }

    .autocomplete-field input {
      flex: 1;
      min-width: 0;
      border: none;
      outline: none;
    }

    .autocomplete-clear {
      border: none;
      background: none;
      cursor: pointer;
      color: #6b7280;
    }

    .autocomplete-list {
      margin-top: 0.25rem;
      border: 1px solid #d1d5db;
      border-radius: 0.375rem;
      background: #ffffff;
    }

    .autocomplete-list [role='option'] {
      padding: 0.5rem;
      cursor: pointer;
    }

    .autocomplete-list [role='option'][aria-selected='true'] {
      font-weight: 600;
    }
  `,
  host: {
    '(document:click)': 'onDocumentClick($event)',
    '(keydown.escape)': 'onEscape($event)',
  },
})
export class AutocompleteComboboxComponent {
  readonly label = input<string | undefined>(undefined);
  readonly ariaLabel = input<string | undefined>(undefined);
  readonly placeholder = input<string | undefined>(undefined);
  readonly options = input<AutocompleteOption[]>([]);
  readonly value = input<number | null>(null);
  readonly selectedLabel = input<string | null>(null);
  readonly clearable = input(false);

  readonly valueChange = output<number | null>();
  readonly search = output<string>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly instanceId = nextAutocompleteId++;
  private readonly searchDebounce = createDebounced((text: string) => this.search.emit(text));

  protected readonly labelId = `autocomplete-label-${this.instanceId}`;
  protected readonly listId = `autocomplete-list-${this.instanceId}`;
  protected readonly open = signal(false);
  /** null while not typing: the input then shows the selected label. */
  protected readonly typedText = signal<string | null>(null);

  protected readonly displayText = computed(() => this.typedText() ?? this.selectedLabel() ?? '');

  protected openList(): void {
    this.open.set(true);
    this.typedText.set('');
    this.search.emit('');
  }

  protected onInput(event: Event): void {
    const text = (event.target as HTMLInputElement).value;
    this.typedText.set(text);
    this.open.set(true);
    this.searchDebounce.call(text);
  }

  protected choose(value: number): void {
    this.valueChange.emit(value);
    this.close();
  }

  protected clear(): void {
    this.valueChange.emit(null);
  }

  protected onEscape(event: Event): void {
    if (!this.open()) return;
    event.preventDefault();
    event.stopPropagation();
    this.close();
  }

  protected onDocumentClick(event: Event): void {
    const target = event.target;
    if (target instanceof Node && this.host.nativeElement.contains(target)) return;
    if (this.open()) this.close();
  }

  private close(): void {
    this.open.set(false);
    this.typedText.set(null);
  }
}
