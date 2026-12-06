import { Injectable, inject, signal } from '@angular/core';
import { ToastService } from '../core/toast.service';
import { TaskRefreshService } from './task-refresh.service';
import { TasksApiService } from './tasks-api.service';
import type { Task } from './task.model';

/**
 * Undoable delete: the task is hidden from every list at once, and the delete request is
 * sent only when the toast closes without Undo.
 */
@Injectable({ providedIn: 'root' })
export class TaskDeleteService {
  private readonly tasksApi = inject(TasksApiService);
  private readonly refresh = inject(TaskRefreshService);
  private readonly toast = inject(ToastService);

  readonly hiddenIds = signal<ReadonlySet<number>>(new Set());

  deleteWithUndo(task: Task): void {
    this.hide(task.id);
    this.toast.show('Task deleted successfully', {
      actionLabel: 'Undo',
      onAction: () => this.unhide(task.id),
      onClose: async () => {
        try {
          await this.tasksApi.remove(task.id);
          this.unhide(task.id);
          this.refresh.bump();
        } finally {
          this.unhide(task.id);
        }
      },
    });
  }

  private hide(id: number): void {
    this.hiddenIds.update((ids) => new Set([...ids, id]));
  }

  private unhide(id: number): void {
    this.hiddenIds.update((ids) => new Set([...ids].filter((hiddenId) => hiddenId !== id)));
  }
}
