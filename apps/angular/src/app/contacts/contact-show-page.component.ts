import { Component, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { map } from 'rxjs';
import { ViewportService } from '../core/viewport.service';
import { TaskDialogsService } from '../tasks/task-dialogs.service';
import { TaskRefreshService } from '../tasks/task-refresh.service';
import { TasksByDueDateComponent } from '../tasks/tasks-by-due-date.component';
import { ContactTasksAsideComponent } from './contact-tasks-aside.component';
import { ContactSummary, ContactsApiService } from './contacts-api.service';

/**
 * Contact page, tasks part only. Desktop: name and the tasks aside. Mobile: name and the tasks
 * tab (the only tab ported; the ?tab=tasks parameter is accepted and the tab is always shown).
 * Port of the tasks parts of src/components/atomic-crm/contacts/ContactShow.tsx.
 */
@Component({
  selector: 'app-contact-show-page',
  imports: [ContactTasksAsideComponent, TasksByDueDateComponent],
  templateUrl: './contact-show-page.component.html',
})
export class ContactShowPage {
  protected readonly viewport = inject(ViewportService);
  private readonly route = inject(ActivatedRoute);
  private readonly contactsApi = inject(ContactsApiService);
  private readonly refresh = inject(TaskRefreshService);
  private readonly taskDialogs = inject(TaskDialogsService);

  protected readonly contactId = toSignal(
    this.route.paramMap.pipe(map((params) => Number(params.get('id')))),
    { requireSync: true },
  );

  protected readonly summary = signal<ContactSummary | null>(null);
  private requestCounter = 0;

  constructor() {
    effect(() => {
      const contactId = this.contactId();
      this.refresh.version();
      void this.loadSummary(contactId);
    });
  }

  /** Counts pending tasks as the database view reports them (nb_tasks). */
  protected tabLabel(count: number): string {
    return count === 1 ? '1 task' : `${count} tasks`;
  }

  protected fullName(contact: ContactSummary): string {
    return [contact.first_name, contact.last_name].filter(Boolean).join(' ');
  }

  protected openCreate(contact: ContactSummary): void {
    this.taskDialogs.openCreate({ contactId: contact.id, contactName: this.fullName(contact) });
  }

  private async loadSummary(contactId: number): Promise<void> {
    const request = ++this.requestCounter;
    try {
      const contact = await this.contactsApi.getSummary(contactId);
      if (request === this.requestCounter) {
        this.summary.set(contact);
      }
    } catch (error: unknown) {
      console.error('Loading contact failed', error);
    }
  }
}
