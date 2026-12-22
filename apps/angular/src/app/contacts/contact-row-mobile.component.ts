import { Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { StatusDotComponent } from '../shared/status-dot.component';
import { ContactAvatarComponent } from './contact-avatar.component';
import { positionPrefix, taskCountLabel } from './contact-model';
import { ContactSummary } from './contact.model';

/** One row of the mobile list: avatar, name, title at company with pending tasks, and the status. */
@Component({
  selector: 'app-contact-row-mobile',
  imports: [RouterLink, ContactAvatarComponent, StatusDotComponent],
  template: `
    <div class="contact-row">
      <a class="contact-link" [routerLink]="['/contacts', contact().id, 'show']">
        <app-contact-avatar [contact]="contact()" [size]="40" />
        <div class="contact-main">
          <div class="contact-name">{{ contact().first_name }} {{ contact().last_name ?? '' }}</div>
          <div class="contact-secondary">{{ secondaryText() }}</div>
        </div>
        <app-status-dot [status]="contact().status" />
      </a>
    </div>
  `,
  styleUrl: './contacts.css',
})
export class ContactRowMobileComponent {
  readonly contact = input.required<ContactSummary>();

  protected readonly secondaryText = computed(() => {
    const current = this.contact();
    const prefix = positionPrefix(current.title, current.company_id);
    const company = current.company_id != null ? (current.company_name ?? '') : '';
    const tasks = current.nb_tasks > 0 ? ` - ${taskCountLabel(current.nb_tasks)}` : '';
    return `${prefix}${company}${tasks}`;
  });
}
