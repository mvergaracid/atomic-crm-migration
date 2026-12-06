import { Component, computed, inject, input, output, signal } from '@angular/core';
import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { labelForType, TaskTypesService } from '../core/task-types.service';
import { ViewportService } from '../core/viewport.service';
import { TaskDeleteService } from './task-delete.service';
import { TasksApiService } from './tasks-api.service';
import { TaskRefreshService } from './task-refresh.service';
import type { Task } from './task.model';
import { postponeDueDate } from './task-predicates';

/** One task row: toggle done, postpone, edit, delete. Port of src/components/atomic-crm/tasks/Task.tsx. */
@Component({
  selector: 'app-task-item',
  imports: [CdkMenu, CdkMenuItem, CdkMenuTrigger],
  templateUrl: './task-item.component.html',
  styleUrl: './task-item.component.css',
})
export class TaskItemComponent {
  readonly task = input.required<Task>();
  readonly showContact = input(false);

  readonly updated = output<Task>();
  readonly editRequested = output<Task>();

  protected readonly viewport = inject(ViewportService);
  private readonly tasksApi = inject(TasksApiService);
  private readonly refresh = inject(TaskRefreshService);
  private readonly taskDelete = inject(TaskDeleteService);
  private readonly taskTypes = inject(TaskTypesService);

  protected readonly pending = signal(false);

  protected readonly typeLabel = computed(() =>
    labelForType(this.task().type, this.taskTypes.taskTypes()),
  );

  protected readonly dueText = computed(() => {
    const dueDate = this.task().due_date;
    return dueDate ? new Date(dueDate).toLocaleString() : '';
  });

  /** Marks the task done or pending. Does not bump the refresh: the just-completed task stays visible. */
  protected async toggle(): Promise<void> {
    if (this.pending()) return;
    this.pending.set(true);
    try {
      const doneDate = this.task().done_date ? null : new Date().toISOString();
      const row = await this.tasksApi.update(this.task().id, { done_date: doneDate });
      this.updated.emit(row);
    } finally {
      this.pending.set(false);
    }
  }

  protected async postpone(days: 1 | 7): Promise<void> {
    await this.tasksApi.update(this.task().id, { due_date: postponeDueDate(days) });
    this.refresh.bump();
  }

  protected edit(): void {
    this.editRequested.emit(this.task());
  }

  protected deleteTask(): void {
    this.taskDelete.deleteWithUndo(this.task());
  }
}
