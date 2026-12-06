import { Injectable, signal } from '@angular/core';

const DEFAULT_DURATION_MS = 4000;

export interface ToastOptions {
  actionLabel?: string;
  onAction?: () => void;
  onClose?: () => void;
  durationMs?: number;
}

export interface Toast {
  id: number;
  message: string;
  actionLabel: string | null;
  /** Runs the action: cancels the close timer, removes the toast and calls onAction (not onClose). */
  act: () => void;
}

/**
 * Toasts shown by ToastOutletComponent. When the timer fires the toast is removed and
 * onClose runs; clicking the action cancels that and runs onAction instead.
 */
@Injectable({ providedIn: 'root' })
export class ToastService {
  readonly toasts = signal<readonly Toast[]>([]);

  private nextId = 1;

  show(message: string, options: ToastOptions = {}): void {
    const id = this.nextId;
    this.nextId += 1;

    const remove = (): void => {
      this.toasts.update((list) => list.filter((toast) => toast.id !== id));
    };

    const timer = setTimeout(() => {
      remove();
      options.onClose?.();
    }, options.durationMs ?? DEFAULT_DURATION_MS);

    const act = (): void => {
      clearTimeout(timer);
      remove();
      options.onAction?.();
    };

    const toast: Toast = {
      id,
      message,
      actionLabel: options.actionLabel ?? null,
      act,
    };
    this.toasts.update((list) => [...list, toast]);
  }
}
