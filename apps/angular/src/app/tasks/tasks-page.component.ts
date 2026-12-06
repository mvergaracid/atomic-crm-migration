import { Component, inject } from '@angular/core';
import { ViewportService } from '../core/viewport.service';
import { TasksByDueDateComponent } from './tasks-by-due-date.component';

const EMPTY_HINT = 'Tasks added to your contacts will appear here.';

/**
 * Mobile tasks page (route /tasks). Port of src/components/atomic-crm/tasks/MobileTasksList.tsx.
 * It does not exist on desktop: the route renders nothing there (R-TASKS-20).
 */
@Component({
  selector: 'app-tasks-page',
  imports: [TasksByDueDateComponent],
  template: `
    @if (viewport.isMobile()) {
      <h1>Tasks</h1>
      <app-tasks-by-due-date [contactId]="null" [emptyHint]="emptyHint" />
    }
  `,
})
export class TasksPage {
  protected readonly viewport = inject(ViewportService);
  protected readonly emptyHint = EMPTY_HINT;
}
