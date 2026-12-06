import { Component, ElementRef, computed, inject, input, output, signal } from '@angular/core';

export interface SelectOption {
  value: string;
  label: string;
}

let nextComboboxId = 0;

/**
 * Single-choice listbox behind a combobox button (role=combobox, role=listbox, role=option).
 * Closes on choose, on Escape and on an outside click. Shared by later modules.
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
    '(document:keydown.escape)': 'close()',
  },
})
export class SelectComboboxComponent {
  readonly label = input.required<string>();
  readonly options = input<SelectOption[]>([]);
  readonly value = input<string | null>(null);

  readonly valueChange = output<string>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly instanceId = nextComboboxId++;

  protected readonly labelId = `select-combobox-label-${this.instanceId}`;
  protected readonly listId = `select-combobox-list-${this.instanceId}`;
  protected readonly open = signal(false);

  protected readonly selectedLabel = computed(
    () => this.options().find((option) => option.value === this.value())?.label ?? '',
  );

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

  protected onDocumentClick(event: Event): void {
    const target = event.target;
    if (target instanceof Node && this.host.nativeElement.contains(target)) return;
    this.close();
  }
}
