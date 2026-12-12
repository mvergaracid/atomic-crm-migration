import { Injectable, inject } from '@angular/core';
import { AuthService } from '../../core/auth.service';
import { ConfigurationService } from '../../core/configuration.service';
import { DealsApiService } from '../deals-api.service';
import { CompanyResolverService } from './company-resolver.service';
import {
  ImportRow,
  toClosingDate,
  toConfiguredValue,
  toConfiguredValues,
  toInteger,
  toText,
} from './parse-cell';

/** A CSV row with the values needed before its deal can be created. */
interface StagedRow {
  row: ImportRow;
  companyName: string | undefined;
  stage: string | undefined;
}

/**
 * Creates the deals of one CSV batch. The stage falls back to the first configured one; the
 * company is matched or created by name; each new deal is appended below the deals already in
 * its stage, keeping the CSV order. Deals belong to the importing user, have no contacts, and
 * share one creation and update time per batch.
 */
@Injectable({ providedIn: 'root' })
export class DealImportService {
  private readonly api = inject(DealsApiService);
  private readonly auth = inject(AuthService);
  private readonly configuration = inject(ConfigurationService);
  private readonly companies = inject(CompanyResolverService);

  /** Returns how many deals were created. A row the database refuses counts as a failure. */
  async importBatch(batch: readonly ImportRow[]): Promise<number> {
    const identity = this.auth.identity();
    if (!identity) throw new Error('Not signed in');
    const stages = this.configuration.dealStages();
    const categories = this.configuration.dealCategories();

    const rows: StagedRow[] = batch.map((row) => ({
      row,
      companyName: toText(row['company']),
      stage: toConfiguredValue(row['stage'], stages) ?? stages[0]?.value,
    }));

    const [companies, indexes] = await Promise.all([
      this.companies.resolve(
        rows.flatMap(({ companyName }) => (companyName === undefined ? [] : [companyName])),
      ),
      this.appendedIndexes(rows),
    ]);

    const now = new Date().toISOString();
    const results = await Promise.allSettled(
      rows.map(({ row, companyName, stage }) =>
        this.api.create({
          name: toText(row['name']),
          company_id: companyName ? companies.get(companyName)?.id : undefined,
          contact_ids: [],
          categories: toConfiguredValues(row['categories'], categories),
          stage,
          description: toText(row['description']),
          amount: toInteger(row['amount']),
          expected_closing_date: toClosingDate(row['expected_closing_date']),
          sales_id: identity.id,
          index: indexes.get(row) ?? 0,
          created_at: now,
          updated_at: now,
        }),
      ),
    );
    return results.filter((result) => result.status === 'fulfilled').length;
  }

  /**
   * One index per row, appended after the highest index of its stage in the database, in CSV
   * order. Reads the highest index with the board's ordering, so a NULL index never counts as the
   * highest (R-DEALS-82, as the React importer does).
   */
  private async appendedIndexes(rows: readonly StagedRow[]): Promise<Map<ImportRow, number>> {
    const stages = [
      ...new Set(rows.flatMap(({ stage }) => (stage === undefined ? [] : [stage]))),
    ];
    const lastIndexes = await Promise.all(
      stages.map(async (stage) => [stage, await this.api.lastIndexOf(stage)] as const),
    );
    const firstIndexByStage = new Map(lastIndexes.map(([stage, last]) => [stage, last + 1]));

    const positionByStage = new Map<string, number>();
    const indexes = new Map<ImportRow, number>();
    for (const { row, stage } of rows) {
      if (stage === undefined) continue;
      const position = positionByStage.get(stage) ?? 0;
      positionByStage.set(stage, position + 1);
      indexes.set(row, (firstIndexByStage.get(stage) ?? 0) + position);
    }
    return indexes;
  }
}
