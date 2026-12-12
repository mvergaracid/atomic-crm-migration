import { Component, inject } from '@angular/core';
import { ToastService } from './toast.service';

/** Renders the toasts fixed at the top-center, so they never cover the mobile bottom nav. */
@Component({
  selector: 'app-toast-outlet',
  template: `
    <div class="toast-region" role="status" aria-live="polite">
      @for (toast of toastService.toasts(); track toast.id) {
        <div class="toast">
          <span>{{ toast.message }}</span>
          @if (toast.actionLabel) {
            <button type="button" (click)="toast.act()">{{ toast.actionLabel }}</button>
          }
        </div>
      }
    </div>
  `,
  styles: `
    .toast-region {
      position: fixed;
      top: 1rem;
      left: 50%;
      transform: translateX(-50%);
      z-index: 1000;
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      align-items: center;
      pointer-events: none;
    }

    .toast {
      display: flex;
      align-items: center;
      gap: 1rem;
      padding: 0.75rem 1rem;
      border-radius: 0.5rem;
      background: #111827;
      color: #ffffff;
      box-shadow: 0 4px 12px rgb(0 0 0 / 0.2);
    }

    .toast button {
      pointer-events: auto;
      background: none;
      border: none;
      color: inherit;
      font-weight: 600;
      cursor: pointer;
      text-decoration: underline;
    }
  `,
})
export class ToastOutletComponent {
  protected readonly toastService = inject(ToastService);
}
