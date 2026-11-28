import * as b from '../../../char/builders';
import { toEqualEditorNode } from '../../../test-util';
import { getReducer } from '../../reducer';
import * as SelectionUtils from '../../selection-utils';

import type { Action, State } from '../../types';

expect.extend({ toEqualEditorNode });

const reducer = getReducer({});
const action: Action = { type: 'Delete' };

describe('Delete', () => {
  it('deletes the char after the cursor and keeps the cursor in place', () => {
    const state: State = {
      row: b.row([b.char('x'), b.char('+'), b.char('y')]),
      selection: SelectionUtils.makeSelection([], 1),
      selecting: false,
    };

    const newState = reducer(state, action);

    expect(newState.row).toEqualEditorNode(b.row([b.char('x'), b.char('y')]));
    expect(newState.selection).toEqual(SelectionUtils.makeSelection([], 1));
  });

  it('deletes the char after the cursor in a nested row', () => {
    const state: State = {
      row: b.row([b.frac([b.char('1'), b.char('2')], [b.char('3')])]),
      selection: SelectionUtils.makeSelection([0, 0], 0),
      selecting: false,
    };

    const newState = reducer(state, action);

    expect(newState.row).toEqualEditorNode(
      b.row([b.frac([b.char('2')], [b.char('3')])]),
    );
    expect(newState.selection).toEqual(SelectionUtils.makeSelection([0, 0], 0));
  });

  it('deletes the selection', () => {
    const state: State = {
      row: b.row([b.char('a'), b.char('b'), b.char('c'), b.char('d')]),
      selection: SelectionUtils.makeRangeSelection([], 1, [], 3),
      selecting: false,
    };

    const newState = reducer(state, action);

    expect(newState.row).toEqualEditorNode(b.row([b.char('a'), b.char('d')]));
    expect(newState.selection).toEqual(SelectionUtils.makeSelection([], 1));
  });

  it('moves into a node after the cursor without deleting it', () => {
    const state: State = {
      row: b.row([b.char('x'), b.frac([b.char('1')], [b.char('2')])]),
      selection: SelectionUtils.makeSelection([], 1),
      selecting: false,
    };

    const newState = reducer(state, action);

    expect(newState.row).toBe(state.row);
    expect(newState.selection).toEqual(SelectionUtils.makeSelection([1, 0], 0));
  });

  it('removes the node at the end of its first part and keeps its contents', () => {
    const state: State = {
      row: b.row([
        b.char('x'),
        b.frac([b.char('1')], [b.char('2')]),
        b.char('y'),
      ]),
      selection: SelectionUtils.makeSelection([1, 0], 1),
      selecting: false,
    };

    const newState = reducer(state, action);

    expect(newState.row).toEqualEditorNode(
      b.row([b.char('x'), b.char('1'), b.char('2'), b.char('y')]),
    );
    // Between the numerator's and the denominator's contents.
    expect(newState.selection).toEqual(SelectionUtils.makeSelection([], 2));
  });

  it('removes the node at the end of its last part and keeps its contents', () => {
    const state: State = {
      row: b.row([b.root(null, [b.char('2')]), b.char('y')]),
      selection: SelectionUtils.makeSelection([0, 1], 1),
      selecting: false,
    };

    const newState = reducer(state, action);

    expect(newState.row).toEqualEditorNode(b.row([b.char('2'), b.char('y')]));
    expect(newState.selection).toEqual(SelectionUtils.makeSelection([], 1));
  });

  it('does nothing at the end of the top-level row', () => {
    const state: State = {
      row: b.row([b.char('x')]),
      selection: SelectionUtils.makeSelection([], 1),
      selecting: false,
    };

    expect(reducer(state, action)).toBe(state);
  });
});
