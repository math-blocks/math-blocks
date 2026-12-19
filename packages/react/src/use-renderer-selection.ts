import * as React from 'react';

import * as Editor from '@math-blocks/editor';
import * as Typesetter from '@math-blocks/typesetter';
import { macros } from '@math-blocks/tex';

import { selectionToClipboard, writeToClipboard } from './clipboard';
import { hasTextSelection } from './native-selection';
import {
  clampToScene,
  isButtonReleased,
  useMouseSelection,
} from './use-mouse-selection';
import type { MousePosition } from './use-mouse-selection';
import { useTouchSelection } from './use-touch-selection';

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

const isOutside = (element: Element, e: MousePosition): boolean => {
  const bounds = element.getBoundingClientRect();
  return (
    e.clientX < bounds.left ||
    e.clientX > bounds.right ||
    e.clientY < bounds.top ||
    e.clientY > bounds.bottom
  );
};

// Whether a mouse position outside an element comes after it in reading
// order: below it, or beside it on the right.
const isAfter = (element: Element, e: MousePosition): boolean => {
  const bounds = element.getBoundingClientRect();
  if (e.clientY > bounds.bottom) {
    return true;
  }
  if (e.clientY < bounds.top) {
    return false;
  }
  return e.clientX > bounds.right;
};

// The position in the page's text under a point, if there's any text there.
const caretFromPoint = (
  x: number,
  y: number,
): { readonly node: Node; readonly offset: number } | null => {
  if ('caretPositionFromPoint' in document) {
    const position = document.caretPositionFromPoint(x, y);
    return position
      ? { node: position.offsetNode, offset: position.offset }
      : null;
  }
  // Safari before 18.4, and Chrome before 128, only have the older,
  // non-standard caretRangeFromPoint.
  if ('caretRangeFromPoint' in document) {
    // oxlint-disable-next-line typescript/no-deprecated
    const range = (document as Document).caretRangeFromPoint(x, y);
    return range
      ? { node: range.startContainer, offset: range.startOffset }
      : null;
  }
  return null;
};

const indexInParent = (node: Node): number =>
  node.parentNode
    ? Array.from(node.parentNode.childNodes).indexOf(node as ChildNode)
    : -1;

/**
 * Selects the page's text from the math to a mouse position outside it, for a
 * drag that starts in the math and ends in the text around it. The selection
 * covers all of the math: when the mouse is after the math, it starts inside
 * the first element (not just before it; see below), and when the mouse is
 * before the math, it starts just after the last element. Returns false when
 * there's no text under the mouse.
 */
const selectTextFromMath = (
  elements: readonly Element[],
  e: MousePosition,
): boolean => {
  const first = elements[0];
  const last = elements[elements.length - 1];
  const parent = first.parentNode;
  const caret = caretFromPoint(e.clientX, e.clientY);
  if (
    !parent ||
    !caret ||
    last.contains(caret.node) ||
    first.contains(caret.node)
  ) {
    return false;
  }
  const selection = document.getSelection();
  if (isAfter(first, e)) {
    // Start inside the SVG rather than just before it, in the parent. Both
    // take in all of the math, but WebKit paints a selection that starts just
    // before an inline SVG as if it started at the beginning of the line: it
    // highlights the text before the math, and tints the SVG under the
    // math's own highlight.
    selection?.setBaseAndExtent(first, 0, caret.node, caret.offset);
  } else {
    selection?.setBaseAndExtent(
      parent,
      indexInParent(last) + 1,
      caret.node,
      caret.offset,
    );
  }
  return true;
};

type Options = {
  readonly row: Editor.types.CharRow;
  // Whether the user can select the math at all.
  readonly selectable: boolean;
  // The SVG the math is drawn in.
  readonly svgRef: React.RefObject<SVGSVGElement | null>;
  // The hidden MathML that follows the SVG, if it's rendered.
  readonly mathmlRef: React.RefObject<Element | null>;
  // Returns the scene that's currently drawn.
  readonly getScene: () => Typesetter.SceneGraph.Scene;
  // How the math is displayed, for the MathML that's copied.
  readonly display: 'block' | 'inline';
};

export type RendererSelection = {
  // What the user has selected, or undefined when nothing is selected. A
  // collapsed selection counts as nothing, because MathView doesn't show
  // a cursor.
  readonly selection: Editor.Selection | undefined;
  // Starts selecting. Undefined when the math isn't selectable.
  readonly onMouseDown: React.MouseEventHandler<SVGSVGElement> | undefined;
  // Selects all of the math. Undefined when the math isn't selectable.
  readonly onDoubleClick: React.MouseEventHandler<SVGSVGElement> | undefined;
  // Select with a long press of a finger or a pen, then a drag. Undefined
  // when the math isn't selectable.
  readonly touch:
    | {
        readonly onPointerDown: React.PointerEventHandler<SVGSVGElement>;
        readonly onPointerMove: React.PointerEventHandler<SVGSVGElement>;
        readonly onPointerUp: React.PointerEventHandler<SVGSVGElement>;
        readonly onPointerCancel: React.PointerEventHandler<SVGSVGElement>;
      }
    | undefined;
};

/**
 * The selection the user makes by dragging across a MathView's math. It
 * uses the editor's selection model, so it follows the math's structure.
 *
 * Like the page's own text selection, it's cleared by a mouse down anywhere
 * else, which also means only one renderer holds a selection at a time. A
 * drag that leaves the math for the text around it turns into a text
 * selection, from the math to the mouse, which takes in all of the math (see
 * native-selection.ts). Where there's no text, it keeps selecting up to the
 * math's edge.
 *
 * Copying while there's a selection puts the selected math on the clipboard,
 * as TeX and as MathML.
 */
export const useRendererSelection = ({
  row,
  selectable,
  svgRef,
  mathmlRef,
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

  const selectAll = (): void =>
    setState((prev) => ({
      ...withRow(prev, row),
      selecting: false,
      selection: Editor.SelectionUtils.selectAll(row),
    }));

  // A long press and drag with a finger or a pen selects too, unless the
  // math is inside a control, as for the mouse.
  const touch = useTouchSelection({
    targetRef: svgRef,
    svgRef,
    getScene,
    dispatch: (action) =>
      setState((prev) => reducer(withRow(prev, row), action)),
    enabled: selectable,
    // Only one selection shows on the page at a time, as with the mouse.
    onStart: () => window.getSelection()?.removeAllRanges(),
    // Selects all of the math, as a double click does.
    onDoubleTap: () => selectAll(),
  });
  const onTouchPointerDown = (e: React.PointerEvent<SVGSVGElement>): void => {
    if (!e.currentTarget.closest(CONTROLS)) {
      touch.onPointerDown(e);
    }
  };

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
      if (isButtonReleased(e)) {
        onUp();
        return;
      }
      const svg = svgRef.current;
      if (!svg) {
        return;
      }
      const elements = [svg, mathmlRef.current].filter(
        (element): element is Element => element !== null,
      );
      if (isOutside(svg, e) && selectTextFromMath(elements, e)) {
        return;
      }
      // Back over the math, or somewhere without text: select inside the
      // math again.
      if (hasTextSelection()) {
        document.getSelection()?.removeAllRanges();
      }
      latestMouse.current.onMouseMove(
        clampToScene(svg, latestGetScene.current(), e),
      );
    };
    const onUp = (): void => {
      latestMouse.current.onMouseUp();
      // A drag that ended in the text around the math left a text selection,
      // which takes in all of the math. The selection inside the math is only
      // kept during the drag, in case the mouse comes back over the math, so
      // clear it now. Otherwise it would come back once the text selection
      // goes, e.g. when it's collapsed with an arrow key.
      if (hasTextSelection()) {
        clear();
      }
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [mouse.mouseDown, svgRef, mathmlRef, clear]);

  const hasSelection =
    selectable && !Editor.SelectionUtils.isCollapsed(current.selection);

  // A mouse down outside the math clears the selection, and so does a text
  // selection made some other way, e.g. with the keyboard. A text selection
  // made by dragging out of this math leaves it be until the drag ends.
  const { mouseDown } = mouse;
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
    const onSelectionChange = (): void => {
      if (!mouseDown && hasTextSelection()) {
        clear();
      }
    };
    document.addEventListener('mousedown', onDown, { capture: true });
    document.addEventListener('selectionchange', onSelectionChange);
    return () => {
      document.removeEventListener('mousedown', onDown, { capture: true });
      document.removeEventListener('selectionchange', onSelectionChange);
    };
  }, [hasSelection, clear, svgRef, mouseDown]);

  // Copying copies the selected math. A text selection, e.g. one made with
  // the keyboard since, is left for the browser to copy.
  const { row: selectedFrom, selection } = current;
  useEffect(() => {
    if (!hasSelection) {
      return;
    }
    const onCopy = (e: ClipboardEvent): void => {
      if (hasTextSelection() || isEditing()) {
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

  // A double click selects all of the math, the way double clicking a word
  // in text selects the word, so it can be copied without dragging across
  // all of it.
  const onDoubleClick = (e: React.MouseEvent<SVGSVGElement>): void => {
    if (e.button !== 0 || e.currentTarget.closest(CONTROLS)) {
      return;
    }
    selectAll();
  };

  return {
    selection: hasSelection ? current.selection : undefined,
    onMouseDown: selectable ? onMouseDown : undefined,
    onDoubleClick: selectable ? onDoubleClick : undefined,
    touch: selectable
      ? {
          onPointerDown: onTouchPointerDown,
          onPointerMove: touch.onPointerMove,
          onPointerUp: touch.onPointerUp,
          onPointerCancel: touch.onPointerCancel,
        }
      : undefined,
  };
};
