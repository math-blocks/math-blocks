import type { Mutable } from 'utility-types';

import * as t from '../../char/types';
import * as b from '../../char/builders';
import { NodeType } from '../../shared-types';

import * as PathUtils from '../path-utils';
import * as SelectionUtils from '../selection-utils';

import type { State, Path, Action } from '../types';

const nodesForPath = (root: t.CharRow, path: Path): t.CharNode[] => {
  let node: t.CharNode = root;
  const result: t.CharNode[] = [];
  for (const index of path) {
    if ('children' in node) {
      const nextNode: t.CharNode | null = node.children[index];
      if (!nextNode) {
        throw new Error('invalid path for root');
      }
      node = nextNode;
      result.push(node);
    } else {
      throw new Error('invalid path for root');
    }
  }
  return result;
};

const replaceElement = <T>(
  inArray: readonly T[],
  at: number,
  withElement: T,
): readonly T[] => {
  return [...inArray.slice(0, at), withElement, ...inArray.slice(at + 1)];
};

type Cell = {
  readonly row: number;
  readonly col: number;
  readonly content: t.CharRow | null;
};

const getCellsFromTable = (table: t.CharTable): Cell[] => {
  const cells: Cell[] = [];
  const { colCount, children } = table;

  let index = 0;
  for (let i = 0; i < children.length; i++) {
    const col = index % colCount;
    const row = Math.floor(index / colCount);
    cells[index++] = {
      row,
      col,
      content: children[i],
    };
  }

  return cells;
};

const getChildrenFromCells = (
  cells: readonly Cell[],
  colCount: number,
): t.CharTable['children'] => {
  const children: (t.CharRow | null)[] = [];

  for (const cell of cells) {
    const { row, col, content } = cell;
    const index = row * colCount + col;

    children[index] = content;
  }

  return children;
};

// The most rows or columns InsertMatrix inserts.
const MAX_MATRIX_SIZE = 100;

// The number of rows or columns for InsertMatrix: 2 when it's left out or
// isn't a finite number, such as NaN, and otherwise a whole number from 1 to
// MAX_MATRIX_SIZE. So a bad size can't build a matrix with no cells, the
// wrong number of cells, or so many that building it hangs the editor.
const matrixSize = (size: number | undefined): number =>
  size === undefined || !Number.isFinite(size)
    ? 2
    : Math.min(MAX_MATRIX_SIZE, Math.max(1, Math.floor(size)));

export const matrix = (state: State, action: Action): State => {
  if (action.type === 'InsertMatrix') {
    const rowCount = matrixSize(action.rows);
    const colCount = matrixSize(action.columns);
    // An identity matrix: 1 on the diagonal and 0 everywhere else.
    const cells: t.CharRow[] = [];
    for (let row = 0; row < rowCount; row++) {
      for (let col = 0; col < colCount; col++) {
        cells.push(b.row([b.char(row === col ? '1' : '0')]));
      }
    }
    const newRoot = SelectionUtils.replaceSelection(
      state.row,
      state.selection,
      () =>
        b.matrix(
          cells,
          colCount,
          rowCount,
          action.delimiters === 'brackets'
            ? {
                left: b.char('['),
                right: b.char(']'),
              }
            : {
                left: b.char('('),
                right: b.char(')'),
              },
        ),
    );

    if (newRoot === state.row) {
      return state;
    }

    const { start, path } = SelectionUtils.getPathAndRange(state.selection);

    const newFocus = {
      path: path,
      offset: start + 1,
    };

    return {
      ...state,
      row: newRoot,
      selection: { anchor: newFocus, focus: newFocus },
    };
  }

  const { path } = state.selection.focus;
  const nodes = nodesForPath(state.row, path);
  const matrixPathIndex = nodes.findIndex(
    (node) => node.type === NodeType.Table,
  );

  if (matrixPathIndex === -1) {
    return state;
  }

  const matrix = nodes[matrixPathIndex] as t.CharTable;
  const cellPathIndex = matrixPathIndex + 1;
  const cellIndex = path[cellPathIndex];
  const cursorRow = Math.floor(cellIndex / matrix.colCount);
  const cursorCol = cellIndex % matrix.colCount;

  const matrixOffset = path[matrixPathIndex];
  const matrixParentPath = path.slice(0, matrixPathIndex);
  // Replaces the matrix with `newMatrix`, leaving the rest of its row alone.
  const replaceMatrix = (newMatrix: t.CharTable): t.CharRow =>
    PathUtils.spliceRowAtPath(
      state.row,
      matrixParentPath,
      matrixOffset,
      matrixOffset + 1,
      () => [newMatrix],
    );

  if (action.type === 'AddRow') {
    const cells = getCellsFromTable(matrix) as Mutable<Cell>[];

    const row = action.side === 'above' ? cursorRow : cursorRow + 1;
    for (const cell of cells) {
      if (cell.row >= row) {
        cell.row++;
      }
    }
    for (let col = 0; col < matrix.colCount; col++) {
      cells.push({
        row: row,
        col: col,
        content: b.row([b.char('0')]),
      });
    }

    const newRoot = replaceMatrix({
      ...matrix,
      children: getChildrenFromCells(cells, matrix.colCount),
      rowCount: matrix.rowCount + 1,
    });

    if (newRoot === state.row) {
      return state;
    }

    const { focus } = state.selection;
    const newSelection = SelectionUtils.makeSelection(
      action.side === 'above'
        ? replaceElement(focus.path, cellPathIndex, cellIndex + matrix.colCount)
        : focus.path,
      focus.offset,
    );

    return {
      ...state,
      row: newRoot,
      selection: newSelection,
    };
  }

  if (action.type === 'DeleteRow') {
    const cells = getCellsFromTable(matrix)
      // remove all cells in the current row
      .filter((cell) => cell.row !== cursorRow) as Mutable<Cell>[];

    for (const cell of cells) {
      if (cell.row > cursorRow) {
        // update the row number of all cells after the removed row
        cell.row--;
      }
    }

    const newRoot = replaceMatrix({
      ...matrix,
      children: getChildrenFromCells(cells, matrix.colCount),
      rowCount: matrix.rowCount - 1,
    });

    if (newRoot === state.row) {
      return state;
    }

    const { focus } = state.selection;
    const newCellIndex =
      cursorRow === matrix.rowCount - 1
        ? cellIndex - matrix.colCount
        : cellIndex;
    const newFocus = {
      path: replaceElement(focus.path, cellPathIndex, newCellIndex),
      // TODO: update the offset if the cursor changes which cell it's in
      offset: focus.offset,
    };

    return {
      ...state,
      row: newRoot,
      selection: {
        anchor: newFocus,
        focus: newFocus,
      },
    };
  }

  if (action.type === 'AddColumn') {
    const cells = getCellsFromTable(matrix) as Mutable<Cell>[];

    const col = action.side === 'left' ? cursorCol : cursorCol + 1;
    for (const cell of cells) {
      if (cell.col >= col) {
        cell.col++;
      }
    }
    for (let row = 0; row < matrix.rowCount; row++) {
      cells.push({
        col: col,
        row: row,
        content: b.row([b.char('0')]),
      });
    }

    const newRoot = replaceMatrix({
      ...matrix,
      children: getChildrenFromCells(cells, matrix.colCount + 1),
      colCount: matrix.colCount + 1,
    });

    if (newRoot === state.row) {
      return state;
    }

    const { focus } = state.selection;
    const newCellIndex =
      action.side === 'left'
        ? cellIndex + cursorRow + 1
        : cellIndex + cursorRow;
    const newSelection = SelectionUtils.makeSelection(
      replaceElement(focus.path, cellPathIndex, newCellIndex),
      focus.offset,
    );

    return {
      ...state,
      row: newRoot,
      selection: newSelection,
    };
  }

  if (action.type === 'DeleteColumn') {
    const cells = getCellsFromTable(matrix).filter(
      (cell) => cell.col !== cursorCol,
    ) as Mutable<Cell>[];

    for (const cell of cells) {
      if (cell.col > cursorCol) {
        cell.col--;
      }
    }

    const newRoot = replaceMatrix({
      ...matrix,
      children: getChildrenFromCells(cells, matrix.colCount - 1),
      colCount: matrix.colCount - 1,
    });

    if (newRoot === state.row) {
      return state;
    }

    const { focus } = state.selection;
    const nextCellIndex =
      cursorCol === matrix.colCount - 1
        ? cellIndex - cursorRow - 1
        : cellIndex - cursorRow;
    const newFocus = {
      path: replaceElement(focus.path, cellPathIndex, nextCellIndex),
      // TODO: update the offset if the cursor changes which cell it's in
      offset: focus.offset,
    };

    return {
      ...state,
      row: newRoot,
      selection: {
        anchor: newFocus,
        focus: newFocus,
      },
    };
  }

  return state;
};
