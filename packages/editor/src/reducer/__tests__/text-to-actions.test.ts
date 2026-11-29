import * as b from '../../char/builders';
import { toEqualEditorNode } from '../../test-util';
import { getReducer } from '../reducer';
import * as SelectionUtils from '../selection-utils';
import { textToActions } from '../text-to-actions';

import type { State } from '../types';

expect.extend({ toEqualEditorNode });

const reducer = getReducer({});

describe('textToActions', () => {
  it('inserts each char', () => {
    expect(textToActions('2x')).toEqual([
      { type: 'InsertChar', char: '2' },
      { type: 'InsertChar', char: 'x' },
    ]);
  });

  it('turns - and * into a minus sign and a centered dot, like typing', () => {
    expect(textToActions('-*')).toEqual([
      { type: 'InsertChar', char: '−' },
      { type: 'InsertChar', char: '·' },
    ]);
  });

  it('turns brackets into Parens actions', () => {
    expect(textToActions('(|]')).toEqual([
      { type: 'Parens', char: '(' },
      { type: 'Parens', char: '|' },
      { type: 'Parens', char: ']' },
    ]);
  });

  it('inserts /, ^, _ and \\ as they are', () => {
    expect(textToActions('/^_\\').map((action) => action.type)).toEqual([
      'InsertChar',
      'InsertChar',
      'InsertChar',
      'InsertChar',
    ]);
  });

  it("types a command's name as plain chars, not a command", () => {
    // Typing \pm and a space in MathEditor gives ±, because typing \ starts a
    // command (a Backslash action) and the space finishes it. textToActions
    // inserts \ as a char and skips spaces, so \pm stays as written. To enter
    // a command, apply Backslash, insert its name and apply Space.
    expect(textToActions('\\pm')).toEqual([
      { type: 'InsertChar', char: '\\' },
      { type: 'InsertChar', char: 'p' },
      { type: 'InsertChar', char: 'm' },
    ]);

    const state: State = {
      row: b.row([]),
      selection: SelectionUtils.makeSelection([], 0),
      selecting: false,
    };
    const newState = textToActions('\\pm ').reduce(reducer, state);

    expect(newState.row).toEqualEditorNode(
      b.row([b.char('\\'), b.char('p'), b.char('m')]),
    );
  });

  it('skips whitespace', () => {
    expect(textToActions(' a \tb\n')).toEqual([
      { type: 'InsertChar', char: 'a' },
      { type: 'InsertChar', char: 'b' },
    ]);
  });

  it('keeps chars outside the BMP in one piece', () => {
    expect(textToActions('\u{1D465}')).toEqual([
      { type: 'InsertChar', char: '\u{1D465}' },
    ]);
  });

  it('builds a row when applied with the reducer', () => {
    const state: State = {
      row: b.row([]),
      selection: SelectionUtils.makeSelection([], 0),
      selecting: false,
    };

    const newState = textToActions('x=2a-1').reduce(reducer, state);

    expect(newState.row).toEqualEditorNode(
      b.row([
        b.char('x'),
        b.char('='),
        b.char('2'),
        b.char('a'),
        b.char('−'),
        b.char('1'),
      ]),
    );
    expect(newState.selection).toEqual(SelectionUtils.makeSelection([], 6));
  });
});
