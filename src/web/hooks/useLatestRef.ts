import { useLayoutEffect, useRef } from 'react';

/** A ref that holds the value from the latest committed render, for use in handlers and effects. */
export function useLatestRef<T>(value: T) {
  const ref = useRef(value);
  useLayoutEffect(() => {
    ref.current = value;
  });
  return ref;
}
