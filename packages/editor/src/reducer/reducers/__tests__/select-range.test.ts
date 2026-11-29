import * as b from '../../../char/builders';
import { getReducer } from '../../reducer';
import * as SelectionUtils from '../../selection-utils';

import type { State } from '../../types';

const reducer = getReducer({});

const state: State = {
  row: b.row([
    b.char('x'),
    b.char('='),
    b.frac([b.char('1')], [b.char('2'), b.char('a')]),
  ]),
  selection: SelectionUtils.makeSelection([], 0),
  selecting: false,
};

describe('SetSelection', () => {
  it('sets a selection in the top-level row', () => {
    const selection = SelectionUtils.makeRangeSelection([], 0, [], 3);

    const newState = reducer(state, { type: 'SetSelection', selection });

    expect(newState.selection).toEqual(selection);
    expect(newState.row).toBe(state.row);
  });

  it('moves the cursor into a nested row', () => {
    const selection = SelectionUtils.makeSelection([2, 1], 2);

    const newState = reducer(state, { type: 'SetSelection', selection });

    expect(newState.selection).toEqual(selection);
  });

  it('keeps the `selecting` flag', () => {
    const selection = SelectionUtils.makeSelection([], 1);

    const newState = reducer(
      { ...state, selecting: true },
      { type: 'SetSelection', selection },
    );

    expect(newState.selecting).toBe(true);
  });

  it.each([
    ['an offset past the end of the row', SelectionUtils.makeSelection([], 4)],
    ['a negative offset', SelectionUtils.makeSelection([], -1)],
    ['a fractional offset', SelectionUtils.makeSelection([], 0.5)],
    [
      'a path to a node that is not a row',
      SelectionUtils.makeSelection([2], 0),
    ],
    ['a path that leads nowhere', SelectionUtils.makeSelection([5, 0], 0)],
    [
      'a valid anchor and an invalid focus',
      SelectionUtils.makeRangeSelection([], 0, [2, 0], 3),
    ],
  ])('ignores %s', (_, selection) => {
    expect(reducer(state, { type: 'SetSelection', selection })).toBe(state);
  });
});
