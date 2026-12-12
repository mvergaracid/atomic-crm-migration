import { Component, input, output } from '@angular/core';
import { LabeledValue } from '../core/default-configuration';

export interface SettingsLabelChange {
  index: number;
  label: string;
}

export interface SettingsMove {
  index: number;
  delta: -1 | 1;
}

/** Editable list of { value, label } items (stages or categories) of the Deals settings card. */
@Component({
  selector: 'app-settings-items-list',
  template: `
    <ul class="settings-items">
      @for (item of items(); track $index; let i = $index) {
        <li class="settings-item">
          <input
            type="text"
            [attr.name]="source() + '.' + i + '.label'"
            [attr.aria-label]="itemLabel() + ' ' + (i + 1)"
            [value]="item.label"
            (input)="onLabelInput(i, $event)"
          />
          @if (sortable()) {
            <button type="button" aria-label="Move up" [disabled]="i === 0" (click)="move.emit({ index: i, delta: -1 })">
              <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                <path d="M12 19V5" /><path d="M6 11l6-6 6 6" />
              </svg>
            </button>
            <button
              type="button"
              aria-label="Move down"
              [disabled]="i === items().length - 1"
              (click)="move.emit({ index: i, delta: 1 })"
            >
              <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                <path d="M12 5v14" /><path d="M6 13l6 6 6-6" />
              </svg>
            </button>
          }
          <button type="button" class="button-remove-{{ source() }}-{{ i }}" aria-label="Remove" (click)="remove.emit(i)">
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
              <path d="M6 6l12 12" /><path d="M18 6L6 18" />
            </svg>
          </button>
        </li>
      }
    </ul>
    <button type="button" class="button-add-{{ source() }}" aria-label="Add" (click)="add.emit()">
      <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
        <path d="M12 5v14" /><path d="M5 12h14" />
      </svg>
    </button>
    @if (error(); as message) {
      <p class="settings-error" role="alert">{{ message }}</p>
    }
  `,
})
export class SettingsItemsListComponent {
  readonly source = input.required<'dealStages' | 'dealCategories'>();
  readonly itemLabel = input.required<string>();
  readonly items = input.required<LabeledValue[]>();
  readonly error = input<string | null>(null);
  readonly sortable = input(false);

  readonly labelChange = output<SettingsLabelChange>();
  readonly add = output<void>();
  readonly remove = output<number>();
  readonly move = output<SettingsMove>();

  protected onLabelInput(index: number, event: Event): void {
    this.labelChange.emit({ index, label: (event.target as HTMLInputElement).value });
  }
}
