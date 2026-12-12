import { Component, input, output } from '@angular/core';
import { CdkTrapFocus } from '@angular/cdk/a11y';

/**
 * Dialog panel over a backdrop. The backdrop is a sibling of the panel, so a click inside
 * the panel never closes the dialog. Escape closes the dialog unless a child already
 * handled the key (for example an open listbox calls preventDefault).
 */
@Component({
  selector: 'app-modal',
  imports: [CdkTrapFocus],
  template: `
    <div class="modal-backdrop" (click)="closed.emit()"></div>
    <div
      class="modal-panel"
      role="dialog"
      aria-modal="true"
      [attr.aria-labelledby]="labelledBy()"
      cdkTrapFocus
      [cdkTrapFocusAutoCapture]="true"
      (keydown.escape)="onEscape($event)"
    >
      <ng-content />
    </div>
  `,
  styles: `
    .modal-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(0, 0, 0, 0.4);
      z-index: 900;
    }

    .modal-panel {
      position: fixed;
      top: 5vh;
      left: 50%;
      transform: translateX(-50%);
      width: min(56rem, 100% - 2rem);
      max-height: 90vh;
      overflow: auto;
      padding: 1.5rem;
      border-radius: 0.5rem;
      background: #ffffff;
      z-index: 900;
    }
  `,
})
export class ModalComponent {
  readonly labelledBy = input.required<string>();
  readonly closed = output<void>();

  protected onEscape(event: Event): void {
    if (event.defaultPrevented) return;
    this.closed.emit();
  }
}
