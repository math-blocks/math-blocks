import * as React from 'react';
import { Platform } from 'react-native';
import type { View } from 'react-native';
import {
  PointerType,
  usePanGesture,
  useSimultaneousGestures,
  useTapGesture,
} from 'react-native-gesture-handler';
import type { ComposedGesture } from 'react-native-gesture-handler';

import * as Editor from '@math-blocks/editor';
import * as Typesetter from '@math-blocks/typesetter';

// How far, in pixels, a touch can move and still count as a tap rather than
// a drag. It's about the slop React Native's Pressable allows.
const TAP_SLOP = 10;

/**
 * How soon, in milliseconds, a second tap has to follow the first to make a
 * double tap. Android's default double-tap timeout is 300 ms.
 */
export const DOUBLE_TAP_MS = 300;

/**
 * How close, in pixels, a second tap has to be to the first to make a double
 * tap.
 */
export const DOUBLE_TAP_SLOP = 40;

/**
 * How long, in milliseconds, a touch has to stay still on iOS and Android
 * before a drag selects. It's the delay of React Native's `onLongPress`.
 */
export const LONG_PRESS_MS = 500;

/**
 * The `testID`s of the gestures on the math, which gesture-handler's
 * `getByGestureTestId` finds in tests.
 */
export const GESTURE_TEST_IDS = {
  tap: 'math-tap',
  doubleTap: 'math-double-tap',
  drag: 'math-drag',
} as const;

type Point = { readonly x: number; readonly y: number };

type Options = {
  // The view the math is drawn in, which the gesture is on.
  readonly view: React.RefObject<React.ComponentRef<typeof View> | null>;
  // Returns the scene that's drawn now. It's called from the gesture
  // callbacks, after rendering.
  readonly getScene: () => Typesetter.SceneGraph.Scene;
  // Whether the editor has the focus.
  readonly active: boolean;
  // Whether touches do anything. They don't on a disabled editor.
  readonly enabled: boolean;
  // Focuses the editor.
  readonly focus: () => void;
  // Applies an action to the editor.
  readonly apply: (action: Editor.Action) => void;
  // Runs a command, for a double tap.
  readonly run: (command: 'selectAll') => void;
  // Called when a touch, rather than a mouse, has made a selection: a drag
  // that selected has ended, or a double tap selected all. The editor then
  // shows handles to change it.
  readonly onTouchSelect: () => void;
};

export type TouchSelection = {
  // The gesture for the view the math is drawn in, for a GestureDetector.
  readonly gesture: ComposedGesture;
  // Whether a drag is selecting. The scroll view around the math stops
  // scrolling while it is, so that the drag selects rather than scrolls.
  readonly selecting: boolean;
};

/**
 * Turns touches on the math into cursor and selection changes, with
 * react-native-gesture-handler, which also drives them with the mouse on the
 * web:
 *
 * - A tap focuses the editor and puts the cursor where it was tapped.
 * - On iOS and Android, a long press puts the cursor where it was pressed,
 *   and a drag after it selects. A drag without a long press is a swipe,
 *   which scrolls the math, or a scroll view around the editor, and leaves
 *   the cursor where it was, as in a text field.
 * - On the web, a drag on a focused editor selects straight away, as a mouse
 *   drag does in the web editor. A drag on an editor without the focus
 *   doesn't select, and a touch swipe on it scrolls the page.
 * - A drag selects from where it started to the touch, clamped to the math so
 *   that dragging past it selects up to its start or end.
 * - A double tap selects all of the math, as a double click does in the web
 *   editor.
 * - A selection that a touch made, rather than a mouse, gets handles, through
 *   `onTouchSelect`.
 *
 * A touch only places the cursor when it ends as a tap, or when a long press
 * or a drag starts, rather than as soon as it starts, so that a swipe doesn't
 * move it.
 */
export const useTouchSelection = ({
  view,
  getScene,
  active,
  enabled,
  focus,
  apply,
  run,
  onTouchSelect,
}: Options): TouchSelection => {
  const [selecting, setSelecting] = React.useState(false);
  // Whether the drag gesture is selecting, for its end to stop selecting
  // once. A ref rather than the state, which the callbacks would see late.
  const selectingRef = React.useRef(false);
  // Whether the editor had the focus when the drag began. On the web, a
  // mouse down on the math moves the focus off the editor's hidden input
  // until the click's tap focuses it again, so `active` goes false during
  // the drag; this keeps the value from before.
  const activeAtBegin = React.useRef(false);
  // Where the drag began.
  const dragStart = React.useRef<Point | null>(null);
  // Whether the drag is a mouse's, which gets no handles.
  const dragByMouse = React.useRef(false);
  const activeRef = React.useRef(active);
  activeRef.current = active;
  // When the last double tap selected all. The double tap and the second of
  // its single taps end on the same touch, in no set order, so a single tap
  // that ends just after a double tap mustn't put the cursor back.
  const lastDoubleTap = React.useRef(-Infinity);

  // The callbacks are recreated on every render, so they read the latest
  // props through this ref rather than the ones from when the gesture was
  // made.
  const latest = React.useRef({ getScene, focus, apply, run, onTouchSelect });
  latest.current = { getScene, focus, apply, run, onTouchSelect };

  // Hit-tests a point in the drawing and moves the cursor there, or extends
  // the selection to it.
  const placeFocus = (point: Point, extend: boolean): void => {
    const scene = latest.current.getScene();
    latest.current.apply({
      type: 'UpdateSelection',
      intersections: Typesetter.hitTestScene(
        scene,
        Typesetter.clampToScene(scene, point),
      ),
      selecting: extend,
    });
  };

  const startSelecting = (point: Point): void => {
    selectingRef.current = true;
    setSelecting(true);
    placeFocus(point, false);
  };

  const stopSelecting = (): void => {
    if (selectingRef.current) {
      selectingRef.current = false;
      latest.current.apply({ type: 'StopSelecting' });
      setSelecting(false);
      if (!dragByMouse.current) {
        latest.current.onTouchSelect();
      }
    }
  };

  const web = Platform.OS === 'web';

  // On a touch screen, after a tap, a browser sends the mouse events the
  // tap stands for. By then the tap has focused the editor, and the keypad
  // coming up may have scrolled the page, so the mouse down lands on
  // whatever is there now, and takes the focus away again. Cancelling the
  // touch's end keeps the browser from sending them. The gestures use
  // pointer events, which come first.
  React.useEffect(() => {
    const node = view.current as unknown as HTMLElement | null;
    if (!web || !node?.addEventListener) {
      return;
    }
    const noMouseEvents = (e: Event): void => e.preventDefault();
    node.addEventListener('touchend', noMouseEvents, { passive: false });
    return () => node.removeEventListener('touchend', noMouseEvents);
  }, [view, web]);

  // The callbacks run on the JavaScript thread, as React state changes. The
  // package doesn't use Reanimated.
  //
  // On the web, gesture-handler sets the view's CSS `touch-action`, which
  // decides whether the browser may scroll on a touch that starts there. It
  // defaults to `none`, which a focused editor needs, so that a drag selects.
  // On an editor without the focus, a drag doesn't select, so the browser
  // may pan instead: a swipe over the math scrolls the page or the math. The
  // three gestures share the view, so they all set the same value. Taps
  // still work, and `pan-x pan-y` leaves out the browser's double-tap zoom.
  const common = {
    enabled,
    runOnJS: true,
    disableReanimated: true,
    touchAction: active ? 'none' : 'pan-x pan-y',
  } as const;

  const tap = useTapGesture({
    ...common,
    testID: GESTURE_TEST_IDS.tap,
    maxDistance: TAP_SLOP,
    onActivate: (e) => {
      if (Date.now() - lastDoubleTap.current < DOUBLE_TAP_MS) {
        return;
      }
      placeFocus({ x: e.x, y: e.y }, false);
      latest.current.focus();
    },
  });

  const doubleTap = useTapGesture({
    ...common,
    testID: GESTURE_TEST_IDS.doubleTap,
    numberOfTaps: 2,
    maxDelay: DOUBLE_TAP_MS,
    maxDistance: DOUBLE_TAP_SLOP,
    onActivate: (e) => {
      lastDoubleTap.current = Date.now();
      latest.current.focus();
      latest.current.run('selectAll');
      if (e.pointerType !== PointerType.MOUSE) {
        latest.current.onTouchSelect();
      }
    },
  });

  const drag = usePanGesture({
    ...common,
    testID: GESTURE_TEST_IDS.drag,
    // On iOS and Android, the touch has to stay still for a long press
    // before the drag selects; moving sooner fails the gesture, which leaves
    // the touch to the scroll view. On the web it selects as soon as the
    // mouse moves.
    ...(web ? { minDistance: 1 } : { activateAfterLongPress: LONG_PRESS_MS }),
    onBegin: (e) => {
      activeAtBegin.current = activeRef.current;
      dragStart.current = { x: e.x, y: e.y };
      dragByMouse.current = e.pointerType === PointerType.MOUSE;
    },
    onActivate: (e) => {
      // On the web, only a focused editor selects with a drag. Otherwise the
      // drag does nothing, as a drag on text that isn't editable.
      if (web && !activeAtBegin.current) {
        return;
      }
      // The selection starts where the touch went down, not where the drag
      // activated, which is a little way along it.
      startSelecting(dragStart.current ?? { x: e.x, y: e.y });
      latest.current.focus();
    },
    onUpdate: (e) => {
      if (selectingRef.current) {
        placeFocus({ x: e.x, y: e.y }, true);
      }
    },
    // Called when the drag ends, and when it fails or a scroll view takes
    // the touch.
    onFinalize: stopSelecting,
  });

  const gesture = useSimultaneousGestures(tap, doubleTap, drag);
  return { gesture, selecting };
};
