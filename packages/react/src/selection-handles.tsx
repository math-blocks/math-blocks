import * as React from 'react';
import cx from 'classnames';

import * as Editor from '@math-blocks/editor';
import * as Typesetter from '@math-blocks/typesetter';
import { getEdgeSpeed, keepEndsApart } from '@math-blocks/react-common';
import type { SelectionSide } from '@math-blocks/react-common';

import type { Point } from './use-touch-selection';
import styles from './selection-handles.module.css';

/** The handles' color when `selectionHandleColor` is left out: iOS's blue. */
export const DEFAULT_SELECTION_HANDLE_COLOR = '#007aff';

/** The attribute that marks each handle's touch target, with its side. */
export const HANDLE_ATTRIBUTE = 'data-selection-handle';

// A bar along each end with a dot on it, above the start and below the end,
// as iOS draws them, and as @math-blocks/react-native draws them on the web.
const BAR_WIDTH = 2;
const DOT_SIZE = 10;
// How far the dot overlaps the bar, so that there's no gap between them.
const DOT_OVERLAP = 1;
// The smallest touch target iOS recommends.
const TARGET_SIZE = 44;

type Box = {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
};

type Props = {
  /** Whether the handles show, unless one is being dragged. */
  readonly shown: boolean;
  readonly color: string;
  readonly scene: Typesetter.SceneGraph.Scene;
  /** Returns the scene that's drawn now, for the drag's callbacks. */
  readonly getScene: () => Typesetter.SceneGraph.Scene;
  readonly getState: () => Editor.State;
  readonly apply: (action: Editor.Action) => Editor.State;
  /** The SVG the editor draws the math in. */
  readonly svgRef: React.RefObject<SVGSVGElement | null>;
  /** The editor, which the handles are positioned in. */
  readonly containerRef: React.RefObject<HTMLElement | null>;
  /** What scrolls the math sideways. A handle whose end is out of it hides. */
  readonly scrollerRef: React.RefObject<HTMLElement | null>;
  /** Called with the selection after each change a handle makes. */
  readonly onChange: (selection: Editor.Selection) => void;
  /**
   * Called, in client coordinates, with where a dragged handle puts its end,
   * e.g. for the loupe to follow, and with null when it's let go.
   */
  readonly onDrag: (point: Point | null) => void;
};

// A handle's drag: which pointer, where the end's caret and the pointer were,
// in client coordinates, when it started, and where the end is now.
type Grab = {
  readonly side: SelectionSide;
  readonly pointerId: number;
  readonly caret: Point;
  readonly touch: Point;
  readonly svg: SVGSVGElement;
  readonly scroller: HTMLElement;
  last: Point;
};

/**
 * Draws a handle at each end of a selection, and lets either one be dragged
 * to move its end, keeping the other where it is. A dragged end stops next to
 * the other one, keeping one node selected, as iOS does. While a handle is
 * held near the left or right edge of the math, the math scrolls.
 */
export const SelectionHandles = (props: Props): React.ReactElement | null => {
  const latest = React.useRef(props);
  latest.current = props;
  const [dragging, setDragging] = React.useState<SelectionSide | null>(null);
  const grab = React.useRef<Grab | null>(null);
  const frame = React.useRef<number | null>(null);
  const lastTime = React.useRef(0);

  // A handle that's being dragged stays, even if the selection collapses
  // under it, so that its drag goes on.
  const shown = props.shown || dragging !== null;

  // The math scrolling moves the handles with it.
  const [, refresh] = React.useReducer((n: number) => n + 1, 0);
  React.useEffect(() => {
    const scroller = props.scrollerRef.current;
    if (!shown || !scroller) {
      return;
    }
    scroller.addEventListener('scroll', refresh);
    return () => scroller.removeEventListener('scroll', refresh);
  }, [shown, props.scrollerRef]);

  const stopScrolling = (): void => {
    if (frame.current !== null) {
      cancelAnimationFrame(frame.current);
      frame.current = null;
    }
  };
  React.useEffect(() => stopScrolling, []);

  // Moves the dragged end to `point`, in client coordinates.
  const moveTo = ({ side, svg }: Grab, point: Point): void => {
    const { getScene, apply, onChange } = latest.current;
    const scene = getScene();
    const bounds = svg.getBoundingClientRect();
    let next = apply({
      type: 'UpdateSelection',
      intersections: Typesetter.hitTestScene(
        scene,
        Typesetter.clampToScene(scene, {
          x: point.x - bounds.left,
          y: point.y - bounds.top,
        }),
      ),
      selecting: true,
    });
    const apart = keepEndsApart(next.selection, side);
    if (apart) {
      next = apply({ type: 'SetSelection', selection: apart });
    }
    onChange(next.selection);
  };

  // Scrolls the math each frame while the dragged end is near its left or
  // right edge, faster nearer the edge, and moves the end to where the math
  // has scrolled to under it.
  const tick = (current: Grab): void => {
    frame.current = null;
    const { scroller, last: point } = current;
    const { left } = scroller.getBoundingClientRect();
    const width = scroller.clientWidth;
    const speed = getEdgeSpeed(point.x - left, width);
    const now = performance.now();
    // A frame's worth at most, so that a slow frame doesn't jump.
    const seconds = Math.min((now - lastTime.current) / 1000, 1 / 30);
    lastTime.current = now;
    const max = Math.max(0, scroller.scrollWidth - width);
    const x = Math.min(Math.max(scroller.scrollLeft + speed * seconds, 0), max);
    if (speed === 0 || (x === scroller.scrollLeft && (x === 0 || x === max))) {
      // Out of the edge, or at the math's start or end.
      return;
    }
    if (x !== scroller.scrollLeft) {
      scroller.scrollLeft = x;
      moveTo(current, point);
    }
    frame.current = requestAnimationFrame(() => tick(current));
  };

  const onPointerDown = (
    side: SelectionSide,
    e: React.PointerEvent,
    svg: SVGSVGElement,
    scroller: HTMLElement,
    caret: Point,
  ): void => {
    // The editor mustn't also take the press, e.g. to start a long press,
    // and the browser mustn't send mouse events for it.
    e.stopPropagation();
    e.preventDefault();
    // A second finger on the other handle is ignored.
    if (grab.current) {
      return;
    }
    const { getState, apply, onChange, onDrag } = latest.current;
    // The selection's ends as carets in the row that holds both, so that a
    // selection widened to a whole fraction keeps that fraction: the grabbed
    // end is the focus, which moves, and the other the anchor.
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
    grab.current = {
      side,
      pointerId: e.pointerId,
      caret,
      touch: { x: e.clientX, y: e.clientY },
      svg,
      scroller,
      last: caret,
    };
    // Keep getting the pointer's moves once it leaves the handle. jsdom has
    // no pointer capture.
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      // The drag still works while the pointer is over the handle.
    }
    setDragging(side);
    onDrag(caret);
  };

  const onPointerMove = (e: React.PointerEvent): void => {
    const from = grab.current;
    if (!from || e.pointerId !== from.pointerId) {
      return;
    }
    // The end moves as far as the finger, rather than jumping to it, so that
    // it doesn't move when the handle is grabbed off centre.
    const point = {
      x: from.caret.x + e.clientX - from.touch.x,
      y: from.caret.y + e.clientY - from.touch.y,
    };
    moveTo(from, point);
    latest.current.onDrag(point);
    from.last = point;
    if (frame.current === null) {
      lastTime.current = performance.now();
      frame.current = requestAnimationFrame(() => tick(from));
    }
  };

  const onPointerUp = (e: React.PointerEvent): void => {
    const from = grab.current;
    if (!from || e.pointerId !== from.pointerId) {
      return;
    }
    grab.current = null;
    stopScrolling();
    const { apply, onChange, onDrag } = latest.current;
    onChange(apply({ type: 'StopSelecting' }).selection);
    onDrag(null);
    setDragging(null);
  };

  const { scene, svgRef, containerRef, scrollerRef } = props;
  const svg = svgRef.current;
  const container = containerRef.current;
  const scroller = scrollerRef.current;
  // While a handle is dragged, the selection can collapse under it, e.g. if
  // the app replaces the math: both handles are then at the cursor.
  const startBox = scene.selectionStart ?? scene.cursor;
  const endBox = scene.selectionEnd ?? scene.cursor;
  if (!shown || !svg || !container || !scroller || !startBox || !endBox) {
    return null;
  }

  // Where the ends are in the editor, which the handles are positioned in:
  // from its padding box's top-left corner.
  const bounds = svg.getBoundingClientRect();
  const frameBox = container.getBoundingClientRect();
  const scrollerBox = scroller.getBoundingClientRect();
  const originX = frameBox.left + container.clientLeft;
  const originY = frameBox.top + container.clientTop;
  const offset = Typesetter.SceneGraph.getSceneOffset(scene);
  const inEditor = (box: Typesetter.SceneGraph.CursorBox): Box => ({
    x: bounds.left - originX + offset.x + box.x,
    y: bounds.top - originY + offset.y + box.y,
    width: box.width,
    height: box.height,
  });
  // An end scrolled out of the editor hides its handle, unless it's dragged.
  const outside = (edge: Box): boolean => {
    const x = originX + edge.x + edge.width / 2;
    return x < scrollerBox.left - 1 || x > scrollerBox.right + 1;
  };

  const renderHandle = (side: SelectionSide, edge: Box): React.ReactElement => {
    const x = edge.x + edge.width / 2;
    // The middle of the end's caret, in client coordinates.
    const caret = {
      x: originX + x,
      y: originY + edge.y + edge.height / 2,
    };
    const knobY =
      side === 'start'
        ? edge.y - DOT_SIZE / 2 + DOT_OVERLAP
        : edge.y + edge.height + DOT_SIZE / 2 - DOT_OVERLAP;
    const hidden = dragging !== side && outside(edge);
    return (
      <div key={side} className={cx(hidden && styles.hidden)}>
        <div
          className={styles.bar}
          style={{
            left: x - BAR_WIDTH / 2,
            top: edge.y,
            width: BAR_WIDTH,
            height: edge.height,
            background: props.color,
          }}
        />
        <div
          className={styles.dot}
          style={{
            left: x - DOT_SIZE / 2,
            top: knobY - DOT_SIZE / 2,
            width: DOT_SIZE,
            height: DOT_SIZE,
            background: props.color,
          }}
        />
        <div
          className={styles.target}
          {...{ [HANDLE_ATTRIBUTE]: side }}
          style={{
            left: x - TARGET_SIZE / 2,
            top: knobY - TARGET_SIZE / 2,
            width: TARGET_SIZE,
            height: TARGET_SIZE,
          }}
          onPointerDown={(e) => onPointerDown(side, e, svg, scroller, caret)}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          // A long press on a handle mustn't open the browser's menu.
          onContextMenu={(e) => e.preventDefault()}
        />
      </div>
    );
  };

  return (
    <div className={styles.handles} aria-hidden={true}>
      {renderHandle('start', inEditor(startBox))}
      {renderHandle('end', inEditor(endBox))}
    </div>
  );
};
