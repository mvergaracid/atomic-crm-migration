import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ConfigurationService } from '../core/configuration.service';
import { ToastService } from '../core/toast.service';
import { ModalComponent } from '../shared/modal.component';
import { DealDeleteService } from './deal-delete.service';
import { DealNoteCreateComponent } from './deal-note-create.component';
import { DealNotesComponent } from './deal-notes.component';
import { planUnarchive } from './deal-reorder';
import {
  findDealLabel,
  formatCompactAmount,
  formatDealCategories,
  formatISODateString,
  isPastClosingDate,
} from './deal-utils';
import { Deal } from './deal.model';
import { ContactOption, DealsApiService } from './deals-api.service';
import { DealsBoardStore } from './deals-board.store';

/**
 * Deal page dialog, a child route of /deals (':id/show'). Shows the deal and offers archive,
 * send back to the board and delete. Archiving never touches the stage or the index.
 */
@Component({
  selector: 'app-deal-show-dialog',
  imports: [ModalComponent, RouterLink, DealNoteCreateComponent, DealNotesComponent],
  templateUrl: './deal-show-dialog.component.html',
  styles: `
    .archived-banner {
      margin-bottom: 1rem;
      padding: 0.5rem 1rem;
      border-radius: 0.375rem;
      background: #f3f4f6;
    }

    .show-header {
      display: flex;
      justify-content: space-between;
      gap: 1rem;
      align-items: flex-start;
    }

    .show-field {
      margin-top: 1rem;
    }

    .field-label {
      display: block;
      color: #6b7280;
      font-size: 0.875rem;
    }

    .badge {
      margin-left: 0.5rem;
      padding: 0 0.375rem;
      border-radius: 0.25rem;
      background: #fee2e2;
      color: #991b1b;
      font-size: 0.75rem;
    }

    .description {
      white-space: pre-line;
    }
  `,
})
export class DealShowDialogComponent {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly api = inject(DealsApiService);
  private readonly store = inject(DealsBoardStore);
  private readonly configuration = inject(ConfigurationService);
  private readonly toast = inject(ToastService);
  private readonly deleteService = inject(DealDeleteService);

  protected readonly deal = signal<Deal | null>(null);
  protected readonly contacts = signal<ContactOption[]>([]);
  /** Bumped after a note is saved; the notes list reloads its first page. */
  protected readonly notesVersion = signal(0);
  protected readonly stages = this.configuration.dealStages;
  protected readonly categories = this.configuration.dealCategories;
  protected readonly currency = this.configuration.currency;
  protected readonly formatCompactAmount = formatCompactAmount;
  protected readonly formatDealCategories = formatDealCategories;

  private requestedId: number | null = null;

  constructor() {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      void this.load(Number(params.get('id')));
    });
  }

  protected close(): void {
    void this.router.navigate(['/deals']);
  }

  /** Closing date text: a malformed value from the server shows as 'Invalid date', never throws. */
  protected closingText(deal: Deal): string {
    if (deal.expected_closing_date === null) return 'No closing date';
    return formatISODateString(deal.expected_closing_date) ?? 'Invalid date';
  }

  protected isPastClosing(deal: Deal): boolean {
    return isPastClosingDate(deal.expected_closing_date);
  }

  protected stageLabel(deal: Deal): string {
    return findDealLabel(this.stages(), deal.stage) ?? '';
  }

  protected archive(deal: Deal): Promise<void> {
    return this.change(
      () => this.api.update(deal.id, { archived_at: new Date().toISOString() }),
      'Deal archived',
      'Error: deal not archived',
    );
  }

  protected unarchive(deal: Deal): Promise<void> {
    return this.change(
      async () => {
        const stageDeals = await this.api.stageDeals(deal.stage, 1000);
        const patches = planUnarchive(deal, stageDeals);
        await Promise.all(patches.map((item) => this.api.update(item.id, item.patch)));
      },
      'Deal unarchived',
      'Error: deal not unarchived',
    );
  }

  protected remove(deal: Deal): void {
    this.deleteService.deleteWithUndo(deal);
  }

  /** Runs a change; on failure the dialog stays open with the deal as it was. */
  private async change(
    task: () => Promise<unknown>,
    successMessage: string,
    failureMessage: string,
  ): Promise<void> {
    try {
      await task();
    } catch {
      this.toast.show(failureMessage);
      return;
    }
    this.toast.show(successMessage);
    await this.router.navigate(['/deals']);
    try {
      await this.store.reload();
    } catch (error: unknown) {
      this.toast.show(error instanceof Error ? error.message : 'Unexpected error');
    }
  }

  private async load(id: number): Promise<void> {
    this.requestedId = id;
    this.deal.set(null);
    this.contacts.set([]);
    try {
      const deal = await this.api.getOne(id);
      const contacts = await this.api.contactsByIds(deal.contact_ids ?? []);
      if (this.requestedId !== id) return;
      this.deal.set(deal);
      this.contacts.set(contacts);
    } catch (error: unknown) {
      this.toast.show(error instanceof Error ? error.message : 'Unexpected error');
    }
  }
}
