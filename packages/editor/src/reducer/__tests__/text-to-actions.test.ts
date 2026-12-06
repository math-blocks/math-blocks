import * as b from '../../char/builders';
import { toEqualEditorNode } from '../../test-util';
import { getReducer } from '../reducer';
import * as SelectionUtils from '../selection-utils';
import { charToAction, textToActions } from '../text-to-actions';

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

  it('inserts /, ^ and _ as they are', () => {
    expect(textToActions('/^_')).toEqual([
      { type: 'InsertChar', char: '/' },
      { type: 'InsertChar', char: '^' },
      { type: 'InsertChar', char: '_' },
    ]);
  });

  it('enters a command like \\pm, as typing does', () => {
    expect(textToActions('\\pm ')).toEqual([
      { type: 'Backslash' },
      { type: 'InsertChar', char: 'p' },
      { type: 'InsertChar', char: 'm' },
      { type: 'Space' },
    ]);

    const withCommands = getReducer({ pm: '\u00B1' });
    const state: State = {
      row: b.row([b.char('x')]),
      selection: SelectionUtils.makeSelection([], 1),
      selecting: false,
    };
    const newState = textToActions('\\pm ').reduce(withCommands, state);

    expect(newState.row).toEqualEditorNode(
      b.row([b.char('x'), b.char('\u00B1')]),
    );
    expect(newState.selection).toEqual(SelectionUtils.makeSelection([], 2));
  });

  it("turns whitespace into Space actions, which don't insert anything", () => {
    expect(textToActions(' a \tb\n').map((action) => action.type)).toEqual([
      'Space',
      'InsertChar',
      'Space',
      'Space',
      'InsertChar',
      'Space',
    ]);

    const state: State = {
      row: b.row([]),
      selection: SelectionUtils.makeSelection([], 0),
      selecting: false,
    };
    const newState = textToActions(' a \tb\n').reduce(reducer, state);

    expect(newState.row).toEqualEditorNode(b.row([b.char('a'), b.char('b')]));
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

describe('charToAction', () => {
  it.each([
    ['x', { type: 'InsertChar', char: 'x' }],
    ['-', { type: 'InsertChar', char: '\u2212' }],
    ['*', { type: 'InsertChar', char: '\u00B7' }],
    ['(', { type: 'Parens', char: '(' }],
    ['|', { type: 'Parens', char: '|' }],
    ['\\', { type: 'Backslash' }],
    [' ', { type: 'Space' }],
    ['/', { type: 'InsertChar', char: '/' }],
  ])('maps %j to the action typing it does', (char, action) => {
    expect(charToAction(char)).toEqual(action);
  });
});
