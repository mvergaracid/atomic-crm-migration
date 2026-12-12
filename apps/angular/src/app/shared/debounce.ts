import { DestroyRef, inject } from '@angular/core';

export const SEARCH_DEBOUNCE_MS = 300;

export interface Debounced<TArg> {
  call(arg: TArg): void;
}

/**
 * Returns a debounced caller bound to the injection context it is created in.
 * The pending call is cancelled when that context is destroyed.
 */
export function createDebounced<TArg>(
  fn: (arg: TArg) => void,
  delayMs: number = SEARCH_DEBOUNCE_MS,
): Debounced<TArg> {
  const destroyRef = inject(DestroyRef);
  let timer: ReturnType<typeof setTimeout> | undefined;

  destroyRef.onDestroy(() => clearTimeout(timer));

  return {
    call(arg: TArg): void {
      clearTimeout(timer);
      timer = setTimeout(() => fn(arg), delayMs);
    },
  };
}
