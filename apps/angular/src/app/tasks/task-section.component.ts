import { Component, computed, inject, input, output, signal } from '@angular/core';
import { ViewportService } from '../core/viewport.service';
import { TaskItemComponent } from './task-item.component';
import type { Task } from './task.model';

const MOBILE_PAGE_SIZE = 10;
const DESKTOP_PAGE_SIZE = 5;
const LOAD_MORE_STEP = 10;

/**
 * One due-date section (Overdue, Today, ...). Renders nothing when empty.
 * Port of the section rendering in src/components/atomic-crm/tasks/TasksListFilter.tsx.
 */
@Component({
  selector: 'app-task-section',
  imports: [TaskItemComponent],
  template: `
    @if (tasks().length > 0) {
      <p class="section-title">{{ title() }}</p>
      @for (task of visibleTasks(); track task.id) {
        <app-task-item
          [task]="task"
          [showContact]="showContact()"
          (updated)="updated.emit($event)"
          (editRequested)="editRequested.emit($event)"
        />
      }
      @if (tasks().length > visibleCount()) {
        <a href="#" class="load-more" (click)="$event.preventDefault(); showMore()">Load more</a>
      }
    }
  `,
  styles: `
    .section-title {
      margin: 1rem 0 0.25rem;
      font-size: 0.875rem;
      font-weight: 600;
      color: #374151;
    }

    .load-more {
      display: inline-block;
      margin: 0.5rem 0;
      font-size: 0.875rem;
      color: #111827;
      text-decoration: underline;
    }
  `,
})
export class TaskSectionComponent {
  readonly title = input.required<string>();
  readonly tasks = input.required<Task[]>();
  readonly showContact = input(false);

  readonly updated = output<Task>();
  readonly editRequested = output<Task>();

  private readonly viewport = inject(ViewportService);

  protected readonly visibleCount = signal(
    this.viewport.isMobile() ? MOBILE_PAGE_SIZE : DESKTOP_PAGE_SIZE,
  );

  protected readonly visibleTasks = computed(() =>
    this.tasks().slice(0, this.visibleCount()),
  );

  protected showMore(): void {
    this.visibleCount.update((count) => count + LOAD_MORE_STEP);
  }
}
