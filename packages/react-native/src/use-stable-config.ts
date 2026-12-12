import * as React from 'react';

type Config = Readonly<Record<string, unknown>>;

const sameValues = (a: Config, b: Config): boolean => {
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every(
      (key) =>
        key in b &&
        (typeof a[key] === 'function'
          ? typeof b[key] === 'function'
          : Object.is(a[key], b[key])),
    )
  );
};

/**
 * Returns `config` as the same object from render to render, until one of
 * its values other than a function changes. Its functions call the ones in
 * the latest `config`, so they never go stale.
 *
 * A gesture-handler hook, such as `usePanGesture`, sends its config to the
 * native side again whenever it gets a new object, which a config written
 * out in a component is on every render. The editor renders each time a
 * drag moves the cursor or the selection, so each of its gestures would be
 * set up again on every move.
 *
 * @param config The config written out in this render.
 * @returns The stable config.
 */
export const useStableConfig = <T extends Config>(config: T): T => {
  const latest = React.useRef(config);
  latest.current = config;
  const stable = React.useRef<{ readonly from: T; readonly config: T } | null>(
    null,
  );
  if (!stable.current || !sameValues(stable.current.from, config)) {
    const delegated: Record<string, unknown> = { ...config };
    for (const [key, value] of Object.entries(config)) {
      if (typeof value === 'function') {
        delegated[key] = (...args: unknown[]): unknown =>
          (latest.current[key] as (...args: unknown[]) => unknown)(...args);
      }
    }
    stable.current = { from: config, config: delegated as T };
  }
  return stable.current.config;
};
