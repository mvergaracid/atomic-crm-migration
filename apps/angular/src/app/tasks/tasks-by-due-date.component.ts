import { Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { AuthService } from '../core/auth.service';
import { TaskDeleteService } from './task-delete.service';
import { TaskDialogsService } from './task-dialogs.service';
import { TaskRefreshService } from './task-refresh.service';
import { TaskSectionComponent } from './task-section.component';
import { TasksApiService } from './tasks-api.service';
import {
  isBeforeFriday,
  isDueLater,
  isDueThisWeek,
  isDueToday,
  isDueTomorrow,
  isOngoing,
  isOverdue,
} from './task-predicates';
import type { Task } from './task.model';

/**
 * Pending tasks and recently completed ones, grouped by due date. Port of
 * src/components/atomic-crm/tasks/TasksListByDueDate.tsx. Without a contact it lists the
 * signed-in user's tasks; with a contact it lists every owner's tasks of that contact.
 */
@Component({
  selector: 'app-tasks-by-due-date',
  imports: [TaskSectionComponent],
  templateUrl: './tasks-by-due-date.component.html',
})
export class TasksByDueDateComponent {
  readonly contactId = input<number | null>(null);
  readonly emptyHint = input<string | null>(null);

  readonly editRequested = output<Task>();

  private readonly auth = inject(AuthService);
  private readonly tasksApi = inject(TasksApiService);
  private readonly refresh = inject(TaskRefreshService);
  private readonly taskDelete = inject(TaskDeleteService);
  private readonly taskDialogs = inject(TaskDialogsService);

  /** null while loading: nothing is rendered yet. */
  protected readonly tasks = signal<Task[] | null>(null);
  private requestCounter = 0;

  protected readonly ongoing = computed(() => {
    const hidden = this.taskDelete.hiddenIds();
    return (this.tasks() ?? []).filter((task) => !hidden.has(task.id) && isOngoing(task));
  });

  protected readonly overdue = computed(() => this.ongoing().filter(isOverdue));
  protected readonly today = computed(() => this.ongoing().filter(isDueToday));
  protected readonly tomorrow = computed(() => this.ongoing().filter(isDueTomorrow));
  protected readonly thisWeek = computed(() => this.ongoing().filter(isDueThisWeek));
  protected readonly later = computed(() => this.ongoing().filter(isDueLater));

  /** The general list always shows 'This week'; a contact list only before Friday (R-TASKS-10). */
  protected showThisWeek(): boolean {
    return this.contactId() === null || isBeforeFriday();
  }

  constructor() {
    effect(() => {
      const contactId = this.contactId();
      const salesId = this.auth.identity()?.id ?? null;
      this.refresh.version();
      if (contactId === null && salesId === null) return;
      void this.load(contactId, salesId);
    });
  }

  protected openEdit(task: Task): void {
    this.editRequested.emit(task);
    this.taskDialogs.openEdit(task);
  }

  protected replaceTask(row: Task): void {
    this.tasks.update((list) => list?.map((task) => (task.id === row.id ? row : task)) ?? null);
  }

  private async load(contactId: number | null, salesId: number | null): Promise<void> {
    const request = ++this.requestCounter;
    try {
      const rows =
        contactId !== null
          ? await this.tasksApi.listForContact(contactId)
          : salesId === null
            ? null
            : await this.tasksApi.listForSales(salesId);
      if (rows !== null && request === this.requestCounter) {
        this.tasks.set(rows);
      }
    } catch (error: unknown) {
      console.error('Loading tasks failed', error);
    }
  }
}
