import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ViewportService } from '../core/viewport.service';
import { ContactListStore } from './contact-list.store';
import { ContactSheetsService } from './contact-sheets.service';

/**
 * Empty list without filters: invitation to create the first contact. The import is a desktop
 * feature, so the mobile version only offers the creation.
 */
@Component({
  selector: 'app-contact-empty',
  imports: [RouterLink],
  template: `
    <div class="contact-empty">
      <h6>No contacts found</h6>
      <p>It seems your contact list is empty.</p>
      <div class="contact-empty-actions">
        @if (viewport.isMobile()) {
          <button type="button" (click)="sheets.openCreate()">New Contact</button>
        } @else {
          <a routerLink="/contacts/create">New Contact</a>
        }
        @if (!viewport.isMobile()) {
          <button type="button" (click)="store.importDialogOpen.set(true)">Import CSV</button>
        }
      </div>
    </div>
  `,
  styleUrl: './contacts.css',
})
export class ContactEmptyComponent {
  protected readonly viewport = inject(ViewportService);
  protected readonly store = inject(ContactListStore);
  protected readonly sheets = inject(ContactSheetsService);
}
