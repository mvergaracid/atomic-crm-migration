import { Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ContactBackgroundInfoComponent } from './contact-background-info.component';
import { ContactDeleteService } from './contact-delete.service';
import { ContactMergeDialogComponent } from './contact-merge-dialog.component';
import { ContactPersonalInfoComponent } from './contact-personal-info.component';
import { ExportVCardButtonComponent } from './export-vcard-button.component';
import { ContactStatusSelectorComponent } from './contact-status-selector.component';
import { ContactTagsEditComponent } from './contact-tags-edit.component';
import { ContactTasksAsideComponent } from './contact-tasks-aside.component';
import { ContactSummary } from './contact.model';

/**
 * Side panel of the contact page (desktop) and of the edit page. `link` picks the link to the other
 * page ('edit' on the show page, 'show' on the edit page). The Delete button only appears on the
 * edit page. Port of src/components/atomic-crm/contacts/ContactAside.tsx.
 */
@Component({
  selector: 'app-contact-aside',
  imports: [
    RouterLink,
    ContactBackgroundInfoComponent,
    ContactMergeDialogComponent,
    ContactPersonalInfoComponent,
    ExportVCardButtonComponent,
    ContactStatusSelectorComponent,
    ContactTagsEditComponent,
    ContactTasksAsideComponent,
  ],
  template: `
    <aside class="contact-aside">
      @if (link() === 'edit') {
        <a [routerLink]="['/contacts', contact().id]" aria-label="Edit contact">Edit contact</a>
      } @else {
        <a [routerLink]="['/contacts', contact().id, 'show']">Show contact</a>
      }

      <h3>Status</h3>
      <app-contact-status-selector [contact]="contact()" (changed)="changed.emit()" />

      <h3>Personal info</h3>
      <app-contact-personal-info [contact]="contact()" />

      <h3>Background info</h3>
      <app-contact-background-info [contact]="contact()" />

      <h3>Tags</h3>
      <app-contact-tags-edit [contact]="contact()" (changed)="changed.emit()" />

      <app-contact-tasks-aside [contactId]="contact().id" [contactName]="fullName()" />

      @if (link() === 'show') {
        <app-export-vcard-button [contact]="contact()" />
        <app-contact-merge-dialog [contact]="contact()" />
        <button type="button" (click)="remove()">Delete</button>
      }
    </aside>
  `,
  styles: `
    .contact-aside {
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
    }

    .contact-aside h3 {
      margin: 0.5rem 0 0;
      font-size: 0.875rem;
      font-weight: 600;
    }
  `,
})
export class ContactAsideComponent {
  readonly contact = input.required<ContactSummary>();
  readonly link = input.required<'edit' | 'show'>();
  /** Emitted after a change saved from the panel, so the page reloads the contact. */
  readonly changed = output<void>();

  private readonly deletion = inject(ContactDeleteService);

  protected readonly fullName = computed(() =>
    [this.contact().first_name, this.contact().last_name].filter(Boolean).join(' '),
  );

  protected remove(): void {
    this.deletion.deleteWithUndo(this.contact().id, true);
  }
}
