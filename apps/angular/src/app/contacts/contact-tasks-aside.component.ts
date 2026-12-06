import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { TaskDeleteService } from '../tasks/task-delete.service';
import { TaskDialogsService } from '../tasks/task-dialogs.service';
import { TaskItemComponent } from '../tasks/task-item.component';
import { TaskRefreshService } from '../tasks/task-refresh.service';
import { isOngoing } from '../tasks/task-predicates';
import { TasksApiService } from '../tasks/tasks-api.service';
import type { Task } from '../tasks/task.model';

/**
 * Desktop contact aside: the contact's pending and recently completed tasks as a flat list,
 * plus an Add task button. Port of the tasks section of src/components/atomic-crm/contacts/ContactAside.tsx.
 */
@Component({
  selector: 'app-contact-tasks-aside',
  imports: [TaskItemComponent],
  styles: `
    aside {
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
    }

    h3 {
      margin: 0 0 0.5rem;
      font-size: 1rem;
      font-weight: 600;
    }

    button {
      align-self: flex-start;
      margin-top: 0.75rem;
      padding: 0.375rem 0.75rem;
      border: 1px solid #e5e7eb;
      border-radius: 0.375rem;
      background: #ffffff;
      cursor: pointer;
    }
  `,
  template: `
    <aside>
      <h3>Tasks</h3>
      @if (tasks() !== null) {
        @for (task of ongoing(); track task.id) {
          <app-task-item
            [task]="task"
            [showContact]="false"
            (updated)="replaceTask($event)"
            (editRequested)="taskDialogs.openEdit($event)"
          />
        }
      }
      <button type="button" (click)="openCreate()">Add task</button>
    </aside>
  `,
})
export class ContactTasksAsideComponent {
  readonly contactId = input.required<number>();
  readonly contactName = input.required<string>();

  protected readonly taskDialogs = inject(TaskDialogsService);
  private readonly tasksApi = inject(TasksApiService);
  private readonly refresh = inject(TaskRefreshService);
  private readonly taskDelete = inject(TaskDeleteService);

  /** null while loading. */
  protected readonly tasks = signal<Task[] | null>(null);
  private requestCounter = 0;

  protected readonly ongoing = computed(() => {
    const hidden = this.taskDelete.hiddenIds();
    return (this.tasks() ?? []).filter((task) => !hidden.has(task.id) && isOngoing(task));
  });

  constructor() {
    effect(() => {
      const contactId = this.contactId();
      this.refresh.version();
      void this.load(contactId);
    });
  }

  protected openCreate(): void {
    this.taskDialogs.openCreate({ contactId: this.contactId(), contactName: this.contactName() });
  }

  protected replaceTask(row: Task): void {
    this.tasks.update((list) => list?.map((task) => (task.id === row.id ? row : task)) ?? null);
  }

  private async load(contactId: number): Promise<void> {
    const request = ++this.requestCounter;
    try {
      const rows = await this.tasksApi.listForContact(contactId);
      if (request === this.requestCounter) {
        this.tasks.set(rows);
      }
    } catch (error: unknown) {
      console.error('Loading contact tasks failed', error);
    }
  }
}
