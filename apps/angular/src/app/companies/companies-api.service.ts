import { Injectable, inject } from '@angular/core';
import { SupabaseService } from '../core/supabase.service';
import { Deal } from '../deals/deal.model';

export interface CompanySummary {
  id: number;
  name: string;
  nb_contacts: number;
  nb_deals: number;
}

/** Company queries needed by the company page (deals tab only). */
@Injectable({ providedIn: 'root' })
export class CompaniesApiService {
  private readonly supabase = inject(SupabaseService);

  async getSummary(id: number): Promise<CompanySummary> {
    const { data, error } = await this.supabase.client
      .from('companies_summary')
      .select('*')
      .eq('id', id)
      .single();
    if (error) throw new Error(error.message);
    return data as CompanySummary;
  }

  /** Deals of the company by name, at most 25 (archived deals included, as React). */
  async dealsOf(companyId: number): Promise<Deal[]> {
    const { data, error } = await this.supabase.client
      .from('deals')
      .select('*')
      .eq('company_id', companyId)
      .order('name', { ascending: true })
      .range(0, 24);
    if (error) throw new Error(error.message);
    return data as Deal[];
  }
}
