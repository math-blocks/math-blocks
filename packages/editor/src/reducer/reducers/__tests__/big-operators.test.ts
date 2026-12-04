import * as b from '../../../char/builders';

import { toEqualEditorNode } from '../../../test-util';
import { getReducer } from '../../reducer';
import { charToAction } from '../../text-to-actions';
import * as SelectionUtils from '../../selection-utils';

import type { CharNode } from '../../../char/types';
import type { Action, State } from '../../types';

expect.extend({ toEqualEditorNode });

const reducer = getReducer({
  sum: '∑',
  prod: '∏',
  int: '∫',
  iint: '∬',
  lim: 'lim',
  infty: '∞',
});

// Turns keys into actions the way MathEditor does: `_`, `^` and `/` start a
// subscript, a superscript and a fraction, ← → ↑ ↓ are the arrow keys and ⌫
// is Backspace. Anything else is typed.
const keys = (input: string): Action[] =>
  [...input].map((key): Action => {
    switch (key) {
      case '_':
        return { type: 'Subscript' };
      case '^':
        return { type: 'Superscript' };
      case '/':
        return { type: 'Fraction' };
      case '←':
        return { type: 'ArrowLeft' };
      case '→':
        return { type: 'ArrowRight' };
      case '↑':
        return { type: 'ArrowUp' };
      case '↓':
        return { type: 'ArrowDown' };
      case '⌫':
        return { type: 'Backspace' };
      default:
        return charToAction(key);
    }
  });

const type = (input: string, state?: State): State =>
  keys(input).reduce(
    reducer,
    state ?? {
      row: b.row([]),
      selection: SelectionUtils.makeSelection([], 0),
      selecting: false,
    },
  );

const chars = (str: string): CharNode[] => [...str].map((c) => b.char(c));
const sum = (lower: string, upper: string): CharNode =>
  b.limits(b.char('∑'), chars(lower), chars(upper));
const lim = (lower: string): CharNode =>
  b.limits(b.row(chars('lim')), chars(lower));

describe('big operators', () => {
  describe('inserting one', () => {
    it.each([
      ['\\sum ', '∑'],
      ['\\prod ', '∏'],
      ['\\int ', '∫'],
    ])(
      '%s inserts a limits node with the cursor in its lower limit',
      (input, op) => {
        const state = type(input);

        expect(state.row).toEqualEditorNode(
          b.row([b.limits(b.char(op), [], [])]),
        );
        expect(state.selection).toEqual(
          SelectionUtils.makeSelection([0, 0], 0),
        );
      },
    );

    it('\\lim inserts a limits node with only a lower limit', () => {
      const state = type('\\lim ');

      expect(state.row).toEqualEditorNode(b.row([lim('')]));
      expect(state.selection).toEqual(SelectionUtils.makeSelection([0, 0], 0));
    });

    it('typing the ∑ char inserts the same node', () => {
      const state = type('∑');

      expect(state.row).toEqualEditorNode(b.row([sum('', '')]));
      expect(state.selection).toEqual(SelectionUtils.makeSelection([0, 0], 0));
    });

    it('\\iint, which has no limits node, is still a char', () => {
      const state = type('\\iint ');

      expect(state.row).toEqualEditorNode(b.row([b.char('∬')]));
      expect(state.selection).toEqual(SelectionUtils.makeSelection([], 1));
    });
  });

  describe('typing the limits', () => {
    it('→ goes from the lower limit to the upper one, then out', () => {
      const state = type('\\sum i=0→n→i');

      expect(state.row).toEqualEditorNode(
        b.row([sum('i=0', 'n'), b.char('i')]),
      );
    });

    it('_ and ^ go into the limits, as in TeX but without braces', () => {
      const state = type('\\sum _i=0→^n→i');

      expect(state.row).toEqualEditorNode(
        b.row([sum('i=0', 'n'), b.char('i')]),
      );
    });

    it('^ in the empty lower limit goes to the upper one', () => {
      const state = type('\\sum ^n↓i=0');

      expect(state.row).toEqualEditorNode(b.row([sum('i=0', 'n')]));
    });

    it('_ and ^ right after the node go to the end of its limits', () => {
      const after = type('\\sum i→n→');

      expect(type('_=0', after).row).toEqualEditorNode(
        b.row([sum('i=0', 'n')]),
      );
      expect(type('^+1', after).row).toEqualEditorNode(
        b.row([sum('i', 'n+1')]),
      );
    });

    it('^ after lim is a superscript, since lim has no upper limit', () => {
      const state = type('\\lim x→^2');

      expect(state.row).toEqualEditorNode(
        b.row([lim('x'), b.subsup(undefined, chars('2'))]),
      );
    });

    it('↑ and ↓ move between the limits', () => {
      const state = type('\\sum ↑n↓i=0');

      expect(state.row).toEqualEditorNode(b.row([sum('i=0', 'n')]));
      expect(state.selection).toEqual(SelectionUtils.makeSelection([0, 0], 3));
    });

    it('^ adds an upper limit to a ∑ that has none', () => {
      const state = type('^n', {
        row: b.row([b.limits(b.char('\u2211'), chars('i'))]),
        selection: SelectionUtils.makeSelection([], 1),
        selecting: false,
      });

      expect(state.row).toEqualEditorNode(b.row([sum('i', 'n')]));
      expect(state.selection).toEqual(SelectionUtils.makeSelection([0, 1], 1));
    });

    it('↓ in the lower limit leaves the cursor where it is', () => {
      const state = type('\\sum i↓');

      expect(state.selection).toEqual(SelectionUtils.makeSelection([0, 0], 1));
    });

    it('↑ in the lower limit of lim leaves the cursor where it is', () => {
      const state = type('\\lim x↑');

      expect(state.row).toEqualEditorNode(b.row([lim('x')]));
      expect(state.selection).toEqual(SelectionUtils.makeSelection([0, 0], 1));
    });

    it('Backspace in the empty lower limit deletes the operator', () => {
      const state = type('1+\\sum ⌫');

      expect(state.row).toEqualEditorNode(b.row(chars('1+')));
    });
  });

  it('/ after the summand only takes the summand as the numerator', () => {
    const state = type('\\sum i=0→\\infty →1/2');

    expect(state.row).toEqualEditorNode(
      b.row([sum('i=0', '∞'), b.frac(chars('1'), chars('2'))]),
    );
  });
});
