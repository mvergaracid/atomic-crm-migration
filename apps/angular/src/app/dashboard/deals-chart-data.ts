import { format, startOfMonth } from 'date-fns';
import { Deal } from '../deals/deal.model';

/**
 * Cut-off of the revenue chart: six months back from the moment the module loads
 * (React calls it threeMonthsAgo, but the window is six months).
 */
export const CHART_CUTOFF = new Date(new Date().setMonth(new Date().getMonth() - 6)).toISOString();

/** Pending weight by stage. A stage missing here makes its pending amount NaN, as in React. */
const PENDING_WEIGHT: Readonly<Partial<Record<string, number>>> = {
  opportunity: 0.2,
  'proposal-sent': 0.5,
  'in-negociation': 0.8,
  delayed: 0.3,
};

export interface ChartMonth {
  date: string;
  won: number;
  pending: number;
  lost: number;
}

export interface ChartRange {
  min: number;
  max: number;
}

function sumAmounts(deals: Deal[], weight: (deal: Deal) => number): number {
  return deals.reduce((total, deal) => total + (deal.amount ?? 0) * weight(deal), 0);
}

/** Groups deals by the month of created_at, in order of arrival, with won/pending/lost totals. */
export function buildChartMonths(deals: Deal[]): ChartMonth[] {
  const byMonth = new Map<string, Deal[]>();
  for (const deal of deals) {
    const month = startOfMonth(new Date(deal.created_at)).toISOString();
    byMonth.set(month, [...(byMonth.get(month) ?? []), deal]);
  }

  return [...byMonth].map(([month, monthDeals]) => {
    const won = monthDeals.filter((deal) => deal.stage === 'won');
    const lost = monthDeals.filter((deal) => deal.stage === 'lost');
    const open = monthDeals.filter((deal) => deal.stage !== 'won' && deal.stage !== 'lost');
    return {
      date: format(new Date(month), 'MMM'),
      won: sumAmounts(won, () => 1),
      pending: sumAmounts(open, (deal) => PENDING_WEIGHT[deal.stage] ?? Number.NaN),
      lost: 0 - sumAmounts(lost, () => 1),
    };
  });
}

/** Lowest and highest stacked value over all months, including the zero baseline. */
export function buildChartRange(months: ChartMonth[]): ChartRange {
  return months.reduce<ChartRange>(
    (range, month) => ({
      min: Math.min(range.min, month.lost),
      max: Math.max(range.max, month.won + month.pending),
    }),
    { min: 0, max: 0 },
  );
}
