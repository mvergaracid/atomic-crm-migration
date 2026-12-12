import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { ToastService } from '../core/toast.service';
import { Deal } from './deal.model';
import { DealsApiService } from './deals-api.service';
import { DealsBoardStore } from './deals-board.store';

/**
 * Deletes a deal with an Undo toast, like react-admin's DeleteButton. The deal is hidden at
 * once; the delete reaches the database only when the toast closes without Undo. Deleting never
 * renumbers the other deals, and the notes and attachments are cleaned up by the database.
 */
@Injectable({ providedIn: 'root' })
export class DealDeleteService {
  private readonly api = inject(DealsApiService);
  private readonly store = inject(DealsBoardStore);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);

  deleteWithUndo(deal: Deal): void {
    void this.router.navigate(['/deals']);
    this.hide(deal.id);
    this.toast.show('Element deleted', {
      actionLabel: 'Undo',
      onAction: () => this.show(deal.id),
      onClose: () => void this.commitDelete(deal.id),
    });
  }

  private async commitDelete(id: number): Promise<void> {
    try {
      await this.api.remove(id);
      this.show(id);
      await this.store.reload();
    } catch (error: unknown) {
      this.show(id);
      this.toast.show(error instanceof Error ? error.message : 'Unexpected error');
    }
  }

  private hide(id: number): void {
    this.store.hiddenIds.update((ids) => new Set([...ids, id]));
  }

  private show(id: number): void {
    this.store.hiddenIds.update((ids) => {
      const next = new Set(ids);
      next.delete(id);
      return next;
    });
  }
}
