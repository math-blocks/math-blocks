import * as React from 'react';
import { Platform } from 'react-native';
import type { View } from 'react-native';
import {
  GestureStateManager,
  PointerType,
  usePanGesture,
  useSimultaneousGestures,
  useTapGesture,
} from 'react-native-gesture-handler';
import type { ComposedGesture } from 'react-native-gesture-handler';

import * as Editor from '@math-blocks/editor';
import * as Typesetter from '@math-blocks/typesetter';

import type { Drag } from './edge-auto-scroll';
import { useFrameThrottle } from './frame-throttle';
import { useStableConfig } from './use-stable-config';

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
 * How near the caret, in points, a touch has to start for a drag to move the
 * cursor rather than scroll. It's about half the smallest touch target iOS
 * recommends.
 */
export const CARET_SLOP = 22;

/**
 * The `testID`s of the gestures on the math, which gesture-handler's
 * `getByGestureTestId` finds in tests.
 */
export const GESTURE_TEST_IDS = {
  tap: 'math-tap',
  doubleTap: 'math-double-tap',
  drag: 'math-drag',
  cursorDrag: 'math-cursor-drag',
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
  // Called as a drag moves the cursor, or selects, with where it is in the
  // view and how to move what it drags, for the loupe to follow and the
  // math to scroll at its edges, and with null when it ends.
  readonly onDrag: (drag: Drag | null) => void;
  // The math's ScrollView's offset. A drag that moves the cursor follows the
  // finger in the math, which can scroll under it.
  readonly getScrollX: () => number;
};

export type TouchSelection = {
  // The gesture for the view the math is drawn in, for a GestureDetector.
  readonly gesture: ComposedGesture;
  // Whether a drag is selecting. The scroll view around the math stops
  // scrolling while it is, so that the drag selects rather than scrolls.
  readonly selecting: boolean;
  // Whether a drag is moving the cursor. The scroll view stops scrolling
  // then too.
  readonly movingCursor: boolean;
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
 * - On a focused editor with no selection, a touch that starts on the caret,
 *   or within `CARET_SLOP` of it, and drags moves the cursor straight away,
 *   with no long press, and doesn't scroll. If it stays still for a long
 *   press instead, it selects, as a long press anywhere else does.
 * - While a finger moves the cursor, or a drag selects, `onDrag` says where
 *   it is, for a loupe that shows the math under it and to scroll the math
 *   when it holds near an edge.
 * - A double tap selects all of the math, as a double click does in the web
 *   editor.
 * - A selection that a touch made, rather than a mouse, gets handles, through
 *   `onTouchSelect`.
 *
 * A touch only places the cursor when it ends as a tap, or when a long press
 * or a drag starts, rather than as soon as it starts, so that a swipe doesn't
 * move it.
 *
 * @param options The editor's view, scene and callbacks. See `Options`.
 * @returns The gesture for the math's view, and whether a drag is selecting
 *   or moving the cursor. See `TouchSelection`.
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
  onDrag,
  getScrollX,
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
  const latest = React.useRef({
    getScene,
    focus,
    apply,
    run,
    onTouchSelect,
    onDrag,
    getScrollX,
  });
  latest.current = {
    getScene,
    focus,
    apply,
    run,
    onTouchSelect,
    onDrag,
    getScrollX,
  };

  const [movingCursor, setMovingCursor] = React.useState(false);
  // Where the caret was, in the view, when a drag that moves it began, or
  // null when no drag is moving it. A ref, which the other gestures read
  // straight away.
  const cursorGrab = React.useRef<{
    readonly caret: Point;
    // The math's scroll offset then.
    readonly scrollX: number;
  } | null>(null);
  // Whether the drag moving the cursor has gone far enough to show the
  // loupe. Before that, it may yet be a tap.
  const cursorMoved = React.useRef(false);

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
      latest.current.onDrag(null);
      if (!dragByMouse.current) {
        latest.current.onTouchSelect();
      }
    }
  };

  // Where the caret is in the view, if `point` is within CARET_SLOP of it
  // and nothing is selected.
  const caretNear = (point: Point): Point | null => {
    const scene = latest.current.getScene();
    const { cursor } = scene;
    if (!cursor || scene.selectionStart) {
      return null;
    }
    const offset = Typesetter.SceneGraph.getSceneOffset(scene);
    const left = offset.x + cursor.x;
    const top = offset.y + cursor.y;
    const dx = Math.max(left - point.x, 0, point.x - (left + cursor.width));
    const dy = Math.max(top - point.y, 0, point.y - (top + cursor.height));
    if (Math.hypot(dx, dy) > CARET_SLOP) {
      return null;
    }
    return { x: left + cursor.width / 2, y: top + cursor.height / 2 };
  };

  const reportSelecting = (point: Point): void => {
    latest.current.onDrag({
      ...point,
      move: (to) => placeFocus(to, true),
      byMouse: dragByMouse.current,
    });
  };

  const stopMovingCursor = (): void => {
    if (cursorGrab.current) {
      cursorGrab.current = null;
      cursorMoved.current = false;
      setMovingCursor(false);
      latest.current.onDrag(null);
    }
  };

  // The drags act on at most one move a frame; see useFrameThrottle.
  const extend = useFrameThrottle((point: Point): void => {
    if (selectingRef.current) {
      placeFocus(point, true);
      reportSelecting(point);
    }
  });
  const moveCursor = useFrameThrottle((point: Point): void => {
    if (!cursorGrab.current) {
      return;
    }
    placeFocus(point, false);
    if (cursorMoved.current) {
      latest.current.onDrag({
        ...point,
        move: (to) => placeFocus(to, false),
        byMouse: false,
      });
    }
  });

  // A tap acts on the touch as a whole, so a drag's move from the same
  // touch that's waiting for the frame to end is dropped.
  const cancelMoves = (): void => {
    extend.cancel();
    moveCursor.cancel();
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

  const tap = useTapGesture(
    useStableConfig({
      ...common,
      testID: GESTURE_TEST_IDS.tap,
      maxDistance: TAP_SLOP,
      onActivate: (e) => {
        if (Date.now() - lastDoubleTap.current < DOUBLE_TAP_MS) {
          return;
        }
        cancelMoves();
        placeFocus({ x: e.x, y: e.y }, false);
        latest.current.focus();
      },
    }),
  );

  const doubleTap = useTapGesture(
    useStableConfig({
      ...common,
      testID: GESTURE_TEST_IDS.doubleTap,
      numberOfTaps: 2,
      maxDelay: DOUBLE_TAP_MS,
      maxDistance: DOUBLE_TAP_SLOP,
      onActivate: (e) => {
        // A move of the cursor waiting for the frame to end comes from the
        // same touch, and would put the cursor back where it was.
        cancelMoves();
        lastDoubleTap.current = Date.now();
        latest.current.focus();
        latest.current.run('selectAll');
        if (e.pointerType !== PointerType.MOUSE) {
          latest.current.onTouchSelect();
        }
      },
    }),
  );

  const drag = usePanGesture(
    useStableConfig({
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
        if (cursorGrab.current) {
          // A drag that moves the cursor doesn't select. But on iOS and
          // Android, a touch near the caret that stays still for a long press
          // selects, as one anywhere else does, rather than waiting to move
          // the cursor.
          if (web || cursorMoved.current) {
            return;
          }
          cursorGrab.current = null;
          setMovingCursor(false);
        }
        // The selection starts where the touch went down, not where the drag
        // activated, which is a little way along it.
        startSelecting(dragStart.current ?? { x: e.x, y: e.y });
        latest.current.focus();
        reportSelecting({ x: e.x, y: e.y });
      },
      onUpdate: (e) => {
        if (selectingRef.current) {
          extend.run({ x: e.x, y: e.y });
        }
      },
      // Called when the drag ends, and when it fails or a scroll view takes
      // the touch.
      onFinalize: () => {
        extend.flush();
        stopSelecting();
      },
    }),
  );

  // Moves the cursor with a finger that starts on it. It decides as the
  // touch goes down, so that it can stop the scroll view taking the touch:
  // it activates at once for a touch on the caret, and fails for any other,
  // which leaves the touch to the other gestures and the scroll view.
  const cursorDrag = usePanGesture(
    useStableConfig({
      ...common,
      testID: GESTURE_TEST_IDS.cursorDrag,
      manualActivation: true,
      onBegin: (e) => {
        const caret =
          e.pointerType !== PointerType.MOUSE && activeRef.current
            ? caretNear({ x: e.x, y: e.y })
            : null;
        if (!caret) {
          GestureStateManager.fail(e.handlerTag);
          return;
        }
        cursorGrab.current = {
          caret,
          scrollX: latest.current.getScrollX(),
        };
        cursorMoved.current = false;
        setMovingCursor(true);
        GestureStateManager.activate(e.handlerTag);
      },
      onUpdate: (e) => {
        const grab = cursorGrab.current;
        if (!grab) {
          return;
        }
        // The caret moves as far as the finger, rather than jumping to it, so
        // that it doesn't move when the touch lands beside it. The math may
        // have scrolled under the finger since, which moves it further.
        const point = {
          x:
            grab.caret.x +
            e.translationX +
            latest.current.getScrollX() -
            grab.scrollX,
          y: grab.caret.y + e.translationY,
        };
        if (
          cursorMoved.current ||
          Math.hypot(e.translationX, e.translationY) > TAP_SLOP
        ) {
          cursorMoved.current = true;
        }
        moveCursor.run(point);
      },
      onFinalize: () => {
        moveCursor.flush();
        stopMovingCursor();
      },
    }),
  );

  const gesture = useSimultaneousGestures(tap, doubleTap, drag, cursorDrag);
  return { gesture, selecting, movingCursor };
};
