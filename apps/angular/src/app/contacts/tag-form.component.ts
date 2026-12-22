import { Component, computed, input, output, signal } from '@angular/core';

/** Tag colors, in the order of the React palette (tags/colors.ts). The first one is the default. */
export const TAG_COLORS: readonly string[] = [
  '#eddcd2',
  '#fff1e6',
  '#fde2e4',
  '#fad2e1',
  '#c5dedd',
  '#dbe7e4',
  '#f0efeb',
  '#d6e2e9',
  '#bcd4e6',
  '#99c1de',
];

/**
 * Name and color of a new tag, as the React TagForm. Submit is disabled while the trimmed name is
 * empty. Emits the trimmed name and the chosen color.
 */
@Component({
  selector: 'app-tag-form',
  template: `
    <form (submit)="submit($event)">
      <div>
        <label for="tag-name">Tag name</label>
        <input
          id="tag-name"
          placeholder="Enter tag name"
          [value]="name()"
          (input)="onNameInput($event)"
        />
      </div>
      <div>
        <span>Color</span>
        @for (option of colors; track option) {
          <button
            type="button"
            class="round-color"
            [attr.aria-label]="'Color ' + option"
            [attr.aria-pressed]="option === color()"
            [style.background-color]="option"
            (click)="color.set(option)"
          ></button>
        }
      </div>
      <div class="tag-form-actions">
        <button type="button" (click)="cancelled.emit()">{{ cancelLabel() }}</button>
        <button type="submit" [disabled]="!canSave()">Save</button>
      </div>
    </form>
  `,
})
export class TagFormComponent {
  readonly cancelLabel = input.required<string>();
  readonly saved = output<{ name: string; color: string }>();
  readonly cancelled = output<void>();

  protected readonly colors = TAG_COLORS;
  protected readonly name = signal('');
  protected readonly color = signal<string>(TAG_COLORS[0]);
  protected readonly canSave = computed(() => this.name().trim().length > 0);

  protected onNameInput(event: Event): void {
    this.name.set((event.target as HTMLInputElement).value);
  }

  protected submit(event: Event): void {
    event.preventDefault();
    if (!this.canSave()) return;
    this.saved.emit({ name: this.name().trim(), color: this.color() });
  }
}
