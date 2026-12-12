import { Component, inject, signal } from '@angular/core';
import { DomSanitizer, SafeUrl } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { ModalComponent } from '../../shared/modal.component';
import { DEALS_SAMPLE_CSV } from './deals-sample';
import { CsvImportRunnerService } from './csv-import-runner.service';

/**
 * Import dialog, a child route of /deals ('import'). Starting the import closes the dialog and runs
 * the import in the background; the result is reported by a toast.
 */
@Component({
  selector: 'app-deal-import-dialog',
  imports: [ModalComponent],
  template: `
    <app-modal labelledBy="deal-import-title" (closed)="close()">
      <h2 id="deal-import-title">Import deals</h2>
      <p>Here is a sample CSV file you can use as a template</p>
      <p>
        <a [href]="sampleUrl" download="crm_deals_sample.csv">Download CSV sample</a>
      </p>
      <label for="deal-import-file">CSV File</label>
      <input
        id="deal-import-file"
        type="file"
        accept=".csv,text/csv"
        (change)="selectFile($event)"
      />
      <div>
        <button type="button" [disabled]="!file()" (click)="start()">Start import</button>
      </div>
    </app-modal>
  `,
})
export class DealImportDialogComponent {
  private readonly router = inject(Router);
  private readonly runner = inject(CsvImportRunnerService);

  /** Constant data URL of the sample CSV; built here, never from user input. */
  protected readonly sampleUrl: SafeUrl = inject(DomSanitizer).bypassSecurityTrustUrl(
    `data:text/csv;name=crm_deals_sample.csv;charset=utf-8,${encodeURIComponent(DEALS_SAMPLE_CSV)}`,
  );
  protected readonly file = signal<File | null>(null);

  protected selectFile(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.file.set(input.files?.[0] ?? null);
  }

  protected start(): void {
    const file = this.file();
    if (!file) return;
    void this.router.navigate(['/deals']);
    this.runner.run(file);
  }

  protected close(): void {
    void this.router.navigate(['/deals']);
  }
}
