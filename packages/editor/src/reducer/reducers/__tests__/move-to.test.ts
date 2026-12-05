import * as b from '../../../char/builders';

import { getReducer } from '../../reducer';
import * as SelectionUtils from '../../selection-utils';

import type { State } from '../../types';

const reducer = getReducer({});

// x + 1/(a+b) with the fraction at index 2. Its numerator is [2, 0] and its
// denominator is [2, 1].
const math = b.row([
  b.char('x'),
  b.char('+'),
  b.frac([b.char('1')], [b.char('a'), b.char('+'), b.char('b')]),
  b.char('y'),
]);

const stateAt = (path: readonly number[], offset: number): State => ({
  row: math,
  selecting: false,
  selection: SelectionUtils.makeSelection(path, offset),
});

describe('MoveToStart', () => {
  it('moves to the start of the current row', () => {
    const newState = reducer(stateAt([2, 1], 2), {
      type: 'MoveToStart',
      scope: 'row',
    });
    expect(newState.selection).toEqual(SelectionUtils.makeSelection([2, 1], 0));
  });

  it('moves to the start of the top-level row', () => {
    const newState = reducer(stateAt([2, 1], 2), {
      type: 'MoveToStart',
      scope: 'top',
    });
    expect(newState.selection).toEqual(SelectionUtils.makeSelection([], 0));
  });

  it('extends the selection to the start of the current row', () => {
    const newState = reducer(stateAt([2, 1], 2), {
      type: 'MoveToStart',
      scope: 'row',
      extend: true,
    });
    expect(newState.selection).toEqual(
      SelectionUtils.makeRangeSelection([2, 1], 2, [2, 1], 0),
    );
    expect(newState.selecting).toBe(false);
  });

  it('extends the selection to the start of the top-level row', () => {
    const newState = reducer(stateAt([2, 1], 2), {
      type: 'MoveToStart',
      scope: 'top',
      extend: true,
    });
    expect(newState.selection).toEqual(
      SelectionUtils.makeRangeSelection([2, 1], 2, [], 0),
    );
    // The whole fraction and everything before it are selected.
    expect(SelectionUtils.getPathAndRange(newState.selection)).toEqual({
      path: [],
      start: 0,
      end: 3,
    });
  });

  it('extends the selection while selecting even without extend', () => {
    const newState = reducer(
      { ...stateAt([], 3), selecting: true },
      { type: 'MoveToStart', scope: 'row' },
    );
    expect(newState.selection).toEqual(
      SelectionUtils.makeRangeSelection([], 3, [], 0),
    );
  });

  it('collapses an existing selection when not extending', () => {
    const state: State = {
      ...stateAt([], 0),
      selection: SelectionUtils.makeRangeSelection([], 1, [], 3),
    };
    const newState = reducer(state, { type: 'MoveToStart', scope: 'row' });
    expect(newState.selection).toEqual(SelectionUtils.makeSelection([], 0));
  });
});

describe('MoveToEnd', () => {
  it('moves to the end of the current row', () => {
    const newState = reducer(stateAt([2, 1], 0), {
      type: 'MoveToEnd',
      scope: 'row',
    });
    expect(newState.selection).toEqual(SelectionUtils.makeSelection([2, 1], 3));
  });

  it('moves to the end of the top-level row', () => {
    const newState = reducer(stateAt([2, 0], 0), {
      type: 'MoveToEnd',
      scope: 'top',
    });
    expect(newState.selection).toEqual(SelectionUtils.makeSelection([], 4));
  });

  it('extends the selection to the end of the current row', () => {
    const newState = reducer(stateAt([2, 1], 1), {
      type: 'MoveToEnd',
      scope: 'row',
      extend: true,
    });
    expect(newState.selection).toEqual(
      SelectionUtils.makeRangeSelection([2, 1], 1, [2, 1], 3),
    );
  });

  it('extends the selection to the end of the top-level row', () => {
    const newState = reducer(stateAt([], 1), {
      type: 'MoveToEnd',
      scope: 'top',
      extend: true,
    });
    expect(newState.selection).toEqual(
      SelectionUtils.makeRangeSelection([], 1, [], 4),
    );
  });
});

describe('ExitRow', () => {
  it('moves forward out of a nested row, to after its node', () => {
    const newState = reducer(stateAt([2, 0], 0), {
      type: 'ExitRow',
      direction: 'forward',
    });
    expect(newState.selection).toEqual(SelectionUtils.makeSelection([], 3));
  });

  it('moves backward out of a nested row, to before its node', () => {
    const newState = reducer(stateAt([2, 1], 3), {
      type: 'ExitRow',
      direction: 'backward',
    });
    expect(newState.selection).toEqual(SelectionUtils.makeSelection([], 2));
  });

  it('moves out one level at a time', () => {
    const nested = b.row([
      b.char('x'),
      b.subsup(undefined, [b.frac([b.char('1')], [b.char('2')])]),
    ]);
    const state: State = {
      row: nested,
      selecting: false,
      selection: SelectionUtils.makeSelection([1, 1, 0, 1], 1),
    };
    const once = reducer(state, { type: 'ExitRow', direction: 'forward' });
    expect(once.selection).toEqual(SelectionUtils.makeSelection([1, 1], 1));
    const twice = reducer(once, { type: 'ExitRow', direction: 'forward' });
    expect(twice.selection).toEqual(SelectionUtils.makeSelection([], 2));
  });

  it('collapses a selection inside the nested row', () => {
    const state: State = {
      ...stateAt([], 0),
      selection: SelectionUtils.makeRangeSelection([2, 1], 0, [2, 1], 2),
    };
    const newState = reducer(state, {
      type: 'ExitRow',
      direction: 'forward',
    });
    expect(newState.selection).toEqual(SelectionUtils.makeSelection([], 3));
  });

  it('returns the same state in the top-level row', () => {
    const state = stateAt([], 1);
    expect(reducer(state, { type: 'ExitRow', direction: 'forward' })).toBe(
      state,
    );
    expect(reducer(state, { type: 'ExitRow', direction: 'backward' })).toBe(
      state,
    );
  });
});

describe('SelectAll', () => {
  it('selects everything from inside a nested row', () => {
    const newState = reducer(stateAt([2, 1], 1), { type: 'SelectAll' });
    expect(newState.selection).toEqual(
      SelectionUtils.makeRangeSelection([], 0, [], 4),
    );
    expect(newState.row).toBe(math);
  });

  it('leaves an empty row with a collapsed selection', () => {
    const state: State = {
      row: b.row([]),
      selecting: false,
      selection: SelectionUtils.makeSelection([], 0),
    };
    const newState = reducer(state, { type: 'SelectAll' });
    expect(SelectionUtils.isCollapsed(newState.selection)).toBe(true);
  });
});

describe('ArrowLeft and ArrowRight with extend', () => {
  it('extends the selection to the right without changing selecting', () => {
    const newState = reducer(stateAt([], 1), {
      type: 'ArrowRight',
      extend: true,
    });
    expect(newState.selection).toEqual(
      SelectionUtils.makeRangeSelection([], 1, [], 2),
    );
    expect(newState.selecting).toBe(false);
  });

  it('extends the selection over a fraction instead of into it', () => {
    const newState = reducer(stateAt([], 2), {
      type: 'ArrowRight',
      extend: true,
    });
    expect(newState.selection).toEqual(
      SelectionUtils.makeRangeSelection([], 2, [], 3),
    );
  });

  it('extends the selection to the left', () => {
    const newState = reducer(stateAt([], 2), {
      type: 'ArrowLeft',
      extend: true,
    });
    expect(newState.selection).toEqual(
      SelectionUtils.makeRangeSelection([], 2, [], 1),
    );
    expect(newState.selecting).toBe(false);
  });

  it('collapses the selection without extend', () => {
    const state: State = {
      ...stateAt([], 0),
      selection: SelectionUtils.makeRangeSelection([], 1, [], 3),
    };
    expect(reducer(state, { type: 'ArrowLeft' }).selection).toEqual(
      SelectionUtils.makeSelection([], 1),
    );
  });
});

describe('MoveByRow', () => {
  const backward = { type: 'MoveByRow', direction: 'backward' } as const;
  const forward = { type: 'MoveByRow', direction: 'forward' } as const;

  it('moves to the start of the current row first', () => {
    const newState = reducer(stateAt([2, 1], 2), backward);
    expect(newState.selection).toEqual(SelectionUtils.makeSelection([2, 1], 0));
  });

  it('keeps going backward: denominator, numerator, then the parent row', () => {
    let state = reducer(stateAt([2, 1], 2), backward);
    expect(state.selection).toEqual(SelectionUtils.makeSelection([2, 1], 0));

    state = reducer(state, backward);
    expect(state.selection).toEqual(SelectionUtils.makeSelection([2, 0], 0));

    state = reducer(state, backward);
    expect(state.selection).toEqual(SelectionUtils.makeSelection([], 0));
  });

  it('keeps going forward: numerator, denominator, then the parent row', () => {
    let state = reducer(stateAt([2, 0], 0), forward);
    expect(state.selection).toEqual(SelectionUtils.makeSelection([2, 0], 1));

    state = reducer(state, forward);
    expect(state.selection).toEqual(SelectionUtils.makeSelection([2, 1], 3));

    state = reducer(state, forward);
    expect(state.selection).toEqual(SelectionUtils.makeSelection([], 4));
  });

  it('returns the same state at the start or end of the top-level row', () => {
    const start = stateAt([], 0);
    expect(reducer(start, backward)).toBe(start);
    const end = stateAt([], 4);
    expect(reducer(end, forward)).toBe(end);
  });

  it('extends the selection, out to the parent row', () => {
    let state = reducer(stateAt([2, 1], 2), { ...backward, extend: true });
    expect(state.selection).toEqual(
      SelectionUtils.makeRangeSelection([2, 1], 2, [2, 1], 0),
    );

    state = reducer(state, { ...backward, extend: true });
    expect(state.selection).toEqual(
      SelectionUtils.makeRangeSelection([2, 1], 2, [], 0),
    );
    expect(state.selecting).toBe(false);
  });
});
