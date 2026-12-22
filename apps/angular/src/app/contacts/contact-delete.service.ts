import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { ToastService } from '../core/toast.service';
import { ContactsApiService } from './contacts-api.service';
import { ContactListStore } from './contact-list.store';

/**
 * Deletes contacts with an Undo toast, like react-admin's DeleteButton and the deal delete: the rows
 * are hidden at once and the DELETE reaches the database only when the toast closes without Undo.
 * Tasks and notes of a deleted contact are removed by the database cascade, not by this client.
 */
@Injectable({ providedIn: 'root' })
export class ContactDeleteService {
  private readonly api = inject(ContactsApiService);
  private readonly store = inject(ContactListStore);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);

  /** One contact, from the list or from its page (redirectToList returns to the list at once). */
  deleteWithUndo(id: number, redirectToList: boolean): void {
    if (redirectToList) void this.router.navigate(['/contacts']);
    this.deleteIds([id]);
  }

  /** The contacts selected in the list. */
  deleteSelectedWithUndo(): void {
    this.deleteIds([...this.store.selectedIds()]);
  }

  private deleteIds(ids: number[]): void {
    if (ids.length === 0) return;
    this.hide(ids);
    const message = ids.length === 1 ? 'Element deleted' : `${ids.length} elements deleted`;
    this.toast.show(message, {
      actionLabel: 'Undo',
      onAction: () => this.show(ids),
      onClose: () => void this.commitDelete(ids),
    });
  }

  private async commitDelete(ids: number[]): Promise<void> {
    try {
      await this.api.removeMany(ids);
      this.show(ids);
      await this.store.reload();
    } catch (error: unknown) {
      this.show(ids);
      this.toast.show(error instanceof Error ? error.message : 'Unexpected error');
    }
  }

  private hide(ids: number[]): void {
    this.store.hiddenIds.update((current) => new Set([...current, ...ids]));
    this.store.selectedIds.update((current) => new Set([...current].filter((id) => !ids.includes(id))));
  }

  private show(ids: number[]): void {
    this.store.hiddenIds.update((current) => {
      const next = new Set(current);
      for (const id of ids) next.delete(id);
      return next;
    });
  }
}
