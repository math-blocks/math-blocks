import { NodeType } from '../../../shared-types';
import * as b from '../../../char/builders';

import { toEqualEditorNode } from '../../../test-util';
import * as SelectionUtils from '../../selection-utils';
import { getReducer } from '../../reducer';

import type { Action, State } from '../../types';

expect.extend({ toEqualEditorNode });

const reducer = getReducer({});

describe('matrix', () => {
  describe('InsertMatrix', () => {
    test("no selection, delimiters: 'brackets'", () => {
      const state: State = {
        row: b.row([b.char('x'), b.char('+')]),
        selection: SelectionUtils.makeSelection([], 2),
        selecting: false,
      };
      const action: Action = { type: 'InsertMatrix', delimiters: 'brackets' };

      // Act
      const newState = reducer(state, action);

      // Assert
      expect(newState.row).toEqualEditorNode(
        b.row([
          b.char('x'),
          b.char('+'),
          b.matrix(
            [
              b.row([b.char('1')]),
              b.row([b.char('0')]),
              b.row([b.char('0')]),
              b.row([b.char('1')]),
            ],
            2,
            2,
            { left: b.char('['), right: b.char(']') },
          ),
        ]),
      );
    });

    test('rows and columns set the size of the identity matrix', () => {
      const state: State = {
        row: b.row([b.char('x'), b.char('+')]),
        selection: SelectionUtils.makeSelection([], 2),
        selecting: false,
      };
      const action: Action = {
        type: 'InsertMatrix',
        delimiters: 'brackets',
        rows: 3,
        columns: 3,
      };

      // Act
      const newState = reducer(state, action);

      // Assert
      expect(newState.row).toEqualEditorNode(
        b.row([
          b.char('x'),
          b.char('+'),
          b.matrix(
            [
              b.row([b.char('1')]),
              b.row([b.char('0')]),
              b.row([b.char('0')]),
              b.row([b.char('0')]),
              b.row([b.char('1')]),
              b.row([b.char('0')]),
              b.row([b.char('0')]),
              b.row([b.char('0')]),
              b.row([b.char('1')]),
            ],
            3,
            3,
            { left: b.char('['), right: b.char(']') },
          ),
        ]),
      );
      expect(newState.selection).toEqual(SelectionUtils.makeSelection([], 3));
    });

    test('a matrix that is wider than it is tall', () => {
      const state: State = {
        row: b.row([]),
        selection: SelectionUtils.makeSelection([], 0),
        selecting: false,
      };
      const action: Action = {
        type: 'InsertMatrix',
        delimiters: 'parens',
        rows: 2,
        columns: 3,
      };

      // Act
      const newState = reducer(state, action);

      // Assert
      expect(newState.row).toEqualEditorNode(
        b.row([
          b.matrix(
            [
              b.row([b.char('1')]),
              b.row([b.char('0')]),
              b.row([b.char('0')]),
              b.row([b.char('0')]),
              b.row([b.char('1')]),
              b.row([b.char('0')]),
            ],
            3,
            2,
            { left: b.char('('), right: b.char(')') },
          ),
        ]),
      );
    });

    test.each([
      [0, 3, 1, 3],
      [-2, 2, 1, 2],
      [2.7, 1.2, 2, 1],
      [NaN, 3, 2, 3],
      [Infinity, -Infinity, 2, 2],
      [1000, 1, 100, 1],
    ])(
      'rows: %d, columns: %d inserts a %dx%d matrix',
      (rows, columns, rowCount, colCount) => {
        const state: State = {
          row: b.row([]),
          selection: SelectionUtils.makeSelection([], 0),
          selecting: false,
        };
        const action: Action = {
          type: 'InsertMatrix',
          delimiters: 'brackets',
          rows,
          columns,
        };

        // Act
        const newState = reducer(state, action);

        // Assert
        const matrix = newState.row.children[0];
        if (matrix.type !== NodeType.Table) {
          throw new Error('Expected a matrix');
        }
        expect(matrix.rowCount).toBe(rowCount);
        expect(matrix.colCount).toBe(colCount);
        expect(matrix.children).toHaveLength(rowCount * colCount);
      },
    );

    test("no selection, delimiters: 'parens'", () => {
      const state: State = {
        row: b.row([b.char('x'), b.char('+')]),
        selection: SelectionUtils.makeSelection([], 2),
        selecting: false,
      };
      const action: Action = { type: 'InsertMatrix', delimiters: 'parens' };

      // Act
      const newState = reducer(state, action);

      // Assert
      expect(newState.row).toEqualEditorNode(
        b.row([
          b.char('x'),
          b.char('+'),
          b.matrix(
            [
              b.row([b.char('1')]),
              b.row([b.char('0')]),
              b.row([b.char('0')]),
              b.row([b.char('1')]),
            ],
            2,
            2,
            { left: b.char('('), right: b.char(')') },
          ),
        ]),
      );
    });

    // The 2x2 identity matrix that InsertMatrix inserts, with brackets.
    const identity = (): ReturnType<typeof b.matrix> =>
      b.matrix(
        [
          b.row([b.char('1')]),
          b.row([b.char('0')]),
          b.row([b.char('0')]),
          b.row([b.char('1')]),
        ],
        2,
        2,
        { left: b.char('['), right: b.char(']') },
      );

    test('no selection, between two chars, keeps the char after the cursor', () => {
      const state: State = {
        row: b.row([b.char('a'), b.char('b')]),
        selection: SelectionUtils.makeSelection([], 1),
        selecting: false,
      };
      const action: Action = { type: 'InsertMatrix', delimiters: 'brackets' };

      const newState = reducer(state, action);

      expect(newState.row).toEqualEditorNode(
        b.row([b.char('a'), identity(), b.char('b')]),
      );
      expect(newState.selection.focus).toEqual({ path: [], offset: 2 });
    });

    test('with a selection, replaces only the selected nodes', () => {
      const state: State = {
        row: b.row([b.char('a'), b.char('b'), b.char('c'), b.char('d')]),
        selection: {
          anchor: { path: [], offset: 1 },
          focus: { path: [], offset: 3 },
        },
        selecting: false,
      };
      const action: Action = { type: 'InsertMatrix', delimiters: 'brackets' };

      const newState = reducer(state, action);

      expect(newState.row).toEqualEditorNode(
        b.row([b.char('a'), identity(), b.char('d')]),
      );
      expect(newState.selection.focus).toEqual({ path: [], offset: 2 });
    });
  });

  describe('AddRow', () => {
    test('adding a row above', () => {
      const state: State = {
        row: b.row([
          b.matrix(
            [
              b.row([b.char('a')]),
              b.row([b.char('b')]),
              b.row([b.char('c')]),
              b.row([b.char('d')]),
            ],
            2,
            2,
          ),
        ]),
        selection: SelectionUtils.makeSelection([0, 0], 0),
        selecting: false,
      };

      const newState = reducer(state, { type: 'AddRow', side: 'above' });

      expect(newState.row).toEqualEditorNode(
        b.row([
          b.matrix(
            [
              b.row([b.char('0')]),
              b.row([b.char('0')]),
              b.row([b.char('a')]),
              b.row([b.char('b')]),
              b.row([b.char('c')]),
              b.row([b.char('d')]),
            ],
            2,
            3,
          ),
        ]),
      );
      expect(newState.selection.focus.path).toEqual([0, 2]);
    });

    test('adding a row below', () => {
      const state: State = {
        row: b.row([
          b.matrix(
            [
              b.row([b.char('a')]),
              b.row([b.char('b')]),
              b.row([b.char('c')]),
              b.row([b.char('d')]),
            ],
            2,
            2,
          ),
        ]),
        selection: SelectionUtils.makeSelection([0, 0], 0),
        selecting: false,
      };

      const newState = reducer(state, { type: 'AddRow', side: 'below' });

      expect(newState.row).toEqualEditorNode(
        b.row([
          b.matrix(
            [
              b.row([b.char('a')]),
              b.row([b.char('b')]),
              b.row([b.char('0')]),
              b.row([b.char('0')]),
              b.row([b.char('c')]),
              b.row([b.char('d')]),
            ],
            2,
            3,
          ),
        ]),
      );
      expect(newState.selection.focus.path).toEqual([0, 0]);
    });

    test('adding a row below the last row', () => {
      const state: State = {
        row: b.row([
          b.matrix(
            [
              b.row([b.char('a')]),
              b.row([b.char('b')]),
              b.row([b.char('c')]),
              b.row([b.char('d')]),
            ],
            2,
            2,
          ),
        ]),
        selection: SelectionUtils.makeSelection([0, 3], 0),
        selecting: false,
      };

      const newState = reducer(state, { type: 'AddRow', side: 'below' });

      expect(newState.row).toEqualEditorNode(
        b.row([
          b.matrix(
            [
              b.row([b.char('a')]),
              b.row([b.char('b')]),
              b.row([b.char('c')]),
              b.row([b.char('d')]),
              b.row([b.char('0')]),
              b.row([b.char('0')]),
            ],
            2,
            3,
          ),
        ]),
      );
      expect(newState.selection.focus.path).toEqual([0, 3]);
    });
  });

  describe('AddColumn', () => {
    test('adding a column to the left', () => {
      const state: State = {
        row: b.row([
          b.matrix(
            [
              b.row([b.char('a')]),
              b.row([b.char('b')]),
              b.row([b.char('c')]),
              b.row([b.char('d')]),
            ],
            2,
            2,
          ),
        ]),
        selection: SelectionUtils.makeSelection([0, 0], 0),
        selecting: false,
      };

      const newState = reducer(state, { type: 'AddColumn', side: 'left' });

      expect(newState.row).toEqualEditorNode(
        b.row([
          b.matrix(
            [
              b.row([b.char('0')]),
              b.row([b.char('a')]),
              b.row([b.char('b')]),
              b.row([b.char('0')]),
              b.row([b.char('c')]),
              b.row([b.char('d')]),
            ],
            3,
            2,
          ),
        ]),
      );
      expect(newState.selection.focus.path).toEqual([0, 1]);
    });

    test('adding a column to the right', () => {
      const state: State = {
        row: b.row([
          b.matrix(
            [
              b.row([b.char('a')]),
              b.row([b.char('b')]),
              b.row([b.char('c')]),
              b.row([b.char('d')]),
            ],
            2,
            2,
          ),
        ]),
        selection: SelectionUtils.makeSelection([0, 0], 0),
        selecting: false,
      };

      const newState = reducer(state, { type: 'AddColumn', side: 'right' });

      expect(newState.row).toEqualEditorNode(
        b.row([
          b.matrix(
            [
              b.row([b.char('a')]),
              b.row([b.char('0')]),
              b.row([b.char('b')]),
              b.row([b.char('c')]),
              b.row([b.char('0')]),
              b.row([b.char('d')]),
            ],
            3,
            2,
          ),
        ]),
      );
      expect(newState.selection.focus.path).toEqual([0, 0]);
    });

    test('adding a column to the right of the last column', () => {
      const state: State = {
        row: b.row([
          b.matrix(
            [
              b.row([b.char('a')]),
              b.row([b.char('b')]),
              b.row([b.char('c')]),
              b.row([b.char('d')]),
            ],
            2,
            2,
          ),
        ]),
        selection: SelectionUtils.makeSelection([0, 3], 0),
        selecting: false,
      };

      const newState = reducer(state, { type: 'AddColumn', side: 'right' });

      expect(newState.row).toEqualEditorNode(
        b.row([
          b.matrix(
            [
              b.row([b.char('a')]),
              b.row([b.char('b')]),
              b.row([b.char('0')]),
              b.row([b.char('c')]),
              b.row([b.char('d')]),
              b.row([b.char('0')]),
            ],
            3,
            2,
          ),
        ]),
      );
      expect(newState.selection.focus.path).toEqual([0, 4]);
    });
  });

  describe('DeleteRow', () => {
    test('deleting the first row', () => {
      const state: State = {
        row: b.row([
          b.matrix(
            [
              b.row([b.char('a')]),
              b.row([b.char('b')]),
              b.row([b.char('c')]),
              b.row([b.char('d')]),
            ],
            2,
            2,
          ),
        ]),
        selection: SelectionUtils.makeSelection([0, 0], 0),
        selecting: false,
      };

      const newState = reducer(state, { type: 'DeleteRow' });

      expect(newState.row).toEqualEditorNode(
        b.row([b.matrix([b.row([b.char('c')]), b.row([b.char('d')])], 2, 1)]),
      );
      expect(newState.selection.focus.path).toEqual([0, 0]);
    });

    test('deleting the last row', () => {
      const state: State = {
        row: b.row([
          b.matrix(
            [
              b.row([b.char('a')]),
              b.row([b.char('b')]),
              b.row([b.char('c')]),
              b.row([b.char('d')]),
            ],
            2,
            2,
          ),
        ]),
        selection: SelectionUtils.makeSelection([0, 3], 0),
        selecting: false,
      };

      const newState = reducer(state, { type: 'DeleteRow' });

      expect(newState.row).toEqualEditorNode(
        b.row([b.matrix([b.row([b.char('a')]), b.row([b.char('b')])], 2, 1)]),
      );
      expect(newState.selection.focus.path).toEqual([0, 1]);
    });
  });

  describe('DeleteColumn', () => {
    test('deleting the first column', () => {
      const state: State = {
        row: b.row([
          b.matrix(
            [
              b.row([b.char('a')]),
              b.row([b.char('b')]),
              b.row([b.char('c')]),
              b.row([b.char('d')]),
            ],
            2,
            2,
          ),
        ]),
        selection: SelectionUtils.makeSelection([0, 0], 0),
        selecting: false,
      };

      const newState = reducer(state, { type: 'DeleteColumn' });

      expect(newState.row).toEqualEditorNode(
        b.row([b.matrix([b.row([b.char('b')]), b.row([b.char('d')])], 1, 2)]),
      );
      expect(newState.selection.focus.path).toEqual([0, 0]);
    });

    test('deleting the last row', () => {
      const state: State = {
        row: b.row([
          b.matrix(
            [
              b.row([b.char('a')]),
              b.row([b.char('b')]),
              b.row([b.char('c')]),
              b.row([b.char('d')]),
            ],
            2,
            2,
          ),
        ]),
        selection: SelectionUtils.makeSelection([0, 3], 0),
        selecting: false,
      };

      const newState = reducer(state, { type: 'DeleteColumn' });

      expect(newState.row).toEqualEditorNode(
        b.row([b.matrix([b.row([b.char('a')]), b.row([b.char('c')])], 1, 2)]),
      );
      expect(newState.selection.focus.path).toEqual([0, 1]);
    });
  });

  // The row and column actions replace the matrix node, so the nodes on
  // either side of it must stay put.
  describe('with nodes before and after the matrix', () => {
    const matrix2x2 = (): ReturnType<typeof b.matrix> =>
      b.matrix(
        [
          b.row([b.char('a')]),
          b.row([b.char('b')]),
          b.row([b.char('c')]),
          b.row([b.char('d')]),
        ],
        2,
        2,
      );

    test('AddRow keeps the neighbouring nodes', () => {
      const state: State = {
        row: b.row([b.char('x'), matrix2x2(), b.char('y')]),
        selection: SelectionUtils.makeSelection([1, 0], 0),
        selecting: false,
      };

      const newState = reducer(state, { type: 'AddRow', side: 'below' });

      expect(newState.row).toEqualEditorNode(
        b.row([
          b.char('x'),
          b.matrix(
            [
              b.row([b.char('a')]),
              b.row([b.char('b')]),
              b.row([b.char('0')]),
              b.row([b.char('0')]),
              b.row([b.char('c')]),
              b.row([b.char('d')]),
            ],
            2,
            3,
          ),
          b.char('y'),
        ]),
      );
    });

    test('DeleteColumn keeps the neighbouring nodes', () => {
      const state: State = {
        row: b.row([b.char('x'), matrix2x2(), b.char('y')]),
        selection: SelectionUtils.makeSelection([1, 0], 0),
        selecting: false,
      };

      const newState = reducer(state, { type: 'DeleteColumn' });

      expect(newState.row).toEqualEditorNode(
        b.row([
          b.char('x'),
          b.matrix([b.row([b.char('b')]), b.row([b.char('d')])], 1, 2),
          b.char('y'),
        ]),
      );
    });
  });
});
