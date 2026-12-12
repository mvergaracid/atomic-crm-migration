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

export interface MultiSelectOption {
  value: string | number;
  label: string;
  detail?: string;
}

let nextMultiSelectId = 0;

/**
 * Multiple-choice combobox with removable chips. The text input opens the listbox on click
 * and on focus; choosing an option toggles it and keeps the list open. Static options are
 * filtered locally by the typed text; with `remote` the parent filters them through the
 * `search` output (debounced) and the options it passes back are shown as they are.
 */
@Component({
  selector: 'app-multi-select-combobox',
  template: `
    @if (label()) {
      <span [id]="labelId">{{ label() }}</span>
    }
    <div class="multi-select-field">
      @for (chip of chips(); track chip.value) {
        <span class="multi-select-chip">
          {{ chip.label }}
          <button
            type="button"
            class="multi-select-remove"
            [attr.aria-label]="'Remove ' + chip.label"
            (click)="remove(chip.value)"
          >
            <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" focusable="false">
              <line x1="1" y1="1" x2="9" y2="9" stroke="currentColor" stroke-width="1.5" />
              <line x1="9" y1="1" x2="1" y2="9" stroke="currentColor" stroke-width="1.5" />
            </svg>
          </button>
        </span>
      }
      <input
        type="text"
        role="combobox"
        autocomplete="off"
        [attr.aria-labelledby]="label() ? labelId : null"
        [attr.aria-label]="label() ? null : ariaLabel() ?? null"
        aria-autocomplete="list"
        [attr.aria-expanded]="open()"
        [attr.aria-controls]="listId"
        [value]="queryText()"
        (click)="openList()"
        (focus)="openList()"
        (input)="onInput($event)"
      />
    </div>
    @if (open()) {
      <div role="listbox" class="multi-select-list" [id]="listId" aria-multiselectable="true">
        @for (option of visibleOptions(); track option.value) {
          <div
            role="option"
            tabindex="-1"
            [attr.aria-selected]="isSelected(option.value)"
            (click)="toggle(option.value)"
          >
            {{ option.label }}
            @if (option.detail) {
              <span class="multi-select-detail">{{ option.detail }}</span>
            }
          </div>
        }
      </div>
    }
  `,
  styles: `
    .multi-select-field {
      display: flex;
      flex-wrap: wrap;
      gap: 0.25rem;
      align-items: center;
      padding: 0.25rem 0.5rem;
      border: 1px solid #d1d5db;
      border-radius: 0.375rem;
      background: #ffffff;
    }

    .multi-select-field input {
      flex: 1;
      min-width: 8rem;
      border: none;
      outline: none;
    }

    .multi-select-chip {
      display: inline-flex;
      align-items: center;
      gap: 0.25rem;
      padding: 0.125rem 0.375rem;
      border-radius: 0.25rem;
      background: #f3f4f6;
    }

    .multi-select-remove {
      border: none;
      background: none;
      cursor: pointer;
      color: #6b7280;
      padding: 0;
    }

    .multi-select-list {
      margin-top: 0.25rem;
      border: 1px solid #d1d5db;
      border-radius: 0.375rem;
      background: #ffffff;
    }

    .multi-select-list [role='option'] {
      padding: 0.5rem;
      cursor: pointer;
    }

    .multi-select-list [role='option'][aria-selected='true'] {
      font-weight: 600;
    }

    .multi-select-detail {
      display: block;
      font-size: 0.75rem;
      color: #6b7280;
    }
  `,
  host: {
    '(document:click)': 'onDocumentClick($event)',
    '(keydown.escape)': 'onEscape($event)',
  },
})
export class MultiSelectComboboxComponent {
  readonly label = input<string | undefined>(undefined);
  readonly ariaLabel = input<string | undefined>(undefined);
  readonly options = input<MultiSelectOption[]>([]);
  readonly value = input<(string | number)[]>([]);
  readonly selectedLabels = input<Map<string | number, string> | undefined>(undefined);
  readonly remote = input(false);

  readonly valueChange = output<(string | number)[]>();
  readonly search = output<string>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly instanceId = nextMultiSelectId++;
  private readonly searchDebounce = createDebounced((text: string) => this.search.emit(text));

  protected readonly labelId = `multi-select-label-${this.instanceId}`;
  protected readonly listId = `multi-select-list-${this.instanceId}`;
  protected readonly open = signal(false);
  protected readonly queryText = signal('');

  protected readonly chips = computed(() =>
    this.value().map((value) => ({
      value,
      label:
        this.options().find((option) => option.value === value)?.label ??
        this.selectedLabels()?.get(value) ??
        String(value),
    })),
  );

  protected readonly visibleOptions = computed(() => {
    const all = this.options();
    if (this.remote()) return all;
    const needle = this.queryText().trim().toLowerCase();
    if (needle === '') return all;
    return all.filter((option) => option.label.toLowerCase().includes(needle));
  });

  protected isSelected(value: string | number): boolean {
    return this.value().includes(value);
  }

  protected openList(): void {
    this.open.set(true);
    this.search.emit(this.queryText());
  }

  protected onInput(event: Event): void {
    const text = (event.target as HTMLInputElement).value;
    this.queryText.set(text);
    this.open.set(true);
    this.searchDebounce.call(text);
  }

  protected toggle(value: string | number): void {
    const current = this.value();
    const next = current.includes(value)
      ? current.filter((item) => item !== value)
      : [...current, value];
    this.valueChange.emit(next);
    this.queryText.set('');
    this.searchDebounce.call('');
  }

  protected remove(value: string | number): void {
    this.valueChange.emit(this.value().filter((item) => item !== value));
  }

  protected onEscape(event: Event): void {
    if (!this.open()) return;
    event.preventDefault();
    event.stopPropagation();
    this.open.set(false);
  }

  protected onDocumentClick(event: Event): void {
    const target = event.target;
    if (target instanceof Node && this.host.nativeElement.contains(target)) return;
    this.open.set(false);
  }
}
