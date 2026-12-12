import { Injectable, inject, signal } from '@angular/core';
import * as Papa from 'papaparse';
import { ToastService } from '../../core/toast.service';
import { DealsBoardStore } from '../deals-board.store';
import { DealImportService } from './deal-import.service';
import { ImportRow } from './parse-cell';

const BATCH_SIZE = 10;
const COMPLETE_MESSAGE_MS = 10000;
const PARSE_FAILED_MESSAGE =
  'Failed to import this file, please make sure you provided a valid CSV file.';

/** Blocks closing the tab while an import runs, as the React importer does. */
function warnBeforeUnload(event: BeforeUnloadEvent): void {
  event.preventDefault();
}

/**
 * Parses a CSV file and imports its rows in sequential batches of 10. Rows the database refuses
 * are counted as errors, and the final message reports the totals.
 */
@Injectable({ providedIn: 'root' })
export class CsvImportRunnerService {
  private readonly dealImport = inject(DealImportService);
  private readonly store = inject(DealsBoardStore);
  private readonly toast = inject(ToastService);

  readonly isImporting = signal(false);

  run(file: File): void {
    this.isImporting.set(true);
    window.addEventListener('beforeunload', warnBeforeUnload);
    Papa.parse<ImportRow>(file, {
      header: true,
      skipEmptyLines: true,
      dynamicTyping: true,
      complete: (results) => {
        void this.importRows(results.data, results.errors.length);
      },
      error: () => {
        this.finish();
        this.toast.show(PARSE_FAILED_MESSAGE);
      },
    });
  }

  private async importRows(rows: ImportRow[], parseErrorCount: number): Promise<void> {
    let importCount = 0;
    let errorCount = parseErrorCount;
    try {
      for (let start = 0; start < rows.length; start += BATCH_SIZE) {
        const batch = rows.slice(start, start + BATCH_SIZE);
        try {
          const created = await this.dealImport.importBatch(batch);
          importCount += created;
          errorCount += batch.length - created;
        } catch {
          errorCount += batch.length;
        }
      }
      this.toast.show(
        `Import complete. Imported ${importCount} records, with ${errorCount} errors`,
        { durationMs: COMPLETE_MESSAGE_MS },
      );
      await this.reloadBoard();
    } finally {
      this.finish();
    }
  }

  private async reloadBoard(): Promise<void> {
    try {
      await this.store.reload();
    } catch (error: unknown) {
      this.toast.show(error instanceof Error ? error.message : 'Unexpected error');
    }
  }

  private finish(): void {
    this.isImporting.set(false);
    window.removeEventListener('beforeunload', warnBeforeUnload);
  }
}
