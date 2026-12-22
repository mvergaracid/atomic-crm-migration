import { Component, effect, inject, signal, computed } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { ViewportService } from '../core/viewport.service';
import { TaskDialogsService } from '../tasks/task-dialogs.service';
import { TaskRefreshService } from '../tasks/task-refresh.service';
import { TasksByDueDateComponent } from '../tasks/tasks-by-due-date.component';
import { ContactAsideComponent } from './contact-aside.component';
import { ContactAvatarComponent } from './contact-avatar.component';
import { ContactBackgroundInfoComponent } from './contact-background-info.component';
import { ContactEditSheetComponent } from './contact-edit-sheet.component';
import { ContactNotesComponent } from './contact-notes.component';
import { ContactNotesMobileComponent } from './contact-notes-mobile.component';
import { ContactPersonalInfoComponent } from './contact-personal-info.component';
import { ContactStatusSelectorComponent } from './contact-status-selector.component';
import { ContactTagsEditComponent } from './contact-tags-edit.component';
import { positionPrefix, taskCountLabel } from './contact-model';
import { ContactSummary } from './contact.model';
import { ContactsApiService } from './contacts-api.service';
import { RecentContactsService } from './recent-contacts.service';

const MOBILE_TABS = ['notes', 'tasks', 'details'] as const;
type MobileTab = (typeof MOBILE_TABS)[number];

function isMobileTab(value: string | null): value is MobileTab {
  return MOBILE_TABS.some((tab) => tab === value);
}

/**
 * Contact page. Desktop: header, notes in the main column, then the side panel with status, personal
 * info, background, tags and tasks. Mobile: header, then the Notes, Tasks and Details tabs (the tab
 * comes from the `tab` query parameter; unknown values fall back to Notes). Port of
 * src/components/atomic-crm/contacts/ContactShow.tsx.
 */
@Component({
  selector: 'app-contact-show-page',
  imports: [
    ContactAsideComponent,
    ContactAvatarComponent,
    ContactBackgroundInfoComponent,
    ContactEditSheetComponent,
    ContactNotesComponent,
    ContactNotesMobileComponent,
    ContactPersonalInfoComponent,
    ContactStatusSelectorComponent,
    ContactTagsEditComponent,
    RouterLink,
    TasksByDueDateComponent,
  ],
  templateUrl: './contact-show-page.component.html',
  styles: `
    .contact-show-layout {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 22rem;
      gap: 1.5rem;
      padding: 1rem;
      align-items: start;
    }

    .contact-show-main {
      display: flex;
      flex-direction: column;
      gap: 1rem;
    }

    .contact-header {
      display: flex;
      align-items: center;
      gap: 0.75rem;
    }

    .contact-header h5 {
      margin: 0;
      font-size: 1.25rem;
    }

    .contact-header p {
      margin: 0.25rem 0 0;
      color: #4b5563;
    }

    .mobile-contact {
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
      padding: 1rem;
    }

    .mobile-contact-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
    }

    .mobile-contact h1 {
      margin: 0;
      font-size: 1.125rem;
    }

    .mobile-contact h1 a {
      color: inherit;
      text-decoration: none;
    }

    .mobile-contact h2 {
      margin: 0;
      font-size: 1.25rem;
    }

    .mobile-tabs {
      display: flex;
      gap: 0.5rem;
    }

    .mobile-tabs [role='tab'] {
      padding: 0.375rem 0.625rem;
      border: none;
      border-bottom: 2px solid transparent;
      background: none;
      cursor: pointer;
    }

    .mobile-tabs [role='tab'][aria-selected='true'] {
      border-bottom-color: #111827;
      font-weight: 600;
    }
  `,
})
export class ContactShowPage {
  protected readonly viewport = inject(ViewportService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly contactsApi = inject(ContactsApiService);
  private readonly refresh = inject(TaskRefreshService);
  private readonly taskDialogs = inject(TaskDialogsService);
  private readonly recentContacts = inject(RecentContactsService);

  protected readonly contactId = toSignal(
    this.route.paramMap.pipe(map((params) => Number(params.get('id')))),
    { requireSync: true },
  );

  private readonly tabParam = toSignal(
    this.route.queryParamMap.pipe(map((params) => params.get('tab'))),
    { requireSync: true },
  );

  /** The mobile tab shown: the `tab` parameter when it is one of the three, otherwise Notes. */
  protected readonly activeTab = computed<MobileTab>(() => {
    const tab = this.tabParam();
    return isMobileTab(tab) ? tab : 'notes';
  });

  protected readonly summary = signal<ContactSummary | null>(null);
  protected readonly editOpen = signal(false);
  private requestCounter = 0;

  constructor() {
    effect(() => {
      const contactId = this.contactId();
      this.refresh.version();
      void this.loadSummary(contactId);
    });
  }

  /** Reloads the contact after a change made on the page or in a sheet. */
  protected reload(): void {
    void this.loadSummary(this.contactId());
  }

  protected back(): void {
    history.back();
  }

  protected selectTab(tab: MobileTab): void {
    void this.router.navigate([], { queryParams: { tab }, replaceUrl: true });
  }

  protected editSaved(): void {
    this.editOpen.set(false);
    this.reload();
  }

  /** Counts pending tasks as the database view reports them (nb_tasks). */
  protected tabLabel(count: number): string {
    return taskCountLabel(count);
  }

  protected positionPrefix(contact: ContactSummary): string {
    return positionPrefix(contact.title, contact.company_id);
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
      // Every loaded contact counts as viewed, even when a newer page load has started (as React).
      this.recentContacts.track(contactId);
      if (request === this.requestCounter) this.summary.set(contact);
    } catch (error: unknown) {
      console.error('Loading contact failed', error);
    }
  }
}
