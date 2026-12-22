import { Component, computed, inject, signal } from '@angular/core';
import { BulkTagDialogComponent } from './bulk-tag-dialog.component';
import { ContactDeleteService } from './contact-delete.service';
import { ContactListStore } from './contact-list.store';

/** Bulk actions of the desktop list, shown while at least one contact is selected. */
@Component({
  selector: 'app-contact-bulk-toolbar',
  imports: [BulkTagDialogComponent],
  template: `
    <div class="bulk-toolbar">
      <button type="button" aria-label="Unselect" (click)="store.clearSelection()">&times;</button>
      <span>{{ countText() }}</span>
      <button type="button" (click)="store.selectAll()">Select all</button>
      <button type="button" (click)="tagOpen.set(true)">Tag</button>
      <button type="button" (click)="store.exportSelected()">Export</button>
      <button type="button" (click)="deletion.deleteSelectedWithUndo()">Delete</button>
    </div>
    @if (tagOpen()) {
      <app-bulk-tag-dialog [contactIds]="selectedIds()" (closed)="tagOpen.set(false)" />
    }
  `,
  styleUrl: './contacts.css',
})
export class ContactBulkToolbarComponent {
  protected readonly store = inject(ContactListStore);
  protected readonly deletion = inject(ContactDeleteService);

  protected readonly tagOpen = signal(false);
  protected readonly selectedIds = computed(() => [...this.store.selectedIds()]);

  protected readonly countText = computed(() => {
    const count = this.store.selectedIds().size;
    return count === 1 ? '1 item selected' : `${count} items selected`;
  });
}
