import { DEFAULT_TASK_TYPES, TaskType } from './task-types.service';

export interface LabeledValue {
  value: string;
  label: string;
}

export interface NoteStatus extends LabeledValue {
  color: string;
}

export interface AppConfiguration {
  title: string;
  currency: string;
  companySectors: LabeledValue[];
  dealCategories: LabeledValue[];
  dealPipelineStatuses: string[];
  dealStages: LabeledValue[];
  noteStatuses: NoteStatus[];
  taskTypes: TaskType[];
  lightModeLogo?: unknown;
  darkModeLogo?: unknown;
}

export const DEFAULT_DEAL_STAGES: LabeledValue[] = [
  { value: 'opportunity', label: 'Opportunity' },
  { value: 'proposal-sent', label: 'Proposal Sent' },
  { value: 'in-negociation', label: 'In Negotiation' },
  { value: 'won', label: 'Won' },
  { value: 'lost', label: 'Lost' },
  { value: 'delayed', label: 'Delayed' },
];

export const DEFAULT_DEAL_CATEGORIES: LabeledValue[] = [
  { value: 'other', label: 'Other' },
  { value: 'copywriting', label: 'Copywriting' },
  { value: 'print-project', label: 'Print project' },
  { value: 'ui-design', label: 'UI Design' },
  { value: 'website-design', label: 'Website design' },
];

export const DEFAULT_DEAL_PIPELINE_STATUSES: string[] = ['won'];

export const DEFAULT_CURRENCY = 'USD';

export const DEFAULT_TITLE = 'Atomic CRM';

export const DEFAULT_COMPANY_SECTORS: LabeledValue[] = [
  { value: 'communication-services', label: 'Communication Services' },
  { value: 'consumer-discretionary', label: 'Consumer Discretionary' },
  { value: 'consumer-staples', label: 'Consumer Staples' },
  { value: 'energy', label: 'Energy' },
  { value: 'financials', label: 'Financials' },
  { value: 'health-care', label: 'Health Care' },
  { value: 'industrials', label: 'Industrials' },
  { value: 'information-technology', label: 'Information Technology' },
  { value: 'materials', label: 'Materials' },
  { value: 'real-estate', label: 'Real Estate' },
  { value: 'utilities', label: 'Utilities' },
];

export const DEFAULT_NOTE_STATUSES: NoteStatus[] = [
  { value: 'cold', label: 'Cold', color: '#7dbde8' },
  { value: 'warm', label: 'Warm', color: '#e8cb7d' },
  { value: 'hot', label: 'Hot', color: '#e88b7d' },
  { value: 'in-contract', label: 'In Contract', color: '#a4e87d' },
];

export const DEFAULT_CONFIGURATION: AppConfiguration = {
  title: DEFAULT_TITLE,
  currency: DEFAULT_CURRENCY,
  companySectors: DEFAULT_COMPANY_SECTORS,
  dealCategories: DEFAULT_DEAL_CATEGORIES,
  dealPipelineStatuses: DEFAULT_DEAL_PIPELINE_STATUSES,
  dealStages: DEFAULT_DEAL_STAGES,
  noteStatuses: DEFAULT_NOTE_STATUSES,
  taskTypes: DEFAULT_TASK_TYPES,
};
