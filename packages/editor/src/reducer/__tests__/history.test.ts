import * as b from '../../char/builders';

import { getReducer } from '../reducer';
import * as HistoryUtils from '../history';
import * as SelectionUtils from '../selection-utils';

import type { State } from '../types';

const reducer = getReducer({});

const empty: State = {
  row: b.row([]),
  selecting: false,
  selection: SelectionUtils.makeSelection([], 0),
};

const type = (
  history: HistoryUtils.History,
  chars: string,
): HistoryUtils.History =>
  [...chars].reduce(
    (h, char) =>
      HistoryUtils.push(h, reducer(h.present, { type: 'InsertChar', char })),
    history,
  );

const text = (state: State): string =>
  state.row.children
    .map((node) => (node.type === 'char' ? node.value : '?'))
    .join('');

describe('HistoryUtils', () => {
  it('starts with nothing to undo or redo', () => {
    const history = HistoryUtils.create(empty);
    expect(HistoryUtils.canUndo(history)).toBe(false);
    expect(HistoryUtils.canRedo(history)).toBe(false);
    expect(HistoryUtils.undo(history)).toBe(history);
    expect(HistoryUtils.redo(history)).toBe(history);
  });

  it('undoes and redoes each edit', () => {
    let history = type(HistoryUtils.create(empty), 'xy');
    expect(text(history.present)).toBe('xy');

    history = HistoryUtils.undo(history);
    expect(text(history.present)).toBe('x');
    expect(history.present.selection).toEqual(
      SelectionUtils.makeSelection([], 1),
    );

    history = HistoryUtils.undo(history);
    expect(text(history.present)).toBe('');
    expect(HistoryUtils.canUndo(history)).toBe(false);

    history = HistoryUtils.redo(history);
    history = HistoryUtils.redo(history);
    expect(text(history.present)).toBe('xy');
    expect(HistoryUtils.canRedo(history)).toBe(false);
  });

  it("doesn't add an undo step when only the cursor moves", () => {
    let history = type(HistoryUtils.create(empty), 'xy');
    history = HistoryUtils.push(
      history,
      reducer(history.present, { type: 'ArrowLeft' }),
    );
    expect(history.past).toHaveLength(2);
    expect(history.present.selection).toEqual(
      SelectionUtils.makeSelection([], 1),
    );
  });

  it('restores the cursor from just before the undone edit', () => {
    let history = type(HistoryUtils.create(empty), 'xy');
    history = HistoryUtils.push(
      history,
      reducer(history.present, { type: 'MoveToStart', scope: 'row' }),
    );
    history = type(history, 'a');
    expect(text(history.present)).toBe('axy');

    history = HistoryUtils.undo(history);
    expect(text(history.present)).toBe('xy');
    expect(history.present.selection).toEqual(
      SelectionUtils.makeSelection([], 0),
    );
  });

  it('keeps redo when only the cursor moves, and drops it on an edit', () => {
    let history = HistoryUtils.undo(type(HistoryUtils.create(empty), 'xy'));
    history = HistoryUtils.push(
      history,
      reducer(history.present, { type: 'ArrowLeft' }),
    );
    expect(HistoryUtils.canRedo(history)).toBe(true);

    history = type(history, 'z');
    expect(HistoryUtils.canRedo(history)).toBe(false);
  });

  it('returns the same history when pushing the present', () => {
    const history = HistoryUtils.create(empty);
    expect(HistoryUtils.push(history, history.present)).toBe(history);
  });

  it('keeps at most `limit` undo steps', () => {
    let history = HistoryUtils.create(empty);
    for (const char of 'abcde') {
      history = HistoryUtils.push(
        history,
        reducer(history.present, { type: 'InsertChar', char }),
        3,
      );
    }
    expect(history.past.map(text)).toEqual(['ab', 'abc', 'abcd']);
  });

  // `selecting` isn't part of the content. MathEditor sets it on Shift keydown
  // (StartSelecting) and clears it on Shift keyup (StopSelecting), so it means
  // "Shift is held right now". It still ends up in undo history: typing a
  // capital letter is Shift down, the letter, Shift up, so the state stored as
  // the undo step for that letter was taken while Shift was held. If undo
  // restored that flag, `selecting` would stay true after Shift was released,
  // and plain arrow keys would extend the selection. So undo and redo take the
  // row and cursor from history but keep `selecting` from the present.
  describe('the selecting flag (whether Shift is held)', () => {
    const shiftDown = (history: HistoryUtils.History): HistoryUtils.History =>
      HistoryUtils.push(
        history,
        reducer(history.present, { type: 'StartSelecting' }),
      );
    const shiftUp = (history: HistoryUtils.History): HistoryUtils.History =>
      HistoryUtils.push(
        history,
        reducer(history.present, { type: 'StopSelecting' }),
      );

    it('stays false when undoing a letter typed with Shift', () => {
      // Type a capital X: Shift down, X, Shift up.
      let history = shiftUp(type(shiftDown(HistoryUtils.create(empty)), 'X'));
      expect(text(history.present)).toBe('X');
      expect(history.present.selecting).toBe(false);
      // The undo step was stored while Shift was held.
      expect(history.past[history.past.length - 1].selecting).toBe(true);

      // Mod+Z, with Shift released.
      history = HistoryUtils.undo(history);
      expect(text(history.present)).toBe('');
      expect(history.present.selecting).toBe(false);
    });

    it('stays true when redoing with Mod+Shift+Z', () => {
      let history = HistoryUtils.undo(type(HistoryUtils.create(empty), 'x'));
      expect(history.future[0].selecting).toBe(false);

      // Mod+Shift+Z: Shift is held while redo runs.
      history = HistoryUtils.redo(shiftDown(history));
      expect(text(history.present)).toBe('x');
      expect(history.present.selecting).toBe(true);

      // Releasing Shift clears it as usual.
      history = shiftUp(history);
      expect(history.present.selecting).toBe(false);
    });
  });
});
