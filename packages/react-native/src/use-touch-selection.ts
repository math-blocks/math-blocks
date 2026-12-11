import * as React from 'react';
import { Platform } from 'react-native';
import type { GestureResponderEvent, ViewProps } from 'react-native';

import * as Editor from '@math-blocks/editor';
import * as Typesetter from '@math-blocks/typesetter';

// How far, in pixels, a touch can move and still count as a tap rather than
// a drag. It's about the slop React Native's Pressable allows.
const TAP_SLOP = 10;

// How soon, in milliseconds, a second tap has to follow the first to make a
// double tap. Android's default double-tap timeout is 300 ms.
const DOUBLE_TAP_MS = 300;

// How close, in pixels, a second tap has to be to the first to make a double
// tap.
const DOUBLE_TAP_SLOP = 40;

/**
 * How long, in milliseconds, a touch has to stay still on iOS and Android
 * before a drag selects. It's the delay of React Native's `onLongPress`.
 */
export const LONG_PRESS_MS = 500;

type Point = { readonly x: number; readonly y: number };

type Tap = Point & { readonly time: number };

type Options = {
  // Returns the scene that's drawn now. It's called from the touch handlers,
  // after rendering.
  readonly getScene: () => Typesetter.SceneGraph.Scene;
  // Whether the editor has the focus.
  readonly active: boolean;
  // Focuses the editor.
  readonly focus: () => void;
  // Applies an action to the editor.
  readonly apply: (action: Editor.Action) => void;
  // Runs a command, for a double tap.
  readonly run: (command: 'selectAll') => void;
};

// The handlers useTouchSelection gives, for the view the math is drawn in.
export type TouchSelectionHandlers = Pick<
  ViewProps,
  | 'onStartShouldSetResponder'
  | 'onResponderGrant'
  | 'onResponderMove'
  | 'onResponderRelease'
  | 'onResponderTerminate'
  | 'onResponderTerminationRequest'
>;

export type TouchSelection = {
  // The handlers for the view the math is drawn in.
  readonly handlers: TouchSelectionHandlers;
  // Whether a drag is selecting. The scroll view around the math stops
  // scrolling while it is, so that the drag selects rather than scrolls.
  readonly selecting: boolean;
};

const distance = (a: Point, b: Point): number =>
  Math.hypot(a.x - b.x, a.y - b.y);

/**
 * Turns touches on the math into cursor and selection changes, with React
 * Native's gesture responder system, which react-native-web also drives with
 * the mouse:
 *
 * - A tap focuses the editor and puts the cursor where it was tapped.
 * - On iOS and Android, a long press puts the cursor where it was pressed,
 *   and a drag after it selects. A drag without a long press is a swipe,
 *   which scrolls the math, or a scroll view around the editor, and leaves
 *   the cursor where it was, as in a text field.
 * - On the web, a drag on a focused editor selects straight away, as a mouse
 *   drag does in the web editor. A drag on an editor without the focus is
 *   left to the page, so that a page of editors can be scrolled by dragging
 *   on them.
 * - A drag selects from where it started to the touch, clamped to the math so
 *   that dragging past it selects up to its start or end.
 * - A double tap selects all of the math, as a double click does in the web
 *   editor.
 *
 * Otherwise a touch only places the cursor when it ends as a tap, rather than
 * as soon as it starts, so that a swipe doesn't move it.
 */
export const useTouchSelection = ({
  getScene,
  active,
  focus,
  apply,
  run,
}: Options): TouchSelection => {
  // The touch in progress: where it started, in the drawing and on the page,
  // whether it moved too far to be a tap, and whether it selects as it moves.
  const touch = React.useRef<{
    readonly start: Point;
    readonly startPage: Point;
    moved: boolean;
    selecting: boolean;
    // Whether the cursor was placed as soon as the touch started, as for a
    // mouse down on the web.
    readonly placed: boolean;
  } | null>(null);
  const lastTap = React.useRef<Tap | null>(null);
  const longPress = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const [selecting, setSelecting] = React.useState(false);

  const cancelLongPress = (): void => {
    if (longPress.current !== null) {
      clearTimeout(longPress.current);
      longPress.current = null;
    }
  };
  React.useEffect(() => cancelLongPress, []);

  // Hit-tests a point in the drawing and moves the cursor there, or extends
  // the selection to it.
  const placeFocus = (point: Point, extend: boolean): void => {
    const scene = getScene();
    apply({
      type: 'UpdateSelection',
      intersections: Typesetter.hitTestScene(
        scene,
        Typesetter.clampToScene(scene, point),
      ),
      selecting: extend,
    });
  };

  const stopSelecting = (): void => {
    if (touch.current?.selecting) {
      apply({ type: 'StopSelecting' });
      setSelecting(false);
    }
  };

  // Where a touch event is, in the drawing. locationX and locationY are
  // relative to the view under the touch, which is the drawing's, but only
  // while the touch is over it, so moves are worked out from how far the
  // touch has gone on the page since it started.
  const pointOf = (e: GestureResponderEvent): Point => {
    const { start, startPage } = touch.current!;
    return {
      x: start.x + e.nativeEvent.pageX - startPage.x,
      y: start.y + e.nativeEvent.pageY - startPage.y,
    };
  };

  return {
    selecting,
    handlers: {
      onStartShouldSetResponder: () => true,
      onResponderGrant: (e) => {
        const { locationX, locationY, pageX, pageY } = e.nativeEvent;
        const start = { x: locationX, y: locationY };
        const web = Platform.OS === 'web';
        touch.current = {
          start,
          startPage: { x: pageX, y: pageY },
          moved: false,
          selecting: web && active,
          placed: web && active,
        };
        if (web) {
          if (active) {
            placeFocus(start, false);
            setSelecting(true);
          }
          return;
        }
        cancelLongPress();
        longPress.current = setTimeout(() => {
          longPress.current = null;
          const current = touch.current;
          if (!current || current.moved) {
            return;
          }
          current.selecting = true;
          setSelecting(true);
          placeFocus(current.start, false);
          focus();
        }, LONG_PRESS_MS);
      },
      onResponderMove: (e) => {
        const current = touch.current;
        if (!current) {
          return;
        }
        const point = pointOf(e);
        if (distance(point, current.start) > TAP_SLOP) {
          current.moved = true;
          cancelLongPress();
        }
        if (current.selecting && current.moved) {
          placeFocus(point, true);
        }
      },
      onResponderRelease: (e) => {
        cancelLongPress();
        const current = touch.current;
        if (!current) {
          return;
        }
        stopSelecting();
        touch.current = null;
        if (current.moved || (current.selecting && !current.placed)) {
          // A drag, a swipe or a long press: not a tap.
          lastTap.current = null;
          return;
        }
        if (!current.placed) {
          placeFocus(current.start, false);
        }
        focus();
        const time = e.nativeEvent.timestamp;
        const previous = lastTap.current;
        if (
          previous &&
          time - previous.time <= DOUBLE_TAP_MS &&
          distance(previous, current.start) <= DOUBLE_TAP_SLOP
        ) {
          run('selectAll');
          lastTap.current = null;
        } else {
          lastTap.current = { ...current.start, time };
        }
      },
      // Another view, such as a scroll view, took the touch. react-native-web
      // also ends the responder when the focus moves, which a tap's own
      // focus() does after the touch has ended, so that's ignored.
      onResponderTerminate: () => {
        cancelLongPress();
        if (!touch.current) {
          return;
        }
        stopSelecting();
        touch.current = null;
        lastTap.current = null;
      },
      // A scroll view around the editor can take a touch that doesn't select,
      // but not one that's selecting.
      onResponderTerminationRequest: () => !touch.current?.selecting,
    },
  };
};
