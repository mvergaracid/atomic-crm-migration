import { Component, input, signal } from '@angular/core';
import { CONTACT_GENDERS, toTelHref } from './contact-model';
import { ContactSummary } from './contact.model';

const COPIED_FEEDBACK_MS = 2000;

/**
 * Contact details under the "Personal info" heading: gender, emails (each with a copy button),
 * phones (tel: links, with the type unless it is Other), LinkedIn and the newsletter flag.
 * Email types are not shown. Port of src/components/atomic-crm/contacts/ContactPersonalInfo.tsx.
 */
@Component({
  selector: 'app-contact-personal-info',
  template: `
    @if (gender(); as label) {
      <div class="personal-row">{{ label }}</div>
    }
    @for (row of contact().email_jsonb ?? []; track $index) {
      <div class="personal-row copy-row">
        <button
          type="button"
          class="copy-button"
          title="Copy"
          aria-label="Copy"
          (click)="copy(row.email ?? '')"
        >
          @if (copied() === row.email) {
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" focusable="false">
              <path d="M2 7.5l3 3 7-7" fill="none" stroke="currentColor" stroke-width="1.8" />
            </svg>
          } @else {
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" focusable="false">
              <path d="M3.5 3.5h7v7h-7z" fill="none" stroke="currentColor" />
            </svg>
          }
        </button>
        <div><a [href]="'mailto:' + row.email">{{ row.email }}</a></div>
      </div>
    }
    @for (row of contact().phone_jsonb ?? []; track $index) {
      <div class="personal-row">
        <a [href]="telHref(row.number ?? '')">{{ row.number }}</a>
        @if (row.type && row.type !== 'Other') {
          <span> {{ row.type }}</span>
        }
      </div>
    }
    @if (contact().linkedin_url; as url) {
      <div class="personal-row">
        <a [href]="url" target="_blank" rel="noopener noreferrer">LinkedIn</a>
      </div>
    }
    @if (contact().has_newsletter) {
      <p>Has newsletter</p>
    }
  `,
  styles: `
    .personal-row {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      margin: 0.25rem 0;
    }

    .copy-button {
      border: none;
      background: none;
      cursor: pointer;
      color: #6b7280;
      padding: 0;
    }
  `,
})
export class ContactPersonalInfoComponent {
  readonly contact = input.required<ContactSummary>();

  /** The email whose copy button just copied it; the icon turns into a check for two seconds. */
  protected readonly copied = signal<string | null>(null);

  protected gender(): string | null {
    const genderValue = this.contact().gender;
    return CONTACT_GENDERS.find((option) => option.value === genderValue)?.label ?? null;
  }

  protected telHref(number: string): string {
    return toTelHref(number);
  }

  protected copy(email: string): void {
    void navigator.clipboard.writeText(email);
    this.copied.set(email);
    setTimeout(() => {
      if (this.copied() === email) this.copied.set(null);
    }, COPIED_FEEDBACK_MS);
  }
}
