import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { differenceInDays, formatRelative } from 'date-fns';
import { enUS } from 'date-fns/locale';
import { StatusDotComponent } from '../shared/status-dot.component';
import { ContactAvatarComponent } from './contact-avatar.component';
import { ContactListStore } from './contact-list.store';
import { positionPrefix, taskCountLabel } from './contact-model';
import { ContactSummary, Tag } from './contact.model';

const RELATIVE_DAYS_LIMIT = 6;

/**
 * Relative date of the last activity, as the React RelativeDate: day names and "today" style
 * phrases within a week, then the locale date.
 */
export function formatRelativeDate(value: Date, now: Date = new Date()): string {
  if (differenceInDays(now, value) > RELATIVE_DAYS_LIMIT) {
    return new Intl.DateTimeFormat('en').format(value);
  }
  return formatRelative(value, now, { locale: enUS });
}

/** One row of the desktop list: avatar, name, a secondary line (title, company, pending tasks, tags) and the last activity. */
@Component({
  selector: 'app-contact-row',
  imports: [RouterLink, ContactAvatarComponent, StatusDotComponent],
  template: `
    <div class="contact-row">
      <!-- Native checkbox: its checked state flips synchronously on click (as React's does), so a
           check() right after the click sees it; the store stays the source of truth via [checked]. -->
      <input
        type="checkbox"
        role="checkbox"
        aria-label="Select"
        class="row-checkbox"
        [checked]="selected()"
        (click)="onCheckboxClick($event)"
      />
      <a class="contact-link" [routerLink]="['/contacts', contact().id, 'show']">
        <app-contact-avatar [contact]="contact()" [size]="40" />
        <div class="contact-main">
          <div class="contact-name">{{ contact().first_name }} {{ contact().last_name ?? '' }}</div>
          @if (hasSecondaryLine()) {
            <div class="contact-secondary">
              <span>{{ secondaryText() }}</span>
              @for (tag of tags(); track tag.id) {
                <span class="tag-badge" [style.background-color]="tag.color">{{ tag.name }}</span>
              }
            </div>
          }
        </div>
        @if (contact().last_seen) {
          <div class="contact-activity" [attr.title]="contact().last_seen">
            last activity {{ relativeLastSeen() }} <app-status-dot [status]="contact().status" />
          </div>
        }
      </a>
    </div>
  `,
  styleUrl: './contacts.css',
})
export class ContactRowComponent {
  readonly contact = input.required<ContactSummary>();

  private readonly store = inject(ContactListStore);

  protected readonly tags = computed<Tag[]>(() => {
    const byId = this.store.tagsById();
    return this.contact()
      .tags.map((id) => byId.get(id))
      .filter((tag): tag is Tag => tag !== undefined);
  });

  protected readonly selected = computed(() => this.store.selectedIds().has(this.contact().id));

  protected onCheckboxClick(event: MouseEvent): void {
    this.store.toggleRow(this.contact().id, event.shiftKey);
  }

  protected readonly hasSecondaryLine = computed(() => {
    const current = this.contact();
    return !!current.title || current.company_id != null || current.nb_tasks > 0;
  });

  protected readonly secondaryText = computed(() => {
    const current = this.contact();
    const company = current.company_id != null ? (current.company_name ?? '') : '';
    const tasks = current.nb_tasks > 0 ? ` - ${taskCountLabel(current.nb_tasks)}` : '';
    return `${positionPrefix(current.title, current.company_id)}${company}${tasks}  `;
  });

  protected relativeLastSeen(): string {
    const lastSeen = this.contact().last_seen;
    return lastSeen ? formatRelativeDate(new Date(lastSeen)) : '';
  }
}
