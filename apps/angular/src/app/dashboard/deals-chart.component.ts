import { Component, computed, inject, signal } from '@angular/core';
import { ConfigurationService } from '../core/configuration.service';
import { SupabaseService } from '../core/supabase.service';
import { Deal } from '../deals/deal.model';
import { findDealLabel } from '../deals/deal-utils';
import { CHART_CUTOFF, ChartMonth, buildChartMonths, buildChartRange } from './deals-chart-data';

const WIDTH = 600;
const HEIGHT = 400;
const MARGIN_TOP = 30;
const MARGIN_BOTTOM = 30;
const MARGIN_RIGHT = 50;
const PLOT_WIDTH = WIDTH - MARGIN_RIGHT;
const PLOT_HEIGHT = HEIGHT - MARGIN_TOP - MARGIN_BOTTOM;
const BAND_PADDING = 0.3;
const SCALE_HEADROOM = 1.2;
const DEFAULT_LOCALE = 'en-US';

const COLORS = { won: '#61cdbb', pending: '#97e3d5', lost: '#e25c3b' } as const;

type SeriesKey = keyof typeof COLORS;

interface ChartBar {
  key: string;
  month: string;
  series: SeriesKey;
  value: number;
  x: number;
  y: number;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
}

interface ChartTooltip {
  month: string;
  sign: string;
  formatted: string;
  left: number;
  top: number;
}

/** Revenue chart of the dashboard: won, pending and lost amounts per month (React DealsChart). */
@Component({
  selector: 'app-deals-chart',
  template: `
    @if (months(); as list) {
      <div class="deals-chart">
        <h2>Upcoming Deal Revenue</h2>
        <div class="chart-area">
          <svg [attr.viewBox]="viewBox" class="chart-svg">
            @if (baseline(); as y0) {
              <line x1="0" x2="${WIDTH}" [attr.y1]="y0" [attr.y2]="y0" stroke="#f47560" stroke-width="1" />
              <text x="4" [attr.y]="y0 - 6" [attr.fill]="colors.won">{{ wonLabel() }}</text>
              <text x="4" [attr.y]="y0 + 14" [attr.fill]="colors.lost">{{ lostLabel() }}</text>
            }
            @for (bar of bars(); track bar.key) {
              <rect
                [attr.x]="bar.x"
                [attr.y]="bar.y"
                [attr.width]="bar.width"
                [attr.height]="bar.height"
                [attr.fill]="colors[bar.series]"
                (mouseenter)="showTooltip(bar)"
                (mouseleave)="hideTooltip()"
              />
            }
            @for (month of list; track $index; let i = $index) {
              <text [attr.x]="monthCenter(i, list.length)" [attr.y]="${HEIGHT - 8}" text-anchor="middle">{{ month.date }}</text>
            }
          </svg>
          @if (tooltip(); as shown) {
            <div class="chart-tooltip" [style.left.%]="shown.left" [style.top.%]="shown.top">
              <strong>{{ shown.month }}: </strong>&nbsp;{{ shown.sign }}{{ shown.formatted }}
            </div>
          }
        </div>
      </div>
    }
  `,
  styles: `
    .deals-chart { display: flex; flex-direction: column; gap: 0.75rem; }
    .chart-area { position: relative; height: 400px; }
    .chart-svg { width: 100%; height: 100%; }
    .chart-svg text { font-size: 12px; }
    .chart-tooltip {
      position: absolute;
      transform: translate(-50%, -120%);
      pointer-events: none;
      background: var(--secondary, #f1f5f9);
      border-radius: 0.375rem;
      padding: 0.5rem;
      white-space: nowrap;
    }
  `,
})
export class DealsChartComponent {
  private readonly supabase = inject(SupabaseService);
  private readonly configuration = inject(ConfigurationService);

  protected readonly colors = COLORS;
  protected readonly viewBox = `0 0 ${WIDTH} ${HEIGHT}`;
  protected readonly tooltip = signal<ChartTooltip | null>(null);

  /** null while loading (or when the load failed): nothing is drawn. */
  private readonly deals = signal<Deal[] | null>(null);

  protected readonly months = computed<ChartMonth[] | null>(() => {
    const deals = this.deals();
    return deals === null ? null : buildChartMonths(deals);
  });

  protected readonly wonLabel = computed(
    () => findDealLabel(this.configuration.dealStages(), 'won') ?? 'Won',
  );
  protected readonly lostLabel = computed(
    () => findDealLabel(this.configuration.dealStages(), 'lost') ?? 'Lost',
  );

  private readonly scale = computed(() => {
    const list = this.months() ?? [];
    const range = buildChartRange(list);
    const domainMin = range.min * SCALE_HEADROOM;
    const domainMax = range.max * SCALE_HEADROOM;
    const span = domainMax - domainMin;
    // A non-finite range (a NaN pending amount) draws no bars at all, as the React chart does.
    const drawable = Number.isFinite(domainMin) && Number.isFinite(domainMax) && span > 0;
    const toY = (value: number): number =>
      MARGIN_TOP + ((domainMax - value) / span) * PLOT_HEIGHT;
    return { drawable, toY };
  });

  protected readonly baseline = computed<number | null>(() => {
    const { drawable, toY } = this.scale();
    return drawable ? toY(0) : null;
  });

  protected readonly bars = computed<ChartBar[]>(() => {
    const { drawable, toY } = this.scale();
    if (!drawable) return [];
    const list = this.months() ?? [];
    const bandWidth = PLOT_WIDTH / list.length;
    const barWidth = bandWidth * (1 - BAND_PADDING);

    return list.flatMap((month, index) => {
      const x = index * bandWidth + (bandWidth * BAND_PADDING) / 2;
      const segments: { series: SeriesKey; from: number; to: number }[] = [
        { series: 'won', from: 0, to: month.won },
        { series: 'pending', from: month.won, to: month.won + month.pending },
        { series: 'lost', from: 0, to: month.lost },
      ];
      return segments
        .filter(({ from, to }) => Number.isFinite(to - from) && to - from !== 0)
        .map(({ series, from, to }) => {
          const top = Math.min(toY(from), toY(to));
          const height = Math.abs(toY(to) - toY(from));
          return {
            key: `${month.date}-${series}-${index}`,
            month: month.date,
            series,
            value: to - from,
            x,
            y: top,
            width: barWidth,
            height,
            centerX: x + barWidth / 2,
            centerY: top + height / 2,
          };
        });
    });
  });

  constructor() {
    void this.load();
  }

  protected monthCenter(index: number, count: number): number {
    return index * (PLOT_WIDTH / count) + PLOT_WIDTH / count / 2;
  }

  protected showTooltip(bar: ChartBar): void {
    const formatted = bar.value.toLocaleString(navigator.languages[0] ?? DEFAULT_LOCALE, {
      style: 'currency',
      currency: this.configuration.currency(),
    });
    this.tooltip.set({
      month: bar.month,
      sign: bar.value > 0 ? '+' : '',
      formatted,
      left: (bar.centerX / WIDTH) * 100,
      top: (bar.centerY / HEIGHT) * 100,
    });
  }

  protected hideTooltip(): void {
    this.tooltip.set(null);
  }

  /** Deals created in the cut-off window, oldest first, at most 100 (as the React list). */
  private async load(): Promise<void> {
    try {
      const { data, error } = await this.supabase.client
        .from('deals')
        .select('*')
        .gte('created_at', CHART_CUTOFF)
        .order('created_at', { ascending: true })
        .range(0, 99);
      if (error) throw new Error(error.message);
      this.deals.set(data as Deal[]);
    } catch {
      // The chart is decorative: on failure it stays hidden instead of breaking the dashboard.
      this.deals.set(null);
    }
  }
}
