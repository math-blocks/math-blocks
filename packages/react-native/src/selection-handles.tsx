import * as React from 'react';
import { Animated, Platform, StyleSheet, View } from 'react-native';
import type { LayoutRectangle } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import type { PanGesture } from 'react-native-gesture-handler';

import * as Editor from '@math-blocks/editor';
import * as Typesetter from '@math-blocks/typesetter';

import type { Drag } from './edge-auto-scroll';
import { useFrameThrottle } from './frame-throttle';
import { MathProviderContext } from './math-provider-context';
import type { ViewRef } from './math-provider-context';
import { useOverlayBoxes } from './overlay-boxes';
import { OverlayPortal } from './overlay-portal';
import { useStableConfig } from './use-stable-config';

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

/**
 * Whether a dragged end of the selection can cross the other one. On iOS, and
 * on the web, which draws iOS's handles, a dragged end stops at the other one
 * and keeps one node selected, as iOS's text selection does. Android lets the
 * ends cross, and the selection flips.
 *
 * @returns True on Android.
 */
const endsCanCross = (): boolean => isAndroid();

type Point = { readonly x: number; readonly y: number };

type Props = {
  /** Whether the handles show, unless one is being dragged. */
  readonly shown: boolean;
  readonly color: string;
  /**
   * The view the math is drawn in, at the start of the ScrollView's content.
   */
  readonly view: React.RefObject<ViewRef | null>;
  /** The editor's view. A handle past either of its sides is hidden. */
  readonly clip: React.RefObject<ViewRef | null>;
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
  /**
   * The same offset, which follows the ScrollView on the UI thread, to move
   * the handles with the math.
   */
  readonly scrollX: Animated.Value;
  /** The ScrollView's width, once it's known. */
  readonly viewportWidth: number | null;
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

  const move = useFrameThrottle((point: Point): void => {
    moveTo(point);
    latest.current.onDrag({ ...point, move: moveTo, byMouse: false });
  });

  return usePanGesture(
    useStableConfig({
      runOnJS: true,
      disableReanimated: true,
      // A handle moves as soon as it's touched and dragged.
      minDistance: 0,
      testID: HANDLE_TEST_IDS[side],
      onActivate: (e) => {
        const { getScene, getState, apply, onChange } = latest.current;
        const scene = getScene();
        const edge =
          side === 'start' ? scene.selectionStart : scene.selectionEnd;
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
        move.run(point);
      },
      onFinalize: () => {
        move.flush();
        if (grab.current) {
          latest.current.onDrag(null);
        }
        grab.current = null;
        setDragging(null);
      },
    }),
  );
};

/**
 * Where a handle is drawn for one end of the selection.
 *
 * @param side Which end it's for.
 * @param edge The end's caret-wide box, in the math's view.
 * @returns The x of the bar along the end, on iOS and the web; the centre of
 *   the knob, which the touch target is centred on; and the target's size.
 */
const getHandleShape = (
  side: Side,
  edge: LayoutRectangle,
): {
  readonly x: number;
  readonly knob: Point;
  readonly targetSize: number;
} => {
  const android = isAndroid();
  const x = edge.x + edge.width / 2;
  const top = edge.y;
  const bottom = edge.y + edge.height;
  return {
    x,
    knob: android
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
        },
    targetSize: android ? ANDROID_TARGET_SIZE : IOS_TARGET_SIZE,
  };
};

type MarkProps = {
  readonly side: Side;
  // The end's caret-wide box, in the math's view.
  readonly edge: LayoutRectangle;
  readonly color: string;
  /** The math's scroll offset, which hides the mark once its end is out. */
  readonly scrollX: Animated.Value;
  /** The ScrollView's width, or null until it's known. */
  readonly viewportWidth: number | null;
  /** Whether this handle is being dragged, which keeps it shown. */
  readonly dragging: boolean;
};

/**
 * The opacity of a handle's mark. A mark whose end is scrolled out of the
 * editor is hidden, but kept while it's dragged. It fades on the UI thread, as
 * the math scrolls. The interpolation is made again only when the end or the
 * width changes, not on every render, since with the native driver each new
 * one is set up on the native side.
 *
 * @param centerX The x of the mark's end, in the math's view.
 * @param scrollX The math's scroll offset.
 * @param viewportWidth The ScrollView's width, or null until it's known.
 * @param dragging Whether the handle is being dragged.
 * @returns An interpolation of `scrollX` that's 1 while it keeps the end in
 *   the editor and 0 otherwise, or 1 while dragging or before the width is
 *   known.
 */
const useMarkOpacity = (
  centerX: number,
  scrollX: Animated.Value,
  viewportWidth: number | null,
  dragging: boolean,
): Animated.AnimatedInterpolation<number> | number =>
  React.useMemo(() => {
    if (dragging || viewportWidth === null) {
      return 1;
    }
    const from = centerX - viewportWidth - 1;
    const to = Math.max(centerX + 1, from);
    return scrollX.interpolate({
      inputRange: [from - 0.01, from, to, to + 0.01],
      outputRange: [0, 1, 1, 0],
      extrapolate: 'clamp',
    });
  }, [centerX, scrollX, viewportWidth, dragging]);

// What a handle looks like. It's drawn with the math, so that it moves with
// it, in the same frame, when the math or the page around it scrolls.
const HandleMark = ({
  side,
  edge,
  color,
  scrollX,
  viewportWidth,
  dragging,
}: MarkProps): React.ReactElement => {
  const android = isAndroid();
  const { x, knob } = getHandleShape(side, edge);
  const opacity = useMarkOpacity(
    edge.x + edge.width / 2,
    scrollX,
    viewportWidth,
    dragging,
  );
  const knobStyle = android
    ? {
        width: DROP_SIZE,
        height: DROP_SIZE,
        borderRadius: DROP_SIZE / 2,
        // The square corner points at the end of the selection.
        ...(side === 'start'
          ? { borderTopRightRadius: 0 }
          : { borderTopLeftRadius: 0 }),
      }
    : { width: DOT_SIZE, height: DOT_SIZE, borderRadius: DOT_SIZE / 2 };
  const knobSize = android ? DROP_SIZE : DOT_SIZE;
  return (
    <Animated.View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { opacity }]}
      testID={`${HANDLE_TEST_IDS[side]}-mark`}
    >
      {!android && (
        <View
          style={{
            position: 'absolute',
            left: x - BAR_WIDTH / 2,
            top: edge.y,
            width: BAR_WIDTH,
            height: edge.height,
            backgroundColor: color,
          }}
        />
      )}
      <View
        style={[
          knobStyle,
          {
            position: 'absolute',
            left: knob.x - knobSize / 2,
            top: knob.y - knobSize / 2,
            backgroundColor: color,
          },
        ]}
        testID={`${HANDLE_TEST_IDS[side]}-knob`}
      />
    </Animated.View>
  );
};

type TargetProps = {
  readonly side: Side;
  // The end's caret-wide box, in the overlay.
  readonly edge: LayoutRectangle;
  readonly gesture: PanGesture;
  readonly hidden: boolean;
};

// Where a handle is grabbed: an invisible touch target in the overlay, above
// the rest of the app, so that nothing around the editor takes its touches.
// It's moved after a scroll, which takes a frame or two, but that doesn't
// matter: nobody drags a handle while the page scrolls.
const HandleTarget = ({
  side,
  edge,
  gesture,
  hidden,
}: TargetProps): React.ReactElement => {
  const { knob, targetSize } = getHandleShape(side, edge);
  return (
    <GestureDetector gesture={gesture}>
      <View
        // A hidden handle can't be grabbed.
        pointerEvents={hidden ? 'none' : 'auto'}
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
      />
    </GestureDetector>
  );
};

/**
 * Draws a handle at each end of a selection, and lets the user drag either
 * end. It goes over the math's ScrollView, and draws the handles there, moved
 * by `scrollX` as the math scrolls; their touch targets go in the overlay of
 * the `MathProvider` around the editor. Without a `MathProvider`, it draws
 * no handles.
 */
export const SelectionHandles = (props: Props): React.ReactElement => {
  const latest = React.useRef(props);
  latest.current = props;
  const [dragging, setDragging] = React.useState<Side | null>(null);
  const startGesture = useHandleDrag('start', latest, setDragging);
  const endGesture = useHandleDrag('end', latest, setDragging);

  // A handle that's being dragged stays, even if the selection collapses
  // under it, so that its gesture goes on.
  const shown = props.shown || dragging !== null;
  const boxes = useOverlayBoxes(shown, props.view, props.clip);
  // The marks' layer moves against the math's scroll offset, so that they
  // stay over their ends.
  const { scrollX } = props;
  const layerX = React.useMemo(() => Animated.multiply(scrollX, -1), [scrollX]);
  const hasOverlay = React.useContext(MathProviderContext) !== null;

  // The layer stays, empty, while the handles are hidden. With the native
  // driver, the scroll offset's node on the UI thread is dropped once nothing
  // uses it, and made again, with a new tag, when something does. The
  // ScrollView's onScroll still sets the old node, so handles shown after
  // that would stay where the math was when they were last hidden.
  const layer = (children?: React.ReactNode): React.ReactElement => (
    <Animated.View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { transform: [{ translateX: layerX }] }]}
      testID="selection-handles"
    >
      {children}
    </Animated.View>
  );

  const { scene, viewportWidth } = props;
  const start = scene.selectionStart ?? (dragging ? scene.cursor : null);
  const end = scene.selectionEnd ?? (dragging ? scene.cursor : null);
  if (!shown || !hasOverlay || !start || !end) {
    return layer();
  }
  const offset = Typesetter.SceneGraph.getSceneOffset(scene);
  const inMath = (box: Typesetter.SceneGraph.CursorBox): LayoutRectangle => ({
    x: offset.x + box.x,
    y: offset.y + box.y,
    width: box.width,
    height: box.height,
  });
  const startEdge = inMath(start);
  const endEdge = inMath(end);

  // The touch targets, in the overlay, are hidden the same way, from where
  // the editor was last measured.
  const toOverlay = (edge: LayoutRectangle): LayoutRectangle | null =>
    boxes && {
      ...edge,
      x: boxes.view.x + edge.x,
      y: boxes.view.y + edge.y,
    };
  const outside = (edge: LayoutRectangle): boolean => {
    const x = edge.x + edge.width / 2;
    return (
      boxes === null ||
      x < boxes.clip.x - 1 ||
      x > boxes.clip.x + boxes.clip.width + 1
    );
  };
  const startTarget = toOverlay(startEdge);
  const endTarget = toOverlay(endEdge);

  return (
    <>
      {layer(
        <>
          <HandleMark
            side="start"
            edge={startEdge}
            color={props.color}
            scrollX={scrollX}
            viewportWidth={viewportWidth}
            dragging={dragging === 'start'}
          />
          <HandleMark
            side="end"
            edge={endEdge}
            color={props.color}
            scrollX={scrollX}
            viewportWidth={viewportWidth}
            dragging={dragging === 'end'}
          />
        </>,
      )}
      {startTarget && endTarget && (
        <OverlayPortal>
          <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
            <HandleTarget
              side="start"
              edge={startTarget}
              gesture={startGesture}
              hidden={dragging !== 'start' && outside(startTarget)}
            />
            <HandleTarget
              side="end"
              edge={endTarget}
              gesture={endGesture}
              hidden={dragging !== 'end' && outside(endTarget)}
            />
          </View>
        </OverlayPortal>
      )}
    </>
  );
};

const styles = StyleSheet.create({
  target: { position: 'absolute' },
});
