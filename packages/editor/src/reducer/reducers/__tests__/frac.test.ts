import * as b from '../../../char/builders';

import { toEqualEditorNode } from '../../../test-util';
import { getReducer } from '../../reducer';
import * as SelectionUtils from '../../selection-utils';
import { textToActions } from '../../text-to-actions';

import type { CharNode } from '../../../char/types';
import type { Action, State } from '../../types';

expect.extend({ toEqualEditorNode });

const reducer = getReducer({});

describe('frac', () => {
  describe('without selection', () => {
    it('should insert a frac with the preceeding number becoming the numerator', () => {
      // Arrange
      const state: State = {
        row: b.row([
          b.char('1'),
          b.char('2'),
          b.char('3'),
          b.char('+'),
          b.char('x'),
        ]),
        selection: SelectionUtils.makeSelection([], 3),
        selecting: false,
      };
      const action: Action = { type: 'Fraction' };

      // Act
      const newState = reducer(state, action);

      // Assert
      expect(newState.row).toEqualEditorNode(
        b.row([
          b.frac([b.char('1'), b.char('2'), b.char('3')], []),
          b.char('+'),
          b.char('x'),
        ]),
      );
    });

    it('should stop at operators', () => {
      // Arrange
      const state: State = {
        row: b.row([
          b.char('1'),
          b.char('+'),
          b.char('2'),
          b.char('+'),
          b.char('x'),
        ]),
        selection: SelectionUtils.makeSelection([], 3),
        selecting: false,
      };
      const action: Action = { type: 'Fraction' };

      // Act
      const newState = reducer(state, action);

      // Assert
      expect(newState.row).toEqualEditorNode(
        b.row([
          b.char('1'),
          b.char('+'),
          b.frac([b.char('2')], []),
          b.char('+'),
          b.char('x'),
        ]),
      );
    });

    it('should move the cursor to be the denominator', () => {
      // Arrange
      const state: State = {
        row: b.row([b.char('a'), b.char('+'), b.char('c')]),
        selection: SelectionUtils.makeSelection([], 1),
        selecting: false,
      };
      const action: Action = { type: 'Fraction' };

      // Act
      const newState = reducer(state, action);

      // Assert
      expect(newState.selection).toEqual(
        SelectionUtils.makeSelection([0, 1], 0),
      );
    });
    it('should insert an empty fraction when there is no numerator to take', () => {
      // Arrange
      const state: State = {
        row: b.row([b.char('x'), b.char('=')]),
        selection: SelectionUtils.makeSelection([], 2),
        selecting: false,
      };
      const action: Action = { type: 'Fraction' };

      // Act
      const newState = reducer(state, action);

      // Assert
      expect(newState.row).toEqualEditorNode(
        b.row([b.char('x'), b.char('='), b.frac([], [])]),
      );
      expect(newState.selection).toEqual(
        SelectionUtils.makeSelection([2, 0], 0),
      );
    });

    it('should insert an empty fraction at the start of a nested row', () => {
      // Arrange
      // A square root with no index (null) gives a nested row: its radicand,
      // at path [0, 1], with the cursor at its start.
      const state: State = {
        row: b.row([b.root(null, [b.char('x')])]),
        selection: SelectionUtils.makeSelection([0, 1], 0),
        selecting: false,
      };
      const action: Action = { type: 'Fraction' };

      // Act
      const newState = reducer(state, action);

      // Assert
      expect(newState.row).toEqualEditorNode(
        b.row([b.root(null, [b.frac([], []), b.char('x')])]),
      );
      expect(newState.selection).toEqual(
        SelectionUtils.makeSelection([0, 1, 0, 0], 0),
      );
    });

    it.each([
      ['\u00F7', '\\div'],
      ['\u2213', '\\mp'],
      ['\u2208', '\\in'],
      ['\u2209', '\\notin'],
      ['\u220B', '\\ni'],
      ['\u2282', '\\subset'],
      ['\u2283', '\\supset'],
      ['\u2286', '\\subseteq'],
      ['\u2287', '\\supseteq'],
      ['\u2248', '\\approx'],
      ['\u2261', '\\equiv'],
      ['\u223C', '\\sim'],
      [',', 'comma'],
      [';', 'semicolon'],
      [':', 'colon'],
    ])('should stop at %s (%s)', (char) => {
      // Arrange
      const state: State = {
        row: b.row([b.char('a'), b.char(char), b.char('b')]),
        selection: SelectionUtils.makeSelection([], 3),
        selecting: false,
      };
      const action: Action = { type: 'Fraction' };

      // Act
      const newState = reducer(state, action);

      // Assert
      expect(newState.row).toEqualEditorNode(
        b.row([b.char('a'), b.char(char), b.frac([b.char('b')], [])]),
      );
      expect(newState.selection).toEqual(
        SelectionUtils.makeSelection([2, 1], 0),
      );
    });

    it('should stop at a comma inside parentheses', () => {
      // Arrange
      // `(a,b` with the cursor after `b`, as typed with an unclosed `(`.
      const state: State = {
        row: b.row([b.char('('), b.char('a'), b.char(','), b.char('b')]),
        selection: SelectionUtils.makeSelection([], 4),
        selecting: false,
      };
      const action: Action = { type: 'Fraction' };

      // Act
      const newState = reducer(state, action);

      // Assert
      expect(newState.row).toEqualEditorNode(
        b.row([
          b.char('('),
          b.char('a'),
          b.char(','),
          b.frac([b.char('b')], []),
        ]),
      );
    });
  });

  describe('after a large operator', () => {
    // The ∑ char and the 'subsup' with its limits that typing
    // `\sum_{i=0}^{\infty}` makes in MathEditor.
    const sum = (): CharNode[] => [
      b.char('∑'),
      b.subsup([b.char('i'), b.char('='), b.char('0')], [b.char('∞')]),
    ];

    // Presses '/' with the cursor at the end of `nodes`.
    const pressSlash = (nodes: readonly CharNode[]): State =>
      reducer(
        {
          row: b.row(nodes),
          selection: SelectionUtils.makeSelection([], nodes.length),
          selecting: false,
        },
        { type: 'Fraction' },
      );

    it('should only take the summand as the numerator', () => {
      const newState = pressSlash([...sum(), b.char('1')]);

      expect(newState.row).toEqualEditorNode(
        b.row([...sum(), b.frac([b.char('1')], [])]),
      );
      expect(newState.selection).toEqual(
        SelectionUtils.makeSelection([2, 1], 0),
      );
    });

    it('should take an implicit product, the way it does after +', () => {
      const newState = pressSlash([...sum(), b.char('2'), b.char('i')]);

      expect(newState.row).toEqualEditorNode(
        b.row([...sum(), b.frac([b.char('2'), b.char('i')], [])]),
      );
    });

    it('should stop at a large operator without limits', () => {
      const newState = pressSlash([b.char('∑'), b.char('1')]);

      expect(newState.row).toEqualEditorNode(
        b.row([b.char('∑'), b.frac([b.char('1')], [])]),
      );
    });

    it('should stop at a large operator with only a lower limit', () => {
      const lower = b.subsup([b.char('i')], undefined);
      const newState = pressSlash([b.char('∑'), lower, b.char('1')]);

      expect(newState.row).toEqualEditorNode(
        b.row([
          b.char('∑'),
          b.subsup([b.char('i')], undefined),
          b.frac([b.char('1')], []),
        ]),
      );
    });

    it('should stop at a limits node', () => {
      const op = (): CharNode =>
        b.limits(b.char('∑'), [b.char('i')], [b.char('n')]);
      const newState = pressSlash([op(), b.char('1')]);

      expect(newState.row).toEqualEditorNode(
        b.row([op(), b.frac([b.char('1')], [])]),
      );
    });

    it.each([
      ['∏', '\\prod'],
      ['∫', '\\int'],
      ['∬', '\\iint'],
      ['∭', '\\iiint'],
      ['lim', '\\lim'],
      ['liminf', '\\liminf'],
      ['limsup', '\\limsup'],
    ])('should stop at %s (%s)', (op) => {
      const lower = (): CharNode => b.subsup([b.char('x')], undefined);
      const newState = pressSlash([b.char(op), lower(), b.char('y')]);

      expect(newState.row).toEqualEditorNode(
        b.row([b.char(op), lower(), b.frac([b.char('y')], [])]),
      );
    });

    it('should take dx when the cursor is after it', () => {
      const newState = pressSlash([
        b.char('∫'),
        b.char('x'),
        b.char('d'),
        b.char('x'),
      ]);

      expect(newState.row).toEqualEditorNode(
        b.row([
          b.char('∫'),
          b.frac([b.char('x'), b.char('d'), b.char('x')], []),
        ]),
      );
    });

    it('should leave dx alone when the cursor is before it', () => {
      const newState = reducer(
        {
          row: b.row([b.char('∫'), b.char('x'), b.char('d'), b.char('x')]),
          selection: SelectionUtils.makeSelection([], 2),
          selecting: false,
        },
        { type: 'Fraction' },
      );

      expect(newState.row).toEqualEditorNode(
        b.row([
          b.char('∫'),
          b.frac([b.char('x')], []),
          b.char('d'),
          b.char('x'),
        ]),
      );
    });

    it('should insert an empty fraction right after the operator', () => {
      const newState = pressSlash(sum());

      expect(newState.row).toEqualEditorNode(b.row([...sum(), b.frac([], [])]));
      // The cursor goes in the empty numerator.
      expect(newState.selection).toEqual(
        SelectionUtils.makeSelection([2, 0], 0),
      );
    });

    it('should take a summand in parentheses', () => {
      const parens = (): CharNode =>
        b.delimited(
          [b.char('i'), b.char('+'), b.char('1')],
          b.char('('),
          b.char(')'),
        );
      const newState = pressSlash([...sum(), parens()]);

      expect(newState.row).toEqualEditorNode(
        b.row([...sum(), b.frac([parens()], [])]),
      );
    });

    it('should only take the summand of the last of two sums', () => {
      const newState = pressSlash([...sum(), ...sum(), b.char('1')]);

      expect(newState.row).toEqualEditorNode(
        b.row([...sum(), ...sum(), b.frac([b.char('1')], [])]),
      );
    });

    it('should still take a power as the numerator', () => {
      const newState = pressSlash([
        b.char('x'),
        b.subsup(undefined, [b.char('2')]),
      ]);

      expect(newState.row).toEqualEditorNode(
        b.row([b.frac([b.char('x'), b.subsup(undefined, [b.char('2')])], [])]),
      );
    });
  });

  describe('after an explicit product', () => {
    // Types `text` with the cursor ending up after it, then presses `/`. `*`
    // types a middle dot (U+00B7); \cdot and \times insert U+22C5 and U+00D7.
    const typeThenSlash = (text: string): State =>
      [...textToActions(text), { type: 'Fraction' } as const].reduce(reducer, {
        row: b.row([]),
        selection: SelectionUtils.makeSelection([], 0),
        selecting: false,
      });

    it.each([
      ['1*5', [b.char('1'), b.char('\u00B7')], [b.char('5')]],
      ['2*3x', [b.char('2'), b.char('\u00B7')], [b.char('3'), b.char('x')]],
      [
        'a+b*c',
        [b.char('a'), b.char('+'), b.char('b'), b.char('\u00B7')],
        [b.char('c')],
      ],
      ['1\u22C55', [b.char('1'), b.char('\u22C5')], [b.char('5')]],
      ['1\u00D75', [b.char('1'), b.char('\u00D7')], [b.char('5')]],
    ])(
      'should stop at the last multiplication sign in %s',
      (text, before, numerator) => {
        const newState = typeThenSlash(text);

        expect(newState.row).toEqualEditorNode(
          b.row([...before, b.frac(numerator, [])]),
        );
        expect(newState.selection).toEqual(
          SelectionUtils.makeSelection([before.length, 1], 0),
        );
      },
    );

    it('should still take an implicit product whole', () => {
      const newState = typeThenSlash('2x');

      expect(newState.row).toEqualEditorNode(
        b.row([b.frac([b.char('2'), b.char('x')], [])]),
      );
    });
  });

  describe('with selection', () => {
    it('should make the selection the numerator', () => {
      // Arrange
      const state: State = {
        row: b.row([
          b.char('1'),
          b.char('+'),
          b.char('2'),
          b.char('+'),
          b.char('x'),
        ]),
        selection: SelectionUtils.makeRangeSelection([], 0, [], 3),
        selecting: false,
      };
      const action: Action = { type: 'Fraction' };

      // Act
      const newState = reducer(state, action);

      // Assert
      expect(newState.row).toEqualEditorNode(
        b.row([
          b.frac([b.char('1'), b.char('+'), b.char('2')], []),
          b.char('+'),
          b.char('x'),
        ]),
      );
    });

    it('should move the cursor to be the denominator', () => {
      // Arrange
      const state: State = {
        row: b.row([
          b.char('1'),
          b.char('+'),
          b.char('2'),
          b.char('+'),
          b.char('x'),
        ]),
        selection: SelectionUtils.makeRangeSelection([], 0, [], 3),
        selecting: false,
      };
      const action: Action = { type: 'Fraction' };

      // Act
      const newState = reducer(state, action);

      // Assert
      expect(newState.selection).toEqual(
        SelectionUtils.makeSelection([0, 1], 0),
      );
    });

    it('should make a selection that includes a sum the numerator', () => {
      const sum = (): CharNode[] => [
        b.char('∑'),
        b.subsup([b.char('i')], [b.char('n')]),
        b.char('1'),
      ];
      const state: State = {
        row: b.row(sum()),
        selection: SelectionUtils.makeRangeSelection([], 0, [], 3),
        selecting: false,
      };

      const newState = reducer(state, { type: 'Fraction' });

      expect(newState.row).toEqualEditorNode(b.row([b.frac(sum(), [])]));
    });
  });
});
