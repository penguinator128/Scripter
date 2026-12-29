import { useDeferredValue, useSyncExternalStore } from 'react';

/** Something the window can watch and redraw from. */
export class Store<Value> {
  #value: Value;
  readonly #listeners = new Set<() => void>();

  constructor(value: Value) {
    this.#value = value;
  }

  get value(): Value {
    return this.#value;
  }

  set(value: Value): void {
    if (Object.is(value, this.#value)) return;
    this.#value = value;
    for (const listener of [...this.#listeners]) listener();
  }

  watch = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };
}

export function useStore<Value>(store: Store<Value>): Value {
  return useSyncExternalStore(store.watch, () => store.value);
}

/** One part of what's in a store, so nothing's drawn again when it's another part that changes. */
export const usePart = <Value, Part>(store: Store<Value>, pick: (value: Value) => Part): Part =>
  useSyncExternalStore(store.watch, () => pick(store.value));

/** The same as `useStore`, for something that takes a moment to work out or draw. Whatever you do next goes first. */
export const useLater = <Value>(store: Store<Value>): Value => useDeferredValue(useStore(store));
