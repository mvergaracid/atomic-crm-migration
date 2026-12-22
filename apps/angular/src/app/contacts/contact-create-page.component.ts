import { Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../core/auth.service';
import { ContactFormComponent, ContactFormValues } from './contact-form.component';
import { ContactSheetsService, newContactFormValues } from './contact-sheets.service';

/**
 * Create-contact page at /contacts/create. The form is shown only once the identity is loaded, so
 * the default account manager is the signed-in salesperson.
 */
@Component({
  selector: 'app-contact-create-page',
  imports: [ContactFormComponent],
  template: `
    @if (auth.identity()) {
      <section class="contact-create-page">
        <h2>New Contact</h2>
        <app-contact-form
          [initial]="defaults()"
          (submitted)="create($event)"
          (cancelled)="back()"
        />
      </section>
    }
  `,
  styles: `
    .contact-create-page {
      padding: 1rem;
      max-width: 48rem;
    }
  `,
})
export class ContactCreatePageComponent {
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly sheets = inject(ContactSheetsService);

  protected readonly defaults = computed(() =>
    newContactFormValues(this.auth.identity()?.id ?? null),
  );

  protected back(): void {
    history.back();
  }

  protected async create(values: ContactFormValues): Promise<void> {
    const id = await this.sheets.createContact(values);
    if (id !== null) await this.router.navigate(['/contacts', id, 'show']);
  }
}
