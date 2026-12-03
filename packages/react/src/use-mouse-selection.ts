import * as React from 'react';

import * as Editor from '@math-blocks/editor';
import * as Typesetter from '@math-blocks/typesetter';

// The actions that turn mouse input into a selection. They're a subset of the
// editor's actions, so a component can pass them to the editor's reducer.
export type SelectionAction = Extract<
  Editor.Action,
  { readonly type: 'UpdateSelection' } | { readonly type: 'StopSelecting' }
>;

type Point = { readonly x: number; readonly y: number };

// The part of a mouse event the handlers read. React's and the DOM's mouse
// events both have it.
export type MousePosition = {
  readonly clientX: number;
  readonly clientY: number;
};

/**
 * Hit-tests a point in client coordinates (e.g. a mouse event's `clientX` and
 * `clientY`) against the hitboxes of the scene drawn in `svg`.
 */
export const hitTest = (
  svg: Element,
  scene: Typesetter.SceneGraph.Scene,
  client: Point,
): Typesetter.Intersection[] => {
  const bounds = svg.getBoundingClientRect();
  const point = { x: client.x - bounds.x, y: client.y - bounds.y };
  return Typesetter.SceneGraph.findIntersections(point, scene.hitboxes);
};

const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), Math.max(min, max));

/**
 * Moves a mouse position that's outside the math onto its nearest edge, so
 * that dragging past the math selects up to its start or end. The SVG is a
 * little wider than the math, to leave room for a cursor, so this clamps to
 * the scene's size rather than the SVG's.
 */
export const clampToScene = (
  svg: Element,
  scene: Typesetter.SceneGraph.Scene,
  e: MousePosition,
): MousePosition => {
  const bounds = svg.getBoundingClientRect();
  return {
    clientX: clamp(e.clientX, bounds.left + 1, bounds.left + scene.width - 1),
    clientY: clamp(e.clientY, bounds.top + 1, bounds.top + scene.height - 1),
  };
};

/**
 * Whether a mouse move during a drag says the main button is no longer held.
 * The drag's mouseup can be lost, e.g. when the window loses focus partway
 * through or the button comes up over an iframe, and without this check the
 * selection would keep following the mouse.
 */
export const isButtonReleased = (e: MouseEvent): boolean =>
  (e.buttons & 1) === 0;

type Options = {
  // The SVG the scene is drawn in.
  readonly svgRef: React.RefObject<Element | null>;
  // Returns the scene that's currently drawn. It's called when the mouse
  // moves, after rendering, so it can return a scene typeset later in the
  // render than this hook is called.
  readonly getScene: () => Typesetter.SceneGraph.Scene;
  // Receives the actions to apply to the selection.
  readonly dispatch: (action: SelectionAction) => void;
};

export type MouseSelectionHandlers = {
  // Whether the mouse button went down over the math and hasn't come up yet.
  readonly mouseDown: boolean;
  // Moves the focus of the selection to the mouse. Extends the selection from
  // its anchor when `extend` is true, e.g. with the shift key held down,
  // otherwise collapses it there.
  readonly onMouseDown: (e: MousePosition, extend: boolean) => void;
  // Extends the selection to the mouse while the button is down.
  readonly onMouseMove: (e: MousePosition) => void;
  readonly onMouseUp: () => void;
  // Starts a drag from the selection as it is, for a mouse down that wasn't
  // on the math, e.g. on the padding around it. Moves then extend the
  // selection from its anchor.
  readonly startDrag: () => void;
};

/**
 * Turns mouse input over typeset math into selection actions: the mouse
 * handling that MathEditor and MathRenderer share. It doesn't own the
 * selection. The component applies the actions to its own state, e.g. with
 * the editor's reducer.
 */
export const useMouseSelection = ({
  svgRef,
  getScene,
  dispatch,
}: Options): MouseSelectionHandlers => {
  const [mouseDown, setMouseDown] = React.useState<boolean>(false);

  const positionFocus = (e: MousePosition, selecting: boolean): void => {
    const svg = svgRef.current;
    if (!svg) {
      return;
    }
    dispatch({
      type: 'UpdateSelection',
      intersections: hitTest(svg, getScene(), { x: e.clientX, y: e.clientY }),
      selecting,
    });
  };

  return {
    mouseDown,
    onMouseDown: (e, extend) => {
      setMouseDown(true);
      positionFocus(e, extend);
    },
    onMouseMove: (e) => {
      if (mouseDown) {
        positionFocus(e, true);
      }
    },
    onMouseUp: () => {
      setMouseDown(false);
      dispatch({ type: 'StopSelecting' });
    },
    startDrag: () => {
      setMouseDown(true);
    },
  };
};
