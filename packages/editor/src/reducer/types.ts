import * as types from '../char/types';

export type Path = readonly number[];

export type Selection = {
  readonly anchor: {
    readonly path: Path;
    readonly offset: number;
  };
  readonly focus: {
    readonly path: Path;
    readonly offset: number;
  };
};

export type State = {
  readonly row: types.CharRow;
  readonly selecting: boolean;
  readonly selection: Selection;
};

export type MatrixActions =
  | {
      readonly type: 'InsertMatrix';
      readonly delimiters: 'brackets' | 'parens';
      // The size of the identity matrix to insert. Each defaults to 2, also
      // when it isn't a finite number, and is otherwise rounded down to a
      // whole number from 1 to 100.
      readonly rows?: number;
      readonly columns?: number;
    }
  | {
      readonly type: 'AddRow';
      readonly side: 'above' | 'below';
    }
  | {
      readonly type: 'AddColumn';
      readonly side: 'left' | 'right';
    }
  | {
      readonly type: 'DeleteRow';
    }
  | {
      readonly type: 'DeleteColumn';
    };

/**
 * Which row `MoveToStart` and `MoveToEnd` move within: the row the cursor is
 * in (`'row'`), such as a numerator or an exponent, or the top-level row
 * (`'top'`), which holds everything in the editor.
 */
export type MoveScope = 'row' | 'top';

export type Action =
  // `extend: true` moves the selection's focus and keeps its anchor, as when
  // `selecting` is set. Otherwise the selection collapses, as for a plain
  // arrow key.
  | { readonly type: 'ArrowLeft'; readonly extend?: boolean }
  | { readonly type: 'ArrowRight'; readonly extend?: boolean }
  // Move to the start or end of the current row or of the top-level row.
  | {
      readonly type: 'MoveToStart';
      readonly scope: MoveScope;
      readonly extend?: boolean;
    }
  | {
      readonly type: 'MoveToEnd';
      readonly scope: MoveScope;
      readonly extend?: boolean;
    }
  // Move out of the row the cursor is in, to just after (`'forward'`) or just
  // before (`'backward'`) the node that contains it, such as a fraction. Does
  // nothing, and returns the same state, when the cursor is in the top-level
  // row.
  | { readonly type: 'ExitRow'; readonly direction: 'forward' | 'backward' }
  // Move by row, the way moving by word works in a text field: to the start
  // (`'backward'`) or end (`'forward'`) of the current row, or, when the
  // cursor is already there, into the previous or next row and to its start
  // or end. Pressed repeatedly, it visits each row in turn.
  | {
      readonly type: 'MoveByRow';
      readonly direction: 'forward' | 'backward';
      readonly extend?: boolean;
    }
  // Select everything in the top-level row.
  | { readonly type: 'SelectAll' }
  | { readonly type: 'ArrowUp' }
  | { readonly type: 'ArrowDown' }
  | { readonly type: 'Backspace' }
  // Delete forward, like the Delete key: the selection, the char after the
  // cursor, or, at the end of a part such as a numerator, the node around it
  // (keeping its contents). Before another node, it moves into it.
  | { readonly type: 'Delete' }
  | { readonly type: 'Subscript' }
  | { readonly type: 'Superscript' }
  | {
      readonly type: 'Parens';
      readonly char: '(' | ')' | '[' | ']' | '{' | '}' | '|';
    }
  | { readonly type: 'Backslash' }
  | { readonly type: 'Space' }
  | { readonly type: 'Fraction' }
  // Inserts a square root, or with `index: true`, a root with an empty index
  // (an nth root) and the cursor in the index. A selection becomes the
  // radicand.
  | { readonly type: 'Root'; readonly index?: boolean }
  | {
      readonly type: 'InsertChar';
      readonly char: string;
    }
  // Inserts the nodes of `row` at the cursor, or in place of the selection,
  // e.g. for a paste. The nodes go in as they are, so give each insert nodes
  // of its own, with their own IDs, such as a row that was just parsed.
  | {
      readonly type: 'InsertRow';
      readonly row: types.CharRow;
    }
  | { readonly type: 'StartSelecting' }
  | { readonly type: 'StopSelecting' }
  // Sets the selection, or the cursor when its anchor and focus are the same.
  // Each end's `path` must lead to a row and its `offset` must be within that
  // row, or the state stays the same. Doesn't change `selecting`.
  | { readonly type: 'SetSelection'; readonly selection: Selection }
  | {
      readonly type: 'UpdateSelection';
      readonly intersections: readonly Intersection[];
      readonly selecting: boolean;
    }
  // Formatting actions
  // Colors the selection. `null` removes its color.
  | {
      readonly type: 'Color';
      readonly color: string | null;
    }
  | { readonly type: 'Cancel' }
  | { readonly type: 'Uncancel' }
  | MatrixActions;

type Side = 'left' | 'right';
export type Intersection =
  | { readonly type: 'content'; readonly id: number; readonly side: Side }
  | { readonly type: 'padding'; readonly flag: 'start' | 'end' };
