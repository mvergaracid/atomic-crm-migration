import { Component, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { map } from 'rxjs';
import { ToastService } from '../core/toast.service';
import { ContactFormComponent, ContactFormValues } from './contact-form.component';
import { toFormValues } from './contact-form-values';
import { ContactAsideComponent } from './contact-aside.component';
import { ContactSheetsService } from './contact-sheets.service';
import { ContactSummary } from './contact.model';
import { ContactsApiService } from './contacts-api.service';

/** A loaded contact and the form values built from it. */
interface EditView {
  contact: ContactSummary;
  initial: ContactFormValues;
}

/**
 * Edit page at /contacts/:id. The contact is read from the contacts_summary view; the save sends
 * only the changed fields to the contacts table. The side panel (link, delete, merge, vCard) is
 * added with the contact aside.
 */
@Component({
  selector: 'app-contact-edit-page',
  imports: [ContactAsideComponent, ContactFormComponent],
  template: `
    <!-- Keyed by contact id: the form copies its initial values once, so another contact needs a new form. -->
    @for (current of views(); track current.contact.id) {
      <section class="contact-edit-page">
        <div class="contact-edit-layout">
          <div class="contact-edit-form">
            <app-contact-form
              [initial]="current.initial"
              [avatar]="current.contact.avatar"
              (submitted)="save($event)"
              (cancelled)="back()"
            />
          </div>
          <app-contact-aside
            [contact]="current.contact"
            link="show"
            (changed)="reload()"
          />
        </div>
      </section>
    }
  `,
  styles: `
    .contact-edit-page {
      padding: 1rem;
    }

    .contact-edit-layout {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 20rem;
      gap: 1.5rem;
      align-items: start;
    }
  `,
})
export class ContactEditPage {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly api = inject(ContactsApiService);
  private readonly sheets = inject(ContactSheetsService);
  private readonly toast = inject(ToastService);

  private readonly contactId = toSignal(
    this.route.paramMap.pipe(map((params) => Number(params.get('id')))),
    { requireSync: true },
  );

  /** One entry: the loaded contact. Replaced (not mutated) when another contact loads. */
  protected readonly views = signal<EditView[]>([]);

  constructor() {
    effect(() => {
      const id = this.contactId();
      void this.load(id);
    });
  }

  protected back(): void {
    history.back();
  }

  /** Reloads the contact after a change made from the side panel (the form keeps its values). */
  protected reload(): void {
    void this.load(this.contactId());
  }

  protected async save(values: ContactFormValues): Promise<void> {
    const current = this.views()[0];
    if (!current) return;
    const saved = await this.sheets.saveEdit(current.contact, values);
    if (saved) await this.router.navigate(['/contacts', current.contact.id, 'show']);
  }

  private async load(id: number): Promise<void> {
    try {
      const contact = await this.api.getSummary(id);
      this.views.set([{ contact, initial: toFormValues(contact) }]);
    } catch (error: unknown) {
      this.toast.show(error instanceof Error ? error.message : 'Unexpected error');
    }
  }
}
