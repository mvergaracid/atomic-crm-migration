import { Component, ElementRef, computed, inject, input, output, signal } from '@angular/core';

export interface SelectOption {
  value: string;
  label: string;
}

let nextComboboxId = 0;

/**
 * Single-choice listbox behind a combobox button (role=combobox, role=listbox, role=option).
 * Closes on choose, on Escape and on an outside click. Shared by later modules.
 * With `clearable`, a "Clear value" button appears while a value is set.
 */
@Component({
  selector: 'app-select-combobox',
  template: `
    <span [id]="labelId">{{ label() }}</span>
    <button
      type="button"
      class="combobox-button"
      role="combobox"
      [attr.aria-labelledby]="labelId"
      aria-haspopup="listbox"
      [attr.aria-expanded]="open()"
      [attr.aria-controls]="listId"
      (click)="toggle()"
    >{{ selectedLabel() }}</button>
    @if (clearable() && hasValue()) {
      <button
        type="button"
        class="combobox-clear"
        aria-label="Clear value"
        (click)="cleared.emit()"
      >
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" focusable="false">
          <line x1="2" y1="2" x2="10" y2="10" stroke="currentColor" stroke-width="1.5" />
          <line x1="10" y1="2" x2="2" y2="10" stroke="currentColor" stroke-width="1.5" />
        </svg>
      </button>
    }
    @if (open()) {
      <div role="listbox" class="combobox-list" [id]="listId">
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
    .combobox-button {
      display: block;
      width: 100%;
      padding: 0.5rem;
      border: 1px solid #d1d5db;
      border-radius: 0.375rem;
      background: #ffffff;
      text-align: left;
      cursor: pointer;
    }

    .combobox-clear {
      margin-top: 0.25rem;
      border: none;
      background: none;
      cursor: pointer;
      color: #6b7280;
    }

    .combobox-list {
      margin-top: 0.25rem;
      border: 1px solid #d1d5db;
      border-radius: 0.375rem;
      background: #ffffff;
    }

    .combobox-list [role='option'] {
      padding: 0.5rem;
      cursor: pointer;
    }

    .combobox-list [role='option'][aria-selected='true'] {
      font-weight: 600;
    }
  `,
  host: {
    '(document:click)': 'onDocumentClick($event)',
    '(keydown.escape)': 'onEscape($event)',
  },
})
export class SelectComboboxComponent {
  readonly label = input.required<string>();
  readonly options = input<SelectOption[]>([]);
  readonly value = input<string | null>(null);
  readonly clearable = input(false);

  readonly valueChange = output<string>();
  readonly cleared = output<void>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly instanceId = nextComboboxId++;

  protected readonly labelId = `select-combobox-label-${this.instanceId}`;
  protected readonly listId = `select-combobox-list-${this.instanceId}`;
  protected readonly open = signal(false);

  protected readonly selectedLabel = computed(
    () => this.options().find((option) => option.value === this.value())?.label ?? '',
  );

  protected readonly hasValue = computed(() => {
    const current = this.value();
    return current !== null && current !== '';
  });

  protected toggle(): void {
    this.open.update((isOpen) => !isOpen);
  }

  protected close(): void {
    this.open.set(false);
  }

  protected choose(value: string): void {
    this.valueChange.emit(value);
    this.close();
  }

  /** Escape closes the open list and stops the key here, so an enclosing dialog stays open. */
  protected onEscape(event: Event): void {
    if (!this.open()) return;
    event.preventDefault();
    event.stopPropagation();
    this.close();
  }

  protected onDocumentClick(event: Event): void {
    const target = event.target;
    if (target instanceof Node && this.host.nativeElement.contains(target)) return;
    this.close();
  }
}
