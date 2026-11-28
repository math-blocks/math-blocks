import * as React from 'react';

import * as Editor from '@math-blocks/editor';
import * as Typesetter from '@math-blocks/typesetter';
import { macros } from '@math-blocks/tex';

import { selectionToClipboard, writeToClipboard } from './clipboard';
import { useMouseSelection } from './use-mouse-selection';
import type { MousePosition } from './use-mouse-selection';

const { useCallback, useEffect, useRef, useState } = React;

// The renderer only applies selection actions, which the editor's reducer
// handles without touching the row.
const reducer = Editor.getReducer(macros);

const initialState = (row: Editor.types.CharRow): Editor.State => ({
  row,
  selecting: false,
  selection: Editor.SelectionUtils.makeSelection([], 0),
});

/**
 * Whether two values hold the same content, leaving out nodes' IDs, which the
 * builders make new each time even for the same math. It stops at the first
 * difference, and at subtrees the two share.
 */
const sameContent = (a: unknown, b: unknown): boolean => {
  if (a === b) {
    return true;
  }
  if (
    typeof a !== 'object' ||
    typeof b !== 'object' ||
    a === null ||
    b === null ||
    Array.isArray(a) !== Array.isArray(b)
  ) {
    return false;
  }
  const keys = Object.keys(a).filter((key) => key !== 'id');
  if (keys.length !== Object.keys(b).filter((key) => key !== 'id').length) {
    return false;
  }
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  return keys.every(
    (key) => key in right && sameContent(left[key], right[key]),
  );
};

/**
 * The state for `row`, keeping the selection when `row` is the same math as
 * the state's row, e.g. a parent that builds the row again on each render. A
 * selection is made of paths into the row, so it still fits. Different math
 * starts with nothing selected.
 */
const withRow = (
  state: Editor.State,
  row: Editor.types.CharRow,
): Editor.State => {
  if (state.row === row) {
    return state;
  }
  return sameContent(state.row, row) ? { ...state, row } : initialState(row);
};

// Elements whose own mouse down behavior selecting math would break.
const CONTROLS =
  'a[href], button, label, summary, select, [draggable="true"], [role="button"], [role="link"]';

const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), Math.max(min, max));

/**
 * Moves a mouse position that's outside the math onto its nearest edge, so
 * that dragging past the math selects up to its start or end. The SVG is a
 * little wider than the math, to leave room for a cursor, so this clamps to
 * the scene's size rather than the SVG's.
 */
const clampToScene = (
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
 * Whether the focus is somewhere the user edits text: an input, a text area
 * or a contenteditable element. Text selected there isn't always part of the
 * page's selection (Firefox reports it as collapsed), so a copy there is left
 * to the browser.
 */
const isEditing = (): boolean => {
  const active = document.activeElement;
  return (
    active instanceof HTMLInputElement ||
    active instanceof HTMLTextAreaElement ||
    (active instanceof HTMLElement && active.isContentEditable)
  );
};

type Options = {
  readonly row: Editor.types.CharRow;
  // Whether the user can select the math at all.
  readonly selectable: boolean;
  // The SVG the math is drawn in.
  readonly svgRef: React.RefObject<SVGSVGElement | null>;
  // Returns the scene that's currently drawn.
  readonly getScene: () => Typesetter.SceneGraph.Scene;
  // How the math is displayed, for the MathML that's copied.
  readonly display: 'block' | 'inline';
};

export type RendererSelection = {
  // What the user has selected, or undefined when nothing is selected. A
  // collapsed selection counts as nothing, because MathRenderer doesn't show
  // a cursor.
  readonly selection: Editor.Selection | undefined;
  // Starts selecting. Undefined when the math isn't selectable.
  readonly onMouseDown: React.MouseEventHandler<SVGSVGElement> | undefined;
};

/**
 * The selection the user makes by dragging across a MathRenderer's math. It
 * uses the editor's selection model, so it follows the math's structure.
 *
 * Like the page's own text selection, it's cleared by a mouse down anywhere
 * else, which also means only one renderer holds a selection at a time. A
 * drag that leaves the math keeps selecting up to the math's edge.
 *
 * Copying while there's a selection puts the selected math on the clipboard,
 * as TeX and as MathML.
 */
export const useRendererSelection = ({
  row,
  selectable,
  svgRef,
  getScene,
  display,
}: Options): RendererSelection => {
  const [state, setState] = useState<Editor.State>(() => initialState(row));
  const current = withRow(state, row);
  // Store the state for the new row, so that a selection cleared by a change
  // of math stays cleared if the math changes back. Setting state while
  // rendering makes React render again at once, before anything is drawn;
  // withRow returns the same state once it's stored, so that's the only
  // extra render.
  if (current !== state) {
    setState(current);
  }

  const mouse = useMouseSelection({
    svgRef,
    getScene,
    dispatch: (action) =>
      setState((prev) => reducer(withRow(prev, row), action)),
  });

  const clear = useCallback(
    (): void => setState((prev) => initialState(prev.row)),
    [],
  );

  // While the button is down, follow the mouse anywhere on the page, not just
  // over the math, and stop when it comes up anywhere.
  const latestMouse = useRef(mouse);
  latestMouse.current = mouse;
  const latestGetScene = useRef(getScene);
  latestGetScene.current = getScene;
  useEffect(() => {
    if (!mouse.mouseDown) {
      return;
    }
    const onMove = (e: MouseEvent): void => {
      const svg = svgRef.current;
      if (svg) {
        latestMouse.current.onMouseMove(
          clampToScene(svg, latestGetScene.current(), e),
        );
      }
    };
    const onUp = (): void => latestMouse.current.onMouseUp();
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [mouse.mouseDown, svgRef]);

  const hasSelection =
    selectable && !Editor.SelectionUtils.isCollapsed(current.selection);

  // A mouse down outside the math clears the selection.
  useEffect(() => {
    if (!hasSelection) {
      return;
    }
    const onDown = (e: MouseEvent): void => {
      const svg = svgRef.current;
      if (!svg || !(e.target instanceof Node) || !svg.contains(e.target)) {
        clear();
      }
    };
    document.addEventListener('mousedown', onDown, { capture: true });
    return () => {
      document.removeEventListener('mousedown', onDown, { capture: true });
    };
  }, [hasSelection, clear, svgRef]);

  // Copying copies the selected math. A text selection, e.g. one made with
  // the keyboard since, is left for the browser to copy.
  const { row: selectedFrom, selection } = current;
  useEffect(() => {
    if (!hasSelection) {
      return;
    }
    const onCopy = (e: ClipboardEvent): void => {
      const native = window.getSelection();
      if ((native && !native.isCollapsed) || isEditing()) {
        return;
      }
      const content = selectionToClipboard(selectedFrom, selection, display);
      if (content) {
        writeToClipboard(e, content);
      }
    };
    document.addEventListener('copy', onCopy);
    return () => document.removeEventListener('copy', onCopy);
  }, [hasSelection, selectedFrom, selection, display]);

  const onMouseDown = (e: React.MouseEvent<SVGSVGElement>): void => {
    // Math inside a control is left to the control: a link stays draggable
    // and a button still takes the focus.
    if (e.button !== 0 || e.currentTarget.closest(CONTROLS)) {
      return;
    }
    // Keep the browser from starting a text selection of its own. That also
    // keeps it from clearing the one there is, so clear it here.
    e.preventDefault();
    window.getSelection()?.removeAllRanges();
    mouse.onMouseDown(e, e.shiftKey);
  };

  return {
    selection: hasSelection ? current.selection : undefined,
    onMouseDown: selectable ? onMouseDown : undefined,
  };
};
