import { Injectable, inject } from '@angular/core';
import { Dialog } from '@angular/cdk/dialog';
import {
  CreateTaskDialogData,
  TaskCreateDialogComponent,
  TASK_DIALOG_TITLE_ID,
} from './task-create-dialog.component';
import { TaskEditDialogComponent } from './task-edit-dialog.component';
import type { Task } from './task.model';

/** Opens the task create and edit dialogs (role=dialog, Escape closes). */
@Injectable({ providedIn: 'root' })
export class TaskDialogsService {
  private readonly dialog = inject(Dialog);

  openCreate(options: CreateTaskDialogData): void {
    this.dialog.open<void, CreateTaskDialogData>(TaskCreateDialogComponent, {
      data: options,
      ariaLabelledBy: TASK_DIALOG_TITLE_ID,
    });
  }

  openEdit(task: Task): void {
    this.dialog.open<void, Task>(TaskEditDialogComponent, {
      data: task,
      ariaLabelledBy: TASK_DIALOG_TITLE_ID,
    });
  }
}
