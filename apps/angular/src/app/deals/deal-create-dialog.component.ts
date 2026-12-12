import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../core/auth.service';
import { ToastService } from '../core/toast.service';
import { ModalComponent } from '../shared/modal.component';
import { DealFormComponent, DealFormSubmission, DealFormValues } from './deal-form.component';
import { DealsApiService } from './deals-api.service';
import { DealsBoardStore } from './deals-board.store';
import { planCreateShift } from './deal-reorder';

/**
 * Create-deal dialog, a child route of /deals. The new deal is always assigned to the signed-in
 * salesperson and placed at index 0; the deals already loaded in the list move down one.
 */
@Component({
  selector: 'app-deal-create-dialog',
  imports: [ModalComponent, DealFormComponent],
  template: `
    <app-modal labelledBy="deal-create-title" (closed)="close()">
      <h2 id="deal-create-title">Create Deal</h2>
      <app-deal-form [initial]="initial" (submitted)="create($event)" (cancelled)="close()" />
    </app-modal>
  `,
})
export class DealCreateDialogComponent {
  private readonly router = inject(Router);
  private readonly api = inject(DealsApiService);
  private readonly store = inject(DealsBoardStore);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);

  protected readonly initial: DealFormValues = {
    name: '',
    description: '',
    company_id: null,
    companyLabel: null,
    contact_ids: [],
    categories: [],
    amount: 0,
    expected_closing_date: '',
    stage: 'opportunity',
  };

  protected close(): void {
    void this.router.navigate(['/deals']);
  }

  protected async create(values: DealFormSubmission): Promise<void> {
    try {
      const identity = this.auth.identity();
      if (!identity) throw new Error('Not signed in');

      const created = await this.api.create({
        name: values.name,
        description: values.description || null,
        company_id: values.company_id,
        contact_ids: values.contact_ids,
        categories: values.categories,
        amount: values.amount,
        expected_closing_date: values.expected_closing_date || null,
        stage: values.stage,
        sales_id: identity.id,
        index: 0,
      });

      const loaded = this.store.deals();
      if (loaded) {
        const patches = planCreateShift(created, loaded);
        await Promise.all(patches.map((item) => this.api.update(item.id, item.patch)));
      }

      await this.router.navigate(['/deals']);
      await this.store.reload();
    } catch (error: unknown) {
      this.toast.show(error instanceof Error ? error.message : 'Unexpected error');
    }
  }
}
