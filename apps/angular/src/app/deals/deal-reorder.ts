import { Deal } from './deal.model';

/** One PATCH to send: the deal id and the fields to update. */
export interface DealPatch {
  id: number;
  patch: { index: number; stage?: string; archived_at?: null };
}

/** Saved position of a deal: its stage and its index (not its visual position). */
export interface DealPosition {
  stage: string;
  index: number;
}

/**
 * Patches for dragging `source` to `destination`, a port of React's updateDealStage.
 * `destination.index` is the saved index of the record under the drop position, or
 * undefined when dropped after the last visible deal. Same-column moves pass the same
 * list twice. Lists come from stageDeals(stage, 100), so deals outside them are untouched.
 */
export function planDealMove(
  source: Deal,
  destination: { stage: string; index: number | undefined },
  sourceStageDeals: Deal[],
  destinationStageDeals: Deal[],
): DealPatch[] {
  if (source.stage === destination.stage) {
    return planSameColumnMove(source, destination.index, sourceStageDeals);
  }
  return planCrossColumnMove(source, destination, sourceStageDeals, destinationStageDeals);
}

function planSameColumnMove(
  source: Deal,
  destinationIndexOrUndefined: number | undefined,
  columnDeals: Deal[],
): DealPatch[] {
  const destinationIndex = destinationIndexOrUndefined ?? columnDeals.length + 1;
  const sourceIndex = Number(source.index);

  if (sourceIndex > destinationIndex) {
    const shifted = columnDeals
      .filter((deal) => Number(deal.index) >= destinationIndex && Number(deal.index) < sourceIndex)
      .map((deal) => ({ id: deal.id, patch: { index: Number(deal.index) + 1 } }));
    return [...shifted, { id: source.id, patch: { index: destinationIndex } }];
  }

  const shifted = columnDeals
    .filter((deal) => Number(deal.index) <= destinationIndex && Number(deal.index) > sourceIndex)
    .map((deal) => ({ id: deal.id, patch: { index: Number(deal.index) - 1 } }));
  return [...shifted, { id: source.id, patch: { index: destinationIndex } }];
}

function planCrossColumnMove(
  source: Deal,
  destination: { stage: string; index: number | undefined },
  sourceStageDeals: Deal[],
  destinationStageDeals: Deal[],
): DealPatch[] {
  const destinationIndex = destination.index ?? destinationStageDeals.length + 1;
  const sourceIndex = Number(source.index);

  const closedGap = sourceStageDeals
    .filter((deal) => Number(deal.index) > sourceIndex)
    .map((deal) => ({ id: deal.id, patch: { index: Number(deal.index) - 1 } }));
  const opened = destinationStageDeals
    .filter((deal) => Number(deal.index) >= destinationIndex)
    .map((deal) => ({ id: deal.id, patch: { index: Number(deal.index) + 1 } }));
  const moved = {
    id: source.id,
    patch: { index: destinationIndex, stage: destination.stage },
  };
  return [...closedGap, ...opened, moved];
}

/** True when a drop has no destination or lands on the card's own position. */
export function isNoopDrop(source: DealPosition, destination: DealPosition | null): boolean {
  if (destination === null) return true;
  return source.stage === destination.stage && source.index === destination.index;
}

/**
 * Optimistic local move: removes the deal from its column at `from.index` and inserts it at
 * `to.index`. Returns new arrays and never mutates the input.
 */
export function localMove(
  columns: Record<string, Deal[]>,
  sourceDeal: Deal,
  from: DealPosition,
  to: DealPosition,
): Record<string, Deal[]> {
  const sourceColumn = (columns[from.stage] ?? []).filter((_, i) => i !== from.index);
  const targetBase = from.stage === to.stage ? sourceColumn : (columns[to.stage] ?? []);
  const targetColumn = [
    ...targetBase.slice(0, to.index),
    sourceDeal,
    ...targetBase.slice(to.index),
  ];

  const next = { ...columns, [from.stage]: sourceColumn };
  next[to.stage] = targetColumn;
  return next;
}

/** Shifts the other deals of the created deal's stage (among the loaded ones) down by one. */
export function planCreateShift(created: Deal, loadedDeals: Deal[]): DealPatch[] {
  return loadedDeals
    .filter((deal) => deal.stage === created.stage && deal.id !== created.id)
    .map((deal) => ({ id: deal.id, patch: { index: Number(deal.index) + 1 } }));
}

/**
 * Unarchive: the deal goes to index 0 with archived_at cleared; the others are renumbered
 * from their position in the stage list (leaving a gap where the deal was).
 */
export function planUnarchive(deal: Deal, stageDeals: Deal[]): DealPatch[] {
  return stageDeals.map((stageDeal, position) =>
    stageDeal.id === deal.id
      ? { id: stageDeal.id, patch: { index: 0, archived_at: null } }
      : { id: stageDeal.id, patch: { index: position + 1 } },
  );
}
