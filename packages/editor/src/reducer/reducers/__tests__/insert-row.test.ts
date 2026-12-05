import * as b from '../../../char/builders';
import { toEqualEditorNode } from '../../../test-util';
import { getReducer } from '../../reducer';
import * as SelectionUtils from '../../selection-utils';

import type { State } from '../../types';
import type { CharRow } from '../../../char/types';

expect.extend({ toEqualEditorNode });

const reducer = getReducer({});

// 2x+(a+b)/c
const math = (): CharRow =>
  b.row([
    b.char('2'),
    b.char('x'),
    b.char('+'),
    b.frac([b.char('a'), b.char('+'), b.char('b')], [b.char('c')]),
  ]);

// y^2
const pasted = (): CharRow =>
  b.row([b.char('y'), b.subsup(undefined, [b.char('2')])]);

const insert = (selection: State['selection']): State =>
  reducer(
    { row: math(), selection, selecting: false },
    { type: 'InsertRow', row: pasted() },
  );

describe('InsertRow', () => {
  test('inserts the nodes at the cursor and moves the cursor after them', () => {
    const state = insert(SelectionUtils.makeSelection([], 1));

    expect(state.row).toEqualEditorNode(
      b.row([
        b.char('2'),
        b.char('y'),
        b.subsup(undefined, [b.char('2')]),
        b.char('x'),
        b.char('+'),
        b.frac([b.char('a'), b.char('+'), b.char('b')], [b.char('c')]),
      ]),
    );
    expect(state.selection).toEqual(SelectionUtils.makeSelection([], 3));
  });

  test('inserts into the row the cursor is in', () => {
    const state = insert(SelectionUtils.makeSelection([3, 1], 1));

    expect(state.row).toEqualEditorNode(
      b.row([
        b.char('2'),
        b.char('x'),
        b.char('+'),
        b.frac(
          [b.char('a'), b.char('+'), b.char('b')],
          [b.char('c'), b.char('y'), b.subsup(undefined, [b.char('2')])],
        ),
      ]),
    );
    expect(state.selection).toEqual(SelectionUtils.makeSelection([3, 1], 3));
  });

  test('replaces the selection', () => {
    const state = insert(SelectionUtils.makeRangeSelection([], 2, [], 0));

    expect(state.row).toEqualEditorNode(
      b.row([
        b.char('y'),
        b.subsup(undefined, [b.char('2')]),
        b.char('+'),
        b.frac([b.char('a'), b.char('+'), b.char('b')], [b.char('c')]),
      ]),
    );
    expect(state.selection).toEqual(SelectionUtils.makeSelection([], 2));
  });

  test('replaces a selection that crosses into a fraction, fraction and all', () => {
    const state = insert(SelectionUtils.makeRangeSelection([], 1, [3, 0], 1));

    expect(state.row).toEqualEditorNode(
      b.row([b.char('2'), b.char('y'), b.subsup(undefined, [b.char('2')])]),
    );
    expect(state.selection).toEqual(SelectionUtils.makeSelection([], 3));
  });

  test('an empty row deletes the selection', () => {
    const state = reducer(
      {
        row: math(),
        selection: SelectionUtils.makeRangeSelection([], 0, [], 2),
        selecting: false,
      },
      { type: 'InsertRow', row: b.row([]) },
    );

    expect(state.row).toEqualEditorNode(
      b.row([
        b.char('+'),
        b.frac([b.char('a'), b.char('+'), b.char('b')], [b.char('c')]),
      ]),
    );
    expect(state.selection).toEqual(SelectionUtils.makeSelection([], 0));
  });

  test('an empty row at the cursor changes nothing', () => {
    const before: State = {
      row: math(),
      selection: SelectionUtils.makeSelection([], 1),
      selecting: false,
    };

    expect(reducer(before, { type: 'InsertRow', row: b.row([]) })).toBe(before);
  });
});
