import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ToastService } from '../core/toast.service';
import { ModalComponent } from '../shared/modal.component';
import { DealFormComponent, DealFormSubmission, DealFormValues } from './deal-form.component';
import { DealDeleteService } from './deal-delete.service';
import { Deal } from './deal.model';
import { DealsApiService } from './deals-api.service';
import { DealsBoardStore } from './deals-board.store';

interface LoadedDeal {
  deal: Deal;
  initial: DealFormValues;
}

function toFormValues(deal: Deal, companyLabel: string | null): DealFormValues {
  return {
    name: deal.name,
    description: deal.description ?? '',
    company_id: deal.company_id,
    companyLabel,
    contact_ids: deal.contact_ids ?? [],
    categories: deal.categories ?? [],
    amount: deal.amount,
    expected_closing_date: deal.expected_closing_date ?? '',
    stage: deal.stage,
  };
}

/**
 * Edit-deal dialog, a child route of /deals (':id'). Saves only the fields of the form: the
 * index and the owner are never sent, so changing the stage does not move the deal.
 */
@Component({
  selector: 'app-deal-edit-dialog',
  imports: [ModalComponent, DealFormComponent, RouterLink],
  template: `
    <app-modal labelledBy="deal-edit-title" (closed)="close()">
      @if (loaded(); as current) {
        <h2 id="deal-edit-title">Deal #{{ current.deal.id }}</h2>
        <div>
          <button type="button" (click)="remove(current.deal)">Delete</button>
          <a [routerLink]="['/deals', current.deal.id, 'show']">Back to deal</a>
        </div>
        <app-deal-form
          [initial]="current.initial"
          (submitted)="save(current.deal.id, $event)"
          (cancelled)="close()"
        />
      }
    </app-modal>
  `,
})
export class DealEditDialogComponent {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly api = inject(DealsApiService);
  private readonly store = inject(DealsBoardStore);
  private readonly toast = inject(ToastService);
  private readonly deleteService = inject(DealDeleteService);

  protected readonly loaded = signal<LoadedDeal | null>(null);
  private requestedId: number | null = null;

  constructor() {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      void this.load(Number(params.get('id')));
    });
  }

  protected close(): void {
    void this.router.navigate(['/deals']);
  }

  protected remove(deal: Deal): void {
    this.deleteService.deleteWithUndo(deal);
  }

  protected async save(id: number, values: DealFormSubmission): Promise<void> {
    try {
      await this.api.update(id, {
        name: values.name,
        description: values.description || null,
        company_id: values.company_id,
        contact_ids: values.contact_ids,
        categories: values.categories,
        amount: values.amount,
        expected_closing_date: values.expected_closing_date || null,
        stage: values.stage,
      });
      this.toast.show('Deal updated');
      await this.router.navigate(['/deals', id, 'show']);
      await this.store.reload();
    } catch (error: unknown) {
      this.toast.show(error instanceof Error ? error.message : 'Unexpected error');
    }
  }

  private async load(id: number): Promise<void> {
    this.requestedId = id;
    this.loaded.set(null);
    try {
      const deal = await this.api.getOne(id);
      const names =
        deal.company_id === null ? new Map<number, string>() : await this.api.companyNames([deal.company_id]);
      if (this.requestedId !== id) return;
      const companyLabel = deal.company_id === null ? null : (names.get(deal.company_id) ?? null);
      this.loaded.set({ deal, initial: toFormValues(deal, companyLabel) });
    } catch (error: unknown) {
      this.toast.show(error instanceof Error ? error.message : 'Unexpected error');
    }
  }
}
