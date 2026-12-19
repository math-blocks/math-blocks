import * as React from 'react';

import * as Typesetter from '@math-blocks/typesetter';

import { clampToScene } from './use-mouse-selection';
import type { SelectionAction } from './use-mouse-selection';

/**
 * How long, in milliseconds, a touch or pen has to stay still on the math
 * before a drag selects. It's the same as `@math-blocks/react-native`'s, and
 * about as long as a browser waits before it selects a word of text.
 */
export const LONG_PRESS_MS = 500;

/**
 * How far, in pixels, a touch can move before the long press and still count
 * as staying still. A touch that moves further is a swipe, which the browser
 * scrolls with.
 */
export const LONG_PRESS_SLOP = 10;

/**
 * How soon, in milliseconds, a second tap has to follow the first to make a
 * double tap. The same as `@math-blocks/react-native`'s.
 */
export const DOUBLE_TAP_MS = 300;

/**
 * How close, in pixels, a second tap has to be to the first to make a double
 * tap. The same as `@math-blocks/react-native`'s.
 */
export const DOUBLE_TAP_SLOP = 40;

/**
 * How near, in pixels, a touch has to go down to the caret of a focused
 * editor to grab it, so that a drag moves the cursor straight away rather
 * than scrolling. The same as `@math-blocks/react-native`'s.
 */
export const CARET_SLOP = 22;

export type Point = { readonly x: number; readonly y: number };

// The press being tracked: a touch or pen that went down on the math and
// hasn't come up.
type Press = {
  readonly pointerId: number;
  readonly start: Point;
  // The long press timer, until it fires or the press ends.
  timer: ReturnType<typeof setTimeout> | undefined;
  // Whether the long press happened, so that moves select.
  selecting: boolean;
  // Where the middle of the caret was, if the press went down on it, so that
  // a drag moves the cursor.
  readonly caret: Point | null;
  // Whether a press on the caret has moved far enough to be a drag of the
  // cursor, rather than a tap or a long press.
  movingCursor: boolean;
};

type Options = {
  // The element the handlers are on. A drag that selects captures the
  // pointer here, and its touch moves are kept from scrolling.
  readonly targetRef: React.RefObject<Element | null>;
  // The SVG the scene is drawn in.
  readonly svgRef: React.RefObject<SVGSVGElement | null>;
  // Returns the scene that's currently drawn.
  readonly getScene: () => Typesetter.SceneGraph.Scene;
  // Receives the actions to apply to the selection.
  readonly dispatch: (action: SelectionAction) => void;
  // Whether touches select at all.
  readonly enabled: boolean;
  // Called when a long press starts a selection, before its first action,
  // e.g. to focus the editor.
  readonly onStart?: () => void;
  // Called after a tap has put the cursor where it was, e.g. to focus the
  // editor. With it, the hook places the cursor for a tap itself, at the
  // nearest place to the finger, rather than leaving the tap to the mouse
  // events the browser sends for it. Without it, a tap is left to them.
  readonly onTap?: () => void;
  // Called on a double tap, e.g. to select all of the math, as a double
  // click does. Not every mobile browser sends a dblclick for a double tap
  // (WebKit doesn't), so it's found here.
  readonly onDoubleTap?: () => void;
  // Whether a touch on the caret grabs it, so that a drag moves the cursor
  // at once, e.g. while the editor has the focus and can be edited. Without
  // it, the caret can't be grabbed.
  readonly canMoveCursor?: () => boolean;
  // Called, in client coordinates, with where the finger puts the cursor or
  // the selection's moving end as it drags them, and with null once the drag
  // ends, e.g. for a loupe to follow it.
  readonly onDrag?: (point: Point | null) => void;
  // Called when a long press and drag has selected, as the finger lifts,
  // e.g. to show handles at the ends of the selection.
  readonly onSelectEnd?: () => void;
};

export type TouchSelectionHandlers = {
  // Whether a touch or pen is selecting: it was held still for a long press
  // and hasn't come up.
  readonly selecting: boolean;
  // Whether a touch or pen is dragging the cursor, having grabbed the caret.
  readonly movingCursor: boolean;
  readonly onPointerDown: (e: React.PointerEvent) => void;
  readonly onPointerMove: (e: React.PointerEvent) => void;
  readonly onPointerUp: (e: React.PointerEvent) => void;
  readonly onPointerCancel: (e: React.PointerEvent) => void;
};

/**
 * Whether a pointer event is a finger's or a pen's, which select with a long
 * press, rather than a mouse's, which selects as soon as it drags.
 */
export const isTouchOrPen = (e: { readonly pointerType: string }): boolean =>
  e.pointerType === 'touch' || e.pointerType === 'pen';

/**
 * Turns a long press and drag with a finger or a pen over typeset math into
 * selection actions, the way a long press selects text on a phone. MathEditor
 * and MathView share it. A mouse is left to `useMouseSelection`.
 *
 * - A touch that stays still for `LONG_PRESS_MS` puts the cursor where it
 *   went down, and a drag after that selects from there, clamped to the math
 *   so that dragging past it selects up to its start or end. The pointer is
 *   captured, so the drag keeps selecting outside the math.
 * - A touch that moves sooner is a swipe. It's left to the browser, which
 *   scrolls the math, or the page, and the selection stays as it was.
 * - With `onTap`, a tap puts the cursor at the nearest place to it, then
 *   calls `onTap`. Without it, a tap is left to the mouse events the browser
 *   sends for it. A double tap calls `onDoubleTap`.
 * - With `canMoveCursor`, a touch on the caret, or within `CARET_SLOP` of
 *   it, grabs it: a drag moves the cursor straight away, as far as the
 *   finger moves, and the page doesn't scroll. A tap there is still a tap,
 *   and a long press still selects.
 * - `onDrag` follows where a drag puts the cursor or the selection's end.
 * - Every place a finger puts the cursor is found with
 *   `hitTestSceneForTouch`, which forgives a finger for being a few pixels
 *   off a small part of the math, such as an exponent.
 *
 * While a press is held, the SVG can't start the browser's own text
 * selection or iOS's callout, and the browser's long-press menu is kept
 * away, so that they don't fight the selection. Once the long press has happened, touch moves
 * are kept from scrolling.
 */
export const useTouchSelection = ({
  targetRef,
  svgRef,
  getScene,
  dispatch,
  enabled,
  onStart,
  onTap,
  onDoubleTap,
  canMoveCursor,
  onDrag,
  onSelectEnd,
}: Options): TouchSelectionHandlers => {
  const [selecting, setSelecting] = React.useState(false);
  const [movingCursor, setMovingCursor] = React.useState(false);
  const press = React.useRef<Press | null>(null);

  // The callbacks read the latest props through a ref, since the long press
  // timer fires after the render that started it.
  const latest = React.useRef({
    getScene,
    dispatch,
    onStart,
    onTap,
    onDoubleTap,
    canMoveCursor,
    onDrag,
    onSelectEnd,
  });
  latest.current = {
    getScene,
    dispatch,
    onStart,
    onTap,
    onDoubleTap,
    canMoveCursor,
    onDrag,
    onSelectEnd,
  };
  // When and where the last tap was, for a double tap.
  const lastTap = React.useRef<{ time: number; at: Point } | null>(null);
  // Whether the touch that's ending was a double tap, whose mouse events
  // mustn't follow it.
  const doubleTapped = React.useRef(false);
  // Where a single tap that's ending was, for its touchend to put the cursor
  // there.
  const tapped = React.useRef<Point | null>(null);

  const positionFocus = (point: Point, extend: boolean): void => {
    const svg = svgRef.current;
    if (!svg) {
      return;
    }
    const scene = latest.current.getScene();
    const clamped = clampToScene(svg, scene, {
      clientX: point.x,
      clientY: point.y,
    });
    // A finger can't point as exactly as a mouse, so it gets the nearest
    // place for the cursor rather than only what's under it.
    const bounds = svg.getBoundingClientRect();
    latest.current.dispatch({
      type: 'UpdateSelection',
      intersections: Typesetter.hitTestSceneForTouch(scene, {
        x: clamped.clientX - bounds.left,
        y: clamped.clientY - bounds.top,
      }),
      selecting: extend,
    });
  };

  // Where the middle of the caret is, in client coordinates, if `point` is
  // within CARET_SLOP of it and nothing is selected.
  const caretNear = (point: Point): Point | null => {
    const svg = svgRef.current;
    const scene = latest.current.getScene();
    const { cursor } = scene;
    if (!svg || !cursor || scene.selectionStart) {
      return null;
    }
    const bounds = svg.getBoundingClientRect();
    const offset = Typesetter.SceneGraph.getSceneOffset(scene);
    const left = bounds.left + offset.x + cursor.x;
    const top = bounds.top + offset.y + cursor.y;
    const dx = Math.max(left - point.x, 0, point.x - (left + cursor.width));
    const dy = Math.max(top - point.y, 0, point.y - (top + cursor.height));
    if (Math.hypot(dx, dy) > CARET_SLOP) {
      return null;
    }
    return { x: left + cursor.width / 2, y: top + cursor.height / 2 };
  };

  // For the touchend listener, which is added once.
  const latestPositionFocus = React.useRef(positionFocus);
  latestPositionFocus.current = positionFocus;

  // Keeps the SVG from starting the browser's own text selection, e.g. iOS
  // selecting a word of the page's text near the math, or showing iOS's
  // long-press callout, while a press is held. It's only set then, so that a
  // text selection made some other way can still take in the math (see
  // native-selection.ts).
  const setPressing = (pressing: boolean): void => {
    const style = svgRef.current?.style;
    const value = pressing ? 'none' : '';
    style?.setProperty('-webkit-user-select', value);
    style?.setProperty('user-select', value);
    style?.setProperty('-webkit-touch-callout', value);
  };

  // Ends the press. `tap` says whether the finger lifted, rather than the
  // browser taking it to scroll or a second finger coming down.
  const end = (current: Press, tap = false): void => {
    press.current = null;
    clearTimeout(current.timer);
    setPressing(false);
    if (current.selecting) {
      latest.current.dispatch({ type: 'StopSelecting' });
      setSelecting(false);
      latest.current.onDrag?.(null);
      if (tap) {
        latest.current.onSelectEnd?.();
      }
      return;
    }
    if (current.movingCursor) {
      setMovingCursor(false);
      latest.current.onDrag?.(null);
      lastTap.current = null;
      return;
    }
    if (!tap) {
      lastTap.current = null;
      return;
    }
    // A press that lifts before the long press, without moving away, is a
    // tap.
    const now = Date.now();
    const previous = lastTap.current;
    const { start } = current;
    if (
      previous &&
      now - previous.time <= DOUBLE_TAP_MS &&
      Math.hypot(start.x - previous.at.x, start.y - previous.at.y) <=
        DOUBLE_TAP_SLOP
    ) {
      lastTap.current = null;
      doubleTapped.current = true;
      latest.current.onDoubleTap?.();
    } else {
      lastTap.current = { time: now, at: start };
      tapped.current = start;
    }
  };

  // Ends a press that's still held when the component unmounts, so its timer
  // doesn't fire afterwards.
  React.useEffect(() => () => clearTimeout(press.current?.timer), []);

  // Once a long press has started selecting, the browser mustn't scroll as
  // the touch moves. Only a touchmove listener that isn't passive can stop
  // that; React's are passive.
  React.useEffect(() => {
    const target = targetRef.current;
    if (!target) {
      return;
    }
    // A touch on the caret drags the cursor rather than scrolling. Chrome
    // still scrolls when only the touch's moves are cancelled, so its start
    // is cancelled too. The pointer down that comes before it has started
    // the press.
    const onTouchStart = (e: Event): void => {
      if (press.current?.caret && e.cancelable) {
        e.preventDefault();
      }
    };
    const onTouchMove = (e: Event): void => {
      const current = press.current;
      if ((current?.selecting || current?.caret) && e.cancelable) {
        e.preventDefault();
      }
    };
    // A long press on a touch screen opens the browser's context menu, e.g.
    // on Chrome for Android, which would take the touch away.
    const onContextMenu = (e: Event): void => {
      if (press.current) {
        e.preventDefault();
      }
    };
    // After a tap, the browser sends the mouse events it stands for. After a
    // double tap they'd put the cursor back where the second tap was, undoing
    // onDoubleTap, and with onTap, the hook places the cursor for a tap
    // itself. Cancelling the touch's end keeps the browser from sending them.
    // It comes after the pointer up. A single tap is acted on here rather
    // than on the pointer up, because iOS only opens the keyboard for a
    // focus() during a touch event.
    const onTouchEnd = (e: Event): void => {
      const point = tapped.current;
      tapped.current = null;
      if (doubleTapped.current) {
        doubleTapped.current = false;
      } else if (point && latest.current.onTap) {
        latestPositionFocus.current(point, false);
        latest.current.onTap();
      } else {
        return;
      }
      if (e.cancelable) {
        e.preventDefault();
      }
    };
    target.addEventListener('touchstart', onTouchStart, { passive: false });
    target.addEventListener('touchmove', onTouchMove, { passive: false });
    target.addEventListener('touchend', onTouchEnd, { passive: false });
    target.addEventListener('contextmenu', onContextMenu);
    return () => {
      target.removeEventListener('touchstart', onTouchStart);
      target.removeEventListener('touchmove', onTouchMove);
      target.removeEventListener('touchend', onTouchEnd);
      target.removeEventListener('contextmenu', onContextMenu);
    };
  }, [targetRef]);

  const onPointerDown = (e: React.PointerEvent): void => {
    if (!enabled || !isTouchOrPen(e)) {
      return;
    }
    // A second finger, e.g. to pinch, isn't a long press.
    if (press.current) {
      end(press.current);
      return;
    }
    doubleTapped.current = false;
    tapped.current = null;
    const { pointerId } = e;
    const target = e.currentTarget;
    const start = { x: e.clientX, y: e.clientY };
    const caret = latest.current.canMoveCursor?.() ? caretNear(start) : null;
    const current: Press = {
      pointerId,
      start,
      timer: undefined,
      selecting: false,
      caret,
      movingCursor: false,
    };
    // Keep getting the pointer's moves when it leaves the math. jsdom has no
    // pointer capture, and a pointer that has already come up can't be
    // captured.
    const capture = (): void => {
      try {
        target.setPointerCapture?.(pointerId);
      } catch {
        // The drag still works while it's over the target.
      }
    };
    if (caret) {
      capture();
    }
    current.timer = setTimeout(() => {
      // The press is still held: ending it clears the timer.
      current.timer = undefined;
      current.selecting = true;
      setSelecting(true);
      capture();
      latest.current.onStart?.();
      positionFocus(current.start, false);
      latest.current.onDrag?.(current.start);
    }, LONG_PRESS_MS);
    press.current = current;
    setPressing(true);
  };

  const onPointerMove = (e: React.PointerEvent): void => {
    const current = press.current;
    if (!current || e.pointerId !== current.pointerId) {
      return;
    }
    const point = { x: e.clientX, y: e.clientY };
    if (current.selecting) {
      positionFocus(point, true);
      latest.current.onDrag?.(point);
      return;
    }
    const { start, caret } = current;
    const moved =
      Math.hypot(point.x - start.x, point.y - start.y) > LONG_PRESS_SLOP;
    if (caret && (current.movingCursor || moved)) {
      if (!current.movingCursor) {
        current.movingCursor = true;
        clearTimeout(current.timer);
        current.timer = undefined;
        setMovingCursor(true);
      }
      // The caret moves as far as the finger, rather than jumping to it, so
      // that it doesn't move when the touch lands beside it.
      const to = {
        x: caret.x + point.x - start.x,
        y: caret.y + point.y - start.y,
      };
      positionFocus(to, false);
      latest.current.onDrag?.(to);
      return;
    }
    // Moving before the long press is a swipe, which the browser scrolls
    // with.
    if (moved && !caret) {
      end(current);
    }
  };

  const onPointerUp = (e: React.PointerEvent): void => {
    const current = press.current;
    if (current?.pointerId === e.pointerId) {
      end(current, true);
    }
  };

  // The browser cancels the pointer when it takes the touch to scroll.
  const onPointerCancel = (e: React.PointerEvent): void => {
    const current = press.current;
    if (current?.pointerId === e.pointerId) {
      end(current);
    }
  };

  return {
    selecting,
    movingCursor,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel,
  };
};
