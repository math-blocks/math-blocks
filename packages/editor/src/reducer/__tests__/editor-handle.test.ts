import * as b from '../../char/builders';

import { getReducer } from '../reducer';
import { runCommand } from '../commands';
import { createEditorHandle } from '../editor-handle';
import * as HistoryUtils from '../history';
import * as SelectionUtils from '../selection-utils';

import type { History } from '../history';
import type { State } from '../types';

const reducer = getReducer({});

const text = (state: State): string =>
  state.row.children
    .map((node) => (node.type === 'char' ? node.value : node.type))
    .join('');

const historyOf = (chars: string, offset = chars.length): History =>
  HistoryUtils.create({
    row: b.row([...chars].map((char) => b.char(char))),
    selecting: false,
    selection: SelectionUtils.makeSelection([], offset),
  });

describe('runCommand', () => {
  test("applies the command's action with the given reducer", () => {
    const history = runCommand(historyOf('ab'), 'moveLeft', reducer);
    expect(history.present.selection.focus.offset).toBe(1);
    expect(text(history.present)).toBe('ab');
  });

  test('extends the selection', () => {
    const history = runCommand(historyOf('ab'), 'extendToStart', reducer);
    expect(SelectionUtils.getPathAndRange(history.present.selection)).toEqual({
      path: [],
      start: 0,
      end: 2,
    });
  });

  test('inserts structures', () => {
    const history = runCommand(historyOf('x'), 'insertSuperscript', reducer);
    expect(text(history.present)).toBe('xsubsup');
  });

  test('undo and redo use the history, not the reducer', () => {
    const deleted = runCommand(historyOf('ab'), 'deleteBackward', reducer);
    expect(text(deleted.present)).toBe('a');
    const undone = runCommand(deleted, 'undo', reducer);
    expect(text(undone.present)).toBe('ab');
    expect(text(runCommand(undone, 'redo', reducer).present)).toBe('a');
  });

  test('returns the same history when nothing changes', () => {
    const history = historyOf('ab');
    expect(runCommand(history, 'undo', reducer)).toBe(history);
    expect(runCommand(history, 'exitRowForward', reducer)).toBe(history);
  });
});

describe('createEditorHandle', () => {
  const setup = (
    initial: History,
  ): {
    handle: ReturnType<typeof createEditorHandle>;
    changes: State[];
    current: () => History;
  } => {
    let history = initial;
    const changes: State[] = [];
    const handle = createEditorHandle({
      getHistory: () => history,
      setHistory: (newHistory) => {
        history = newHistory;
      },
      onChange: (state) => changes.push(state),
      reducer,
    });
    return { handle, changes, current: () => history };
  };

  test('insert types text at the cursor as one undo step', () => {
    const { handle, changes } = setup(historyOf(''));
    const state = handle.insert('x+1');
    expect(text(state)).toBe('x+1');
    expect(changes).toEqual([state]);
    expect(handle.canUndo()).toBe(true);
    expect(text(handle.run('undo'))).toBe('');
    expect(handle.canRedo()).toBe(true);
  });

  test('apply runs several actions as one update', () => {
    const { handle, changes } = setup(historyOf('ab'));
    const state = handle.apply([{ type: 'ArrowLeft' }, { type: 'Backspace' }]);
    expect(text(state)).toBe('b');
    expect(changes).toHaveLength(1);
  });

  test('each call sees the state the last one left', () => {
    const { handle, current } = setup(historyOf(''));
    handle.insert('a');
    handle.insert('b');
    expect(text(handle.getState())).toBe('ab');
    expect(handle.getState()).toBe(current().present);
  });

  test("doesn't call onChange when nothing changes", () => {
    const { handle, changes } = setup(historyOf('ab'));
    handle.run('undo');
    handle.apply([]);
    expect(changes).toEqual([]);
  });
});
