import * as React from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import type { LayoutRectangle } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import type { PanGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import type { SharedValue } from 'react-native-reanimated';

import * as Editor from '@math-blocks/editor';
import * as Typesetter from '@math-blocks/typesetter';

import type { Drag } from './edge-auto-scroll';
import { useLiveOverlayBoxes } from './live-overlay-boxes';
import type { LiveViewRef } from './live-overlay-boxes';
import type { OverlayBoxes } from './overlay-boxes';
import { OverlayPortal } from './overlay-portal';

/**
 * The `testID`s of the handles' touch targets, and of their gestures, which
 * gesture-handler's `getByGestureTestId` finds in tests. The dot or teardrop
 * in each gets the ID with `-knob` added.
 */
export const HANDLE_TEST_IDS = {
  start: 'selection-start-handle',
  end: 'selection-end-handle',
} as const;

/** The handles' color when `selectionHandleColor` is left out. */
export const DEFAULT_SELECTION_HANDLE_COLOR: string =
  Platform.OS === 'android' ? '#1a73e8' : '#007aff';

// Android draws a teardrop under each end. iOS, and the web, draw a bar
// along each end with a dot on it: above the start and below the end.
const isAndroid = (): boolean => Platform.OS === 'android';
const BAR_WIDTH = 2;
const DOT_SIZE = 10;
const DROP_SIZE = 22;
// How far the dot overlaps the bar, so that there's no gap between them.
const DOT_OVERLAP = 1;
// The smallest touch target each platform recommends: 44 pt on iOS, 48 dp on
// Android.
const IOS_TARGET_SIZE = 44;
const ANDROID_TARGET_SIZE = 48;

type Side = 'start' | 'end';

// Compares two carets in reading order: negative when `a` comes first. A
// caret's path and offset, read as one list, sort like the document: a
// caret inside node i of a row comes after offset i of that row, and before
// offset i + 1.
const compareCarets = (
  a: Editor.Selection['anchor'],
  b: Editor.Selection['anchor'],
): number => {
  const x = [...a.path, a.offset];
  const y = [...b.path, b.offset];
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    if (x[i] !== y[i]) {
      return x[i] - y[i];
    }
  }
  return x.length - y.length;
};

// On iOS, and on the web, which draws iOS's handles, a dragged end stops at
// the other one and keeps one node selected, as iOS's text selection does.
// Android lets the ends cross, and the selection flips.
const endsCanCross = (): boolean => isAndroid();

type Point = { readonly x: number; readonly y: number };

type Props = {
  /** Whether the handles show, unless one is being dragged. */
  readonly shown: boolean;
  readonly color: string;
  /** The view the math is drawn in. */
  readonly view: LiveViewRef;
  /** The editor's view. A handle past either of its sides is hidden. */
  readonly clip: LiveViewRef;
  readonly scene: Typesetter.SceneGraph.Scene;
  /** Returns the scene that's drawn now, for the gesture callbacks. */
  readonly getScene: () => Typesetter.SceneGraph.Scene;
  readonly getState: () => Editor.State;
  readonly apply: (action: Editor.Action) => Editor.State;
  /** Called with the selection after each change a handle makes. */
  readonly onChange: (selection: Editor.Selection) => void;
  /**
   * Called as a handle is dragged, with where its end is in `view` and how
   * to move it, for the loupe to follow and the math to scroll at its edges,
   * and with null when it's let go.
   */
  readonly onDrag: (drag: Drag | null) => void;
  /** The math's ScrollView's offset, which can change under the handle. */
  readonly getScrollX: () => number;
};

// Drags one end of the selection, keeping the other where it is.
const useHandleDrag = (
  side: Side,
  latest: React.RefObject<Props>,
  setDragging: (side: Side | null) => void,
): PanGesture => {
  // Where the grabbed end's caret was, in the math's view, and where the
  // touch was in the window, when the drag started.
  const grab = React.useRef<{
    readonly caret: Point;
    readonly touch: Point;
    // The math's scroll offset then.
    readonly scrollX: number;
  } | null>(null);

  // Moves the grabbed end to `point`, in the math's view.
  const moveTo = (point: Point): void => {
    const { getScene, apply, onChange } = latest.current;
    const scene = getScene();
    let next = apply({
      type: 'UpdateSelection',
      intersections: Typesetter.hitTestScene(
        scene,
        Typesetter.clampToScene(scene, point),
      ),
      selecting: true,
    });
    const { anchor, focus } = next.selection;
    const order = compareCarets(focus, anchor);
    if (!endsCanCross() && (side === 'end' ? order <= 0 : order >= 0)) {
      // The end reached or passed the other one: keep the node next to the
      // anchor, on the dragged end's side.
      next = apply({
        type: 'SetSelection',
        selection: {
          anchor,
          focus: {
            path: anchor.path,
            offset: anchor.offset + (side === 'end' ? 1 : -1),
          },
        },
      });
    }
    onChange(next.selection);
  };

  return usePanGesture({
    runOnJS: true,
    disableReanimated: true,
    // A handle moves as soon as it's touched and dragged.
    minDistance: 0,
    testID: HANDLE_TEST_IDS[side],
    onActivate: (e) => {
      const { getScene, getState, apply, onChange } = latest.current;
      const scene = getScene();
      const edge = side === 'start' ? scene.selectionStart : scene.selectionEnd;
      if (!edge) {
        return;
      }
      // The selection's ends as carets in the row that holds both, so that a
      // selection widened to a whole fraction keeps that fraction: the
      // grabbed end is the focus, which moves, and the other the anchor.
      const { path, start, end } = Editor.SelectionUtils.getPathAndRange(
        getState().selection,
      );
      const next = apply({
        type: 'SetSelection',
        selection: {
          anchor: { path, offset: side === 'start' ? end : start },
          focus: { path, offset: side === 'start' ? start : end },
        },
      });
      onChange(next.selection);
      const offset = Typesetter.SceneGraph.getSceneOffset(scene);
      grab.current = {
        caret: {
          x: offset.x + edge.x + edge.width / 2,
          y: offset.y + edge.y + edge.height / 2,
        },
        touch: { x: e.absoluteX, y: e.absoluteY },
        scrollX: latest.current.getScrollX(),
      };
      setDragging(side);
      latest.current.onDrag({
        ...grab.current.caret,
        move: moveTo,
        byMouse: false,
      });
    },
    onUpdate: (e) => {
      const from = grab.current;
      if (!from) {
        return;
      }
      // The caret moves as far as the touch, rather than jumping to it, so
      // that the end doesn't move when the handle is grabbed off centre. The
      // touch is measured in the window, since the handle moves under it,
      // and the math may have scrolled under it, which moves it further.
      const point = {
        x:
          from.caret.x +
          e.absoluteX -
          from.touch.x +
          latest.current.getScrollX() -
          from.scrollX,
        y: from.caret.y + e.absoluteY - from.touch.y,
      };
      moveTo(point);
      latest.current.onDrag({ ...point, move: moveTo, byMouse: false });
    },
    onFinalize: () => {
      if (grab.current) {
        latest.current.onDrag(null);
      }
      grab.current = null;
      setDragging(null);
    },
  });
};

type HandleProps = {
  readonly side: Side;
  // The end's caret-wide box, in the view the math is drawn in.
  readonly edge: LayoutRectangle;
  readonly color: string;
  readonly gesture: PanGesture;
  // Where the editor is, measured each frame on the UI thread.
  readonly boxes: SharedValue<OverlayBoxes | null>;
  // Whether the handle shows even when its end is scrolled out of the
  // editor, as it does while it's dragged.
  readonly keep: boolean;
};

// Far enough off the screen that a handle moved there can't be seen or
// grabbed.
const AWAY = -100000;

const Handle = ({
  side,
  edge,
  color,
  gesture,
  boxes,
  keep,
}: HandleProps): React.ReactElement => {
  const android = isAndroid();
  const targetSize = android ? ANDROID_TARGET_SIZE : IOS_TARGET_SIZE;
  const x = edge.x + edge.width / 2;
  const top = edge.y;
  const bottom = edge.y + edge.height;
  // A handle whose end is scrolled out of the editor is hidden, and moved
  // away so that it can't be grabbed. That's decided on the UI thread, in
  // the same frame as the scroll.
  const away = useAnimatedStyle(() => {
    const box = boxes.value;
    const outside =
      !keep &&
      box !== null &&
      (box.view.x + x < box.clip.x - 1 ||
        box.view.x + x > box.clip.x + box.clip.width + 1);
    return outside
      ? { opacity: 0, transform: [{ translateX: AWAY }] }
      : { opacity: 1, transform: [{ translateX: 0 }] };
  }, [boxes, keep, x]);
  // The middle of the knob, which the touch target is centred on.
  const knob: Point = android
    ? {
        x: side === 'start' ? x - DROP_SIZE / 2 : x + DROP_SIZE / 2,
        y: bottom + DROP_SIZE / 2,
      }
    : {
        x,
        y:
          side === 'start'
            ? top - DOT_SIZE / 2 + DOT_OVERLAP
            : bottom + DOT_SIZE / 2 - DOT_OVERLAP,
      };
  const knobStyle = android
    ? {
        width: DROP_SIZE,
        height: DROP_SIZE,
        borderRadius: DROP_SIZE / 2,
        // The square corner points at the end of the selection.
        ...(side === 'start'
          ? { borderTopRightRadius: 0 }
          : { borderTopLeftRadius: 0 }),
        backgroundColor: color,
      }
    : {
        width: DOT_SIZE,
        height: DOT_SIZE,
        borderRadius: DOT_SIZE / 2,
        backgroundColor: color,
      };
  return (
    <Animated.View
      pointerEvents="box-none"
      style={[StyleSheet.absoluteFill, away]}
    >
      {!android && (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: x - BAR_WIDTH / 2,
            top,
            width: BAR_WIDTH,
            height: edge.height,
            backgroundColor: color,
          }}
        />
      )}
      <GestureDetector gesture={gesture}>
        <View
          style={[
            styles.target,
            {
              left: knob.x - targetSize / 2,
              top: knob.y - targetSize / 2,
              width: targetSize,
              height: targetSize,
            },
          ]}
          testID={HANDLE_TEST_IDS[side]}
        >
          <View style={knobStyle} testID={`${HANDLE_TEST_IDS[side]}-knob`} />
        </View>
      </GestureDetector>
    </Animated.View>
  );
};

/**
 * Draws a handle at each end of a selection, in the overlay of the
 * `MathProvider` around the editor, and lets the user drag either end. Without
 * a `MathProvider`, it draws nothing.
 *
 * The handles are laid out in the math's view, and a layer around them is
 * moved to where that view is in the overlay on the UI thread, every frame,
 * so that they keep up with a scroll in the same frame.
 */
export const SelectionHandles = (props: Props): React.ReactElement | null => {
  const latest = React.useRef(props);
  latest.current = props;
  const [dragging, setDragging] = React.useState<Side | null>(null);
  const startGesture = useHandleDrag('start', latest, setDragging);
  const endGesture = useHandleDrag('end', latest, setDragging);

  // A handle that's being dragged stays, even if the selection collapses
  // under it, so that its gesture goes on.
  const shown = props.shown || dragging !== null;
  const boxes = useLiveOverlayBoxes(shown, props.view, props.clip);
  // Hidden until the view has been measured.
  const follow = useAnimatedStyle(() => {
    const box = boxes.value;
    return box
      ? {
          opacity: 1,
          transform: [{ translateX: box.view.x }, { translateY: box.view.y }],
        }
      : { opacity: 0, transform: [{ translateX: AWAY }, { translateY: 0 }] };
  }, [boxes]);
  if (!shown) {
    return null;
  }

  const { scene } = props;
  const start = scene.selectionStart ?? (dragging ? scene.cursor : null);
  const end = scene.selectionEnd ?? (dragging ? scene.cursor : null);
  if (!start || !end) {
    return null;
  }
  const offset = Typesetter.SceneGraph.getSceneOffset(scene);
  const inView = (box: Typesetter.SceneGraph.CursorBox): LayoutRectangle => ({
    x: offset.x + box.x,
    y: offset.y + box.y,
    width: box.width,
    height: box.height,
  });

  return (
    <OverlayPortal>
      <Animated.View
        pointerEvents="box-none"
        style={[StyleSheet.absoluteFill, follow]}
      >
        <Handle
          side="start"
          edge={inView(start)}
          color={props.color}
          gesture={startGesture}
          boxes={boxes}
          keep={dragging === 'start'}
        />
        <Handle
          side="end"
          edge={inView(end)}
          color={props.color}
          gesture={endGesture}
          boxes={boxes}
          keep={dragging === 'end'}
        />
      </Animated.View>
    </OverlayPortal>
  );
};

const styles = StyleSheet.create({
  target: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
