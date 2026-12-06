import { Component, inject } from '@angular/core';
import { TaskDialogsService } from '../tasks/task-dialogs.service';
import { TasksByDueDateComponent } from '../tasks/tasks-by-due-date.component';

const EMPTY_HINT = 'Tasks added to your contacts will appear here.';

/**
 * Desktop dashboard panel listing the signed-in user's upcoming tasks. Port of
 * src/components/atomic-crm/dashboard/TasksList.tsx.
 */
@Component({
  selector: 'app-tasks-panel',
  imports: [TasksByDueDateComponent],
  styleUrl: './tasks-panel.component.css',
  template: `
    <div class="panel-header">
      <h2>Upcoming Tasks</h2>
      <button type="button" class="create-button" aria-label="Create task" (click)="openCreate()">
        <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
          <path d="M10 4v12M4 10h12" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
        </svg>
      </button>
    </div>
    <div class="panel-card">
      <app-tasks-by-due-date [contactId]="null" [emptyHint]="emptyHint" />
    </div>
  `,
})
export class TasksPanelComponent {
  protected readonly emptyHint = EMPTY_HINT;

  private readonly taskDialogs = inject(TaskDialogsService);

  /** The contact is not preselected: the form shows the Contact field and requires it. */
  protected openCreate(): void {
    this.taskDialogs.openCreate({ contactId: null, contactName: null });
  }
}
