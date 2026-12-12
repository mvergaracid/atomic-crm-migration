export interface Deal {
  id: number;
  name: string;
  company_id: number | null;
  contact_ids: number[] | null;
  categories: string[] | null;
  stage: string;
  description: string | null;
  amount: number | null;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
  expected_closing_date: string | null;
  sales_id: number | null;
  index: number | null;
}

export interface DealAttachment {
  src: string;
  title: string;
  path?: string;
  type?: string;
}

export interface DealNote {
  id: number;
  deal_id: number;
  type: string | null;
  text: string | null;
  date: string | null;
  sales_id: number | null;
  attachments: DealAttachment[] | null;
}

/** Board/list filters; a key is present only when it has a value. */
export interface DealListFilters {
  q?: string;
  company_id?: number;
  categories?: string[];
  sales_id?: number;
}
