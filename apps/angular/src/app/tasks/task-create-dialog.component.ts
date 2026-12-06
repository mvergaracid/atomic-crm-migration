import { Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { AuthService } from '../core/auth.service';
import { ToastService } from '../core/toast.service';
import { ViewportService } from '../core/viewport.service';
import { TaskFormComponent, type TaskFormInitial, type TaskFormValues } from './task-form.component';
import { TaskRefreshService } from './task-refresh.service';
import { TasksApiService } from './tasks-api.service';

export interface CreateTaskDialogData {
  contactId: number | null;
  contactName: string | null;
}

export const TASK_DIALOG_TITLE_ID = 'task-dialog-title';

/**
 * Create a task. Port of AddTask.tsx (desktop) and TaskCreateSheet.tsx (mobile).
 * The due date defaults to the moment the dialog opens (R-TASKS-02).
 */
@Component({
  selector: 'app-task-create-dialog',
  imports: [TaskFormComponent],
  templateUrl: './task-create-dialog.component.html',
  styleUrl: './task-dialog.css',
})
export class TaskCreateDialogComponent {
  protected readonly data = inject<CreateTaskDialogData>(DIALOG_DATA);
  protected readonly viewport = inject(ViewportService);
  private readonly dialogRef = inject<DialogRef<void>>(DialogRef);
  private readonly auth = inject(AuthService);
  private readonly tasksApi = inject(TasksApiService);
  private readonly refresh = inject(TaskRefreshService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  protected readonly titleId = TASK_DIALOG_TITLE_ID;

  protected readonly title = computed(() =>
    this.data.contactId !== null && this.data.contactName
      ? `Create task for ${this.data.contactName}`
      : 'Create task',
  );

  /** Captured once, when the dialog opens. */
  private readonly openedAt = new Date().toISOString();

  protected readonly initial: TaskFormInitial = {
    text: null,
    due_date: this.openedAt,
    type: 'none',
    contact_id: this.data.contactId,
  };

  protected async onSubmitted(values: TaskFormValues): Promise<void> {
    try {
      const identity = this.auth.identity();
      if (identity === null) throw new Error('No signed-in salesperson');
      if (values.contact_id === null) throw new Error('A task needs a contact');

      // sales_id is always the signed-in user, even when the contact belongs to someone else.
      const created = await this.tasksApi.create({
        text: values.text,
        contact_id: values.contact_id,
        due_date: values.due_date,
        type: values.type,
        sales_id: identity.id,
      });
      // The UI sets last_seen in a second request: no database trigger does it (R-TASKS-04).
      await this.tasksApi.touchContactLastSeen(created.contact_id);

      this.dialogRef.close();
      this.refresh.bump();
      if (this.viewport.isMobile() && this.data.contactId !== null) {
        await this.router.navigate(['/contacts', this.data.contactId, 'show'], {
          queryParams: { tab: 'tasks' },
        });
      } else {
        this.toast.show('Task added');
      }
    } catch (error: unknown) {
      console.error('Creating task failed', error);
      this.toast.show('Something went wrong');
    }
  }
}
