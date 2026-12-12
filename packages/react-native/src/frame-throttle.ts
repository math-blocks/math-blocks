import * as React from 'react';

/**
 * Runs a function at most once a frame with the latest argument it's given.
 * See {@link useFrameThrottle}.
 */
export type FrameThrottle<A> = {
  /**
   * Runs the function with `arg` now, if it hasn't run this frame, and
   * otherwise once the frame ends, with the last `arg` given by then.
   */
  readonly run: (arg: A) => void;
  /** Runs the function now with the argument waiting for the frame, if any. */
  readonly flush: () => void;
  /** Drops the argument waiting for the frame, if any. */
  readonly cancel: () => void;
};

export const makeFrameThrottle = <A>(
  fn: (arg: A) => void,
): FrameThrottle<A> => {
  let frame: number | null = null;
  let pending: { readonly arg: A } | null = null;
  const stopFrame = (): void => {
    if (frame !== null) {
      cancelAnimationFrame(frame);
      frame = null;
    }
  };
  const run = (arg: A): void => {
    if (frame !== null) {
      pending = { arg };
      return;
    }
    fn(arg);
    frame = requestAnimationFrame(() => {
      frame = null;
      const next = pending;
      pending = null;
      if (next) {
        run(next.arg);
      }
    });
  };
  return {
    run,
    flush: () => {
      const next = pending;
      pending = null;
      stopFrame();
      if (next) {
        fn(next.arg);
      }
    },
    cancel: () => {
      pending = null;
      stopFrame();
    },
  };
};

/**
 * Returns a {@link FrameThrottle} of `fn`, which calls the latest `fn`.
 *
 * A drag's moves can come faster than the editor can lay out and draw its
 * math, as on a phone whose screen reports touches 120 times a second, or
 * when the JavaScript thread falls behind and the moves queue up. Each move
 * of the cursor or a selection's end renders the editor, so only the latest
 * move in a frame is acted on: the first at once, and the last when the
 * frame ends.
 */
export const useFrameThrottle = <A>(fn: (arg: A) => void): FrameThrottle<A> => {
  const latest = React.useRef(fn);
  latest.current = fn;
  const [throttle] = React.useState(() =>
    makeFrameThrottle((arg: A) => latest.current(arg)),
  );
  React.useEffect(() => throttle.cancel, [throttle]);
  return throttle;
};
