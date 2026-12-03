import * as b from '../../../char/builders';

import { toEqualEditorNode } from '../../../test-util';
import { getReducer } from '../../reducer';
import * as SelectionUtils from '../../selection-utils';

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
  });
});
