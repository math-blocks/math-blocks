import * as React from 'react';
import type { ScrollViewInstance } from 'react-native';

/**
 * How near, in points, to the left or right edge of the part of the math in
 * view a drag has to be to scroll the math.
 */
export const EDGE_ZONE = 32;

/**
 * How fast, in points a second, the math scrolls with the drag right at the
 * edge. It's slower further in.
 */
export const MAX_EDGE_SPEED = 600;

/**
 * How fast to scroll, in points a second, negative to the left, for a drag
 * at `seenX` in the part of the math in view, which is `width` wide. The
 * edge zone is a quarter of the width in a view too narrow for `EDGE_ZONE`.
 */
export const getEdgeSpeed = (seenX: number, width: number): number => {
  const zone = Math.min(EDGE_ZONE, width / 4);
  if (seenX < zone) {
    return -MAX_EDGE_SPEED * Math.min(1, (zone - seenX) / zone);
  }
  if (seenX > width - zone) {
    return MAX_EDGE_SPEED * Math.min(1, (seenX - (width - zone)) / zone);
  }
  return 0;
};

type Point = { readonly x: number; readonly y: number };

/**
 * A drag on the math, as its gesture reports it: where it is, in the view the
 * math is drawn in, and how to move what it drags there.
 */
export type Drag = {
  /**
   * Where the drag is, in the view the math is drawn in: the point it
   * hit-tests, such as the caret a handle drags.
   */
  readonly x: number;
  readonly y: number;
  /**
   * Moves the cursor, or the selection's moving end, to a point in the view.
   * It's called each frame the math scrolls, with the drag's point where the
   * math has scrolled to under it.
   */
  readonly move: (point: Point) => void;
  /** Whether it's a mouse's drag, which gets no loupe. */
  readonly byMouse: boolean;
};

type Options = {
  readonly scrollRef: React.RefObject<ScrollViewInstance | null>;
  /** The ScrollView's offset, which the editor keeps up to date. */
  readonly scrollX: React.RefObject<number>;
  /** How wide the part of the math in view is, once it's known. */
  readonly getViewportWidth: () => number | null;
  /** How wide the view the math is drawn in is. */
  readonly getContentWidth: () => number;
  /** Called after each step of scrolling, with the drag's new point. */
  readonly onScrolled: (point: Point) => void;
};

/**
 * Scrolls the math while a drag holds near its left or right edge, so that
 * a finger held still there still reaches math that's out of view. It
 * scrolls every frame, faster the nearer the drag is to the edge, and moves
 * what the drag drags to where the math has scrolled to under it. It stops at
 * the math's start and end, and as soon as the drag leaves the edge or ends.
 *
 * Returns a function for the gestures to report each move of a drag to, and
 * null when it ends.
 */
export const useEdgeAutoScroll = (
  options: Options,
): ((drag: Drag | null) => void) => {
  const latest = React.useRef(options);
  latest.current = options;
  // The drag, with where it is in the part of the math in view, which stays
  // put while the math scrolls under it.
  const drag = React.useRef<{
    readonly seenX: number;
    readonly y: number;
    readonly move: (point: Point) => void;
  } | null>(null);
  const frame = React.useRef<number | null>(null);
  const lastTime = React.useRef(0);

  const stop = React.useCallback((): void => {
    if (frame.current !== null) {
      cancelAnimationFrame(frame.current);
      frame.current = null;
    }
  }, []);
  React.useEffect(() => stop, [stop]);

  const tick = (): void => {
    frame.current = null;
    const current = drag.current;
    const { scrollRef, scrollX, getViewportWidth, getContentWidth } =
      latest.current;
    const width = getViewportWidth();
    const scroller = scrollRef.current;
    if (!current || width === null || !scroller) {
      return;
    }
    const speed = getEdgeSpeed(current.seenX, width);
    const now = Date.now();
    // A frame's worth at most, so that a slow frame doesn't jump.
    const seconds = Math.min((now - lastTime.current) / 1000, 1 / 30);
    lastTime.current = now;
    const max = Math.max(0, getContentWidth() - width);
    const x = Math.min(Math.max(scrollX.current + speed * seconds, 0), max);
    if (speed === 0 || (x === scrollX.current && (x === 0 || x === max))) {
      // Out of the edge, or at the math's start or end.
      return;
    }
    if (x !== scrollX.current) {
      scrollX.current = x;
      scroller.scrollTo({ x, animated: false });
      const point = { x: current.seenX + x, y: current.y };
      current.move(point);
      latest.current.onScrolled(point);
    }
    frame.current = requestAnimationFrame(tick);
  };

  return (next: Drag | null): void => {
    if (!next) {
      drag.current = null;
      stop();
      return;
    }
    drag.current = {
      seenX: next.x - latest.current.scrollX.current,
      y: next.y,
      move: next.move,
    };
    if (frame.current === null) {
      lastTime.current = Date.now();
      frame.current = requestAnimationFrame(tick);
    }
  };
};
