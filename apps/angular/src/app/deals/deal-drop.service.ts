import { Injectable, inject, signal } from '@angular/core';
import { ConfigurationService } from '../core/configuration.service';
import { ToastService } from '../core/toast.service';
import { Deal } from './deal.model';
import { DealsApiService } from './deals-api.service';
import { DealsBoardStore } from './deals-board.store';
import { DealPosition, isNoopDrop, localMove, planDealMove } from './deal-reorder';

/** Keyboard drag in progress. Positions are visual (column key and position in the column). */
export interface DragState {
  dealId: number;
  sourceStage: string;
  sourceIndex: number;
  destStage: string;
  destIndex: number;
}

/** The card that has keyboard focus, as the card reports it. */
export interface DragHandle {
  dealId: number;
  stage: string;
  index: number;
}

const DRAG_KEYS = ['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Escape'];
const STAGE_LIMIT = 100;

/**
 * Moves deals on the board: the keyboard drag (Space to lift and drop, arrows to move, Escape
 * to cancel) and the drop that both the keyboard and the pointer drag end with. The board
 * registers how to read its current columns, so the keyboard handler always sees them.
 */
@Injectable({ providedIn: 'root' })
export class DealDropService {
  private readonly api = inject(DealsApiService);
  private readonly store = inject(DealsBoardStore);
  private readonly configuration = inject(ConfigurationService);
  private readonly toast = inject(ToastService);

  /** Keyboard drag state; the board reads it to draw the drop indicator. */
  readonly drag = signal<DragState | null>(null);

  private columnsSource: () => Record<string, Deal[]> = () => ({});
  private clickSuppressed = false;

  registerColumns(source: () => Record<string, Deal[]>): void {
    this.columnsSource = source;
  }

  columns(): Record<string, Deal[]> {
    return this.columnsSource();
  }

  /** Handles a key pressed on a focused, draggable card. Synchronous and cheap by design. */
  handleKey(event: KeyboardEvent, handle: DragHandle): void {
    if (event.key === ' ') {
      event.preventDefault();
      this.toggleLift(handle);
      return;
    }
    const current = this.drag();
    if (!current || current.dealId !== handle.dealId || !DRAG_KEYS.includes(event.key)) return;
    event.preventDefault();
    if (event.key === 'Escape') {
      this.drag.set(null);
      return;
    }
    this.drag.set(this.moveDrag(current, event.key));
  }

  /** Cancels a keyboard drag when its card loses focus. */
  cancelDrag(dealId: number): void {
    if (this.drag()?.dealId === dealId) this.drag.set(null);
  }

  /** Called when a pointer drag ends, so the click that follows it does not open the deal. */
  markPointerDragEnded(): void {
    this.clickSuppressed = true;
    setTimeout(() => {
      this.clickSuppressed = false;
    }, 0);
  }

  isClickSuppressed(): boolean {
    return this.clickSuppressed;
  }

  /**
   * Saves a move. Reads the columns BEFORE the optimistic local move, then sends the PATCHes
   * computed from the stage lists (no list filters, archived included, max 100 per stage).
   */
  async drop(
    columns: Record<string, Deal[]>,
    source: DealPosition,
    destination: DealPosition | null,
  ): Promise<void> {
    if (destination === null || isNoopDrop(source, destination)) return;

    const sourceDeal = (columns[source.stage] ?? [])[source.index] as Deal | undefined;
    if (!sourceDeal) return;
    const destinationRecord = (columns[destination.stage] ?? [])[destination.index] as
      | Deal
      | undefined;
    const destinationPosition = {
      stage: destinationRecord?.stage ?? destination.stage,
      index: destinationRecord ? (destinationRecord.index ?? undefined) : undefined,
    };

    this.store.localColumns.set(
      localMove(columns, sourceDeal, source, {
        stage: destination.stage,
        index: destination.index,
      }),
    );

    try {
      const patches = await this.planPatches(sourceDeal, destinationPosition);
      await Promise.all(patches.map((item) => this.api.update(item.id, item.patch)));
    } catch (error: unknown) {
      this.toast.show(error instanceof Error ? error.message : 'Unexpected error');
    } finally {
      await this.store.reload().catch((error: unknown) => {
        this.toast.show(error instanceof Error ? error.message : 'Unexpected error');
      });
    }
  }

  private async planPatches(
    sourceDeal: Deal,
    destination: { stage: string; index: number | undefined },
  ) {
    if (sourceDeal.stage === destination.stage) {
      const list = await this.api.stageDeals(sourceDeal.stage, STAGE_LIMIT);
      return planDealMove(sourceDeal, destination, list, list);
    }
    const [sourceList, destinationList] = await Promise.all([
      this.api.stageDeals(sourceDeal.stage, STAGE_LIMIT),
      this.api.stageDeals(destination.stage, STAGE_LIMIT),
    ]);
    return planDealMove(sourceDeal, destination, sourceList, destinationList);
  }

  /** Space: lifts the focused card, or drops it when a keyboard drag is in progress. */
  private toggleLift(handle: DragHandle): void {
    const current = this.drag();
    if (!current) {
      this.drag.set({
        dealId: handle.dealId,
        sourceStage: handle.stage,
        sourceIndex: handle.index,
        destStage: handle.stage,
        destIndex: handle.index,
      });
      return;
    }
    if (current.dealId !== handle.dealId) return;
    this.drag.set(null);
    void this.drop(
      this.columns(),
      { stage: current.sourceStage, index: current.sourceIndex },
      { stage: current.destStage, index: current.destIndex },
    );
  }

  private moveDrag(current: DragState, key: string): DragState {
    if (key === 'ArrowDown' || key === 'ArrowUp') {
      const step = key === 'ArrowDown' ? 1 : -1;
      const max = this.maxIndex(current, current.destStage);
      return { ...current, destIndex: clamp(current.destIndex + step, 0, max) };
    }
    const stages = this.configuration.dealStages().map((stage) => stage.value);
    const step = key === 'ArrowRight' ? 1 : -1;
    const next = stages.indexOf(current.destStage) + step;
    if (next < 0 || next >= stages.length) return current;
    const nextStage = stages[next];
    return {
      ...current,
      destStage: nextStage,
      destIndex: Math.min(current.destIndex, this.maxIndex(current, nextStage)),
    };
  }

  /** Last reachable position: inside the source column it excludes nothing; elsewhere it is "after the last card". */
  private maxIndex(current: DragState, stage: string): number {
    const length = (this.columns()[stage] ?? []).length;
    return stage === current.sourceStage ? Math.max(length - 1, 0) : length;
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}
