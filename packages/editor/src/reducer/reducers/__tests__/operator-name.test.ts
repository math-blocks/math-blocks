import * as b from '../../../char/builders';
import { toEqualEditorNode } from '../../../test-util';
import { getReducer } from '../../reducer';
import * as SelectionUtils from '../../selection-utils';

import type { Action, State } from '../../types';

expect.extend({ toEqualEditorNode });

const reducer = getReducer({});

// `x + sin y`, with the cursor at the given offset.
const stateAt = (anchor: number, focus = anchor): State => ({
  row: b.row([b.char('x'), b.char('+'), b.operatorName('sin'), b.char('y')]),
  selection: {
    anchor: { path: [], offset: anchor },
    focus: { path: [], offset: focus },
  },
  selecting: anchor !== focus,
});

const run = (state: State, ...actions: Action[]): State =>
  actions.reduce(reducer, state);

describe('an operator name', () => {
  it('ArrowRight moves over the whole name at once', () => {
    const state = run(stateAt(2), { type: 'ArrowRight' });
    expect(state.selection).toEqual(SelectionUtils.makeSelection([], 3));
  });

  it('ArrowLeft moves over the whole name at once', () => {
    const state = run(stateAt(3), { type: 'ArrowLeft' });
    expect(state.selection).toEqual(SelectionUtils.makeSelection([], 2));
  });

  it('Backspace deletes the whole name', () => {
    const state = run(stateAt(3), { type: 'Backspace' });
    expect(state.row).toEqualEditorNode(
      b.row([b.char('x'), b.char('+'), b.char('y')]),
    );
    expect(state.selection).toEqual(SelectionUtils.makeSelection([], 2));
  });

  it('Delete deletes the whole name', () => {
    const state = run(stateAt(2), { type: 'Delete' });
    expect(state.row).toEqualEditorNode(
      b.row([b.char('x'), b.char('+'), b.char('y')]),
    );
  });

  it('can be selected and replaced by typing', () => {
    const state = run(stateAt(2, 3), { type: 'InsertChar', char: 'z' });
    expect(state.row).toEqualEditorNode(
      b.row([b.char('x'), b.char('+'), b.char('z'), b.char('y')]),
    );
  });

  it('can be the numerator of a fraction', () => {
    const state = run(stateAt(3), { type: 'Fraction' });
    const [, , frac] = state.row.children;
    expect(frac.type).toBe('frac');
    if (frac.type === 'frac') {
      expect(frac.children[0]).toEqualEditorNode(
        b.row([b.operatorName('sin')]),
      );
    }
  });

  it('can be coloured', () => {
    const state = run(stateAt(2, 3), { type: 'Color', color: 'red' });
    expect(state.row.children[2]).toMatchObject({
      type: 'operatorName',
      value: 'sin',
      style: { color: 'red' },
    });
  });
});
