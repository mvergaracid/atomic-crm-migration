import { Component, inject } from '@angular/core';
import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ToastService } from '../core/toast.service';
import { ViewportService } from '../core/viewport.service';
import { TaskFormComponent, type TaskFormInitial, type TaskFormValues } from './task-form.component';
import { TASK_DIALOG_TITLE_ID } from './task-create-dialog.component';
import { TaskRefreshService } from './task-refresh.service';
import { TasksApiService } from './tasks-api.service';
import type { Task } from './task.model';

/**
 * Edit a task's text, due date and type. Port of TaskEdit.tsx (desktop) and TaskEditSheet.tsx
 * (mobile). Deleting lives in the row menu, not here.
 */
@Component({
  selector: 'app-task-edit-dialog',
  imports: [TaskFormComponent],
  templateUrl: './task-edit-dialog.component.html',
  styleUrl: './task-dialog.css',
})
export class TaskEditDialogComponent {
  protected readonly task = inject<Task>(DIALOG_DATA);
  protected readonly viewport = inject(ViewportService);
  private readonly dialogRef = inject<DialogRef<void>>(DialogRef);
  private readonly tasksApi = inject(TasksApiService);
  private readonly refresh = inject(TaskRefreshService);
  private readonly toast = inject(ToastService);

  protected readonly titleId = TASK_DIALOG_TITLE_ID;

  /** A stored null type stays null (and fails 'Required'); a null due date defaults to now. */
  protected readonly initial: TaskFormInitial = {
    text: this.task.text,
    due_date: this.task.due_date ?? new Date().toISOString(),
    type: this.task.type,
    contact_id: this.task.contact_id,
  };

  protected async onSubmitted(values: TaskFormValues): Promise<void> {
    try {
      await this.tasksApi.update(this.task.id, {
        text: values.text,
        due_date: values.due_date,
        type: values.type,
      });
      this.dialogRef.close();
      this.refresh.bump();
      this.toast.show('Task updated');
    } catch (error: unknown) {
      console.error('Updating task failed', error);
      this.toast.show('Something went wrong');
    }
  }
}
