import * as b from '../../../char/builders';

import { toEqualEditorNode } from '../../../test-util';
import { getReducer } from '../../reducer';
import * as SelectionUtils from '../../selection-utils';

import type { Action, State } from '../../types';

expect.extend({ toEqualEditorNode });

const reducer = getReducer({});

describe('frac', () => {
  describe('with selection', () => {
    it('left parens should wrap the selection in a delimited node', () => {
      // Arrange
      const state: State = {
        row: b.row([b.char('x'), b.char('+'), b.char('y')]),
        selection: SelectionUtils.makeRangeSelection([], 0, [], 3),
        selecting: false,
      };
      const action: Action = { type: 'Parens', char: '(' };

      // Act
      const newState = reducer(state, action);

      // Assert
      expect(newState.row).toEqualEditorNode(
        b.row([
          b.delimited(
            [b.char('x'), b.char('+'), b.char('y')],
            b.char('('),
            b.char(')'),
          ),
        ]),
      );
      expect(newState.selection).toEqual(
        SelectionUtils.makeSelection([0, 0], 0),
      );
    });

    it('right parens should wrap the selection in a delimited node', () => {
      // Arrange
      const state: State = {
        row: b.row([b.char('x'), b.char('+'), b.char('y')]),
        selection: SelectionUtils.makeRangeSelection([], 0, [], 3),
        selecting: false,
      };
      const action: Action = { type: 'Parens', char: ')' };

      // Act
      const newState = reducer(state, action);

      // Assert
      expect(newState.row).toEqualEditorNode(
        b.row([
          b.delimited(
            [b.char('x'), b.char('+'), b.char('y')],
            b.char('('),
            b.char(')'),
          ),
        ]),
      );
      expect(newState.selection).toEqual(SelectionUtils.makeSelection([], 1));
    });
  });

  describe('without selection', () => {
    it('should wrap nodes to the right of a left paren inside a delimited', () => {
      // Arrange
      const state: State = {
        row: b.row([b.char('x'), b.char('+'), b.char('y')]),
        selection: SelectionUtils.makeSelection([], 1),
        selecting: false,
      };
      const action: Action = { type: 'Parens', char: '(' };

      // Act
      const newState = reducer(state, action);

      // Assert
      expect(newState.row).toEqualEditorNode(
        b.row([
          b.char('x'),
          b.delimited(
            [b.char('+'), b.char('y')],
            b.char('(', false),
            b.char(')', true),
          ),
        ]),
      );
      // cursor is inside the delimited at the start of the row
      expect(newState.selection).toEqual(
        SelectionUtils.makeSelection([1, 0], 0),
      );
    });

    it('should wrap nodes to the left of a right paren inside a delimited', () => {
      // Arrange
      const state: State = {
        row: b.row([b.char('x'), b.char('+'), b.char('y')]),
        selection: SelectionUtils.makeSelection([], 2),
        selecting: false,
      };
      const action: Action = { type: 'Parens', char: ')' };

      // Act
      const newState = reducer(state, action);

      // Assert
      expect(newState.row).toEqualEditorNode(
        b.row([
          b.delimited(
            [b.char('x'), b.char('+')],
            b.char('(', true),
            b.char(')', false),
          ),
          b.char('y'),
        ]),
      );
      // cursor appears just after the delimited
      expect(newState.selection).toEqual(SelectionUtils.makeSelection([], 1));
    });
  });

  describe('completing pending parens', () => {
    it('should complete a pending right paren', () => {
      // Arrange
      const state: State = {
        row: b.row([
          b.delimited(
            [b.char('x'), b.char('+'), b.char('y')],
            b.char('(', false),
            b.char(')', true),
          ),
        ]),
        selection: SelectionUtils.makeSelection([0, 0], 1),
        selecting: false,
      };
      const action: Action = { type: 'Parens', char: ')' };

      // Act
      const newState = reducer(state, action);

      // Assert
      expect(newState.row).toEqualEditorNode(
        b.row([
          b.delimited([b.char('x')], b.char('(', false), b.char(')', false)),
          b.char('+'),
          b.char('y'),
        ]),
      );
      // cursor is to just the right of the completed delimited node
      expect(newState.selection).toEqual(SelectionUtils.makeSelection([], 1));
    });

    it('should complete a pending left paren', () => {
      // Arrange
      const state: State = {
        row: b.row([
          b.delimited(
            [b.char('x'), b.char('+'), b.char('y')],
            b.char('(', true),
            b.char(')', false),
          ),
        ]),
        selection: SelectionUtils.makeSelection([0, 0], 2),
        selecting: false,
      };
      const action: Action = { type: 'Parens', char: '(' };

      // Act
      const newState = reducer(state, action);

      // Assert
      expect(newState.row).toEqualEditorNode(
        b.row([
          b.char('x'),
          b.char('+'),
          b.delimited([b.char('y')], b.char('(', false), b.char(')', false)),
        ]),
      );
      // cursor is inside the delimited at the start of the row
      expect(newState.selection).toEqual(
        SelectionUtils.makeSelection([2, 0], 0),
      );
    });

    it('should complete a pending right paren when nodes follow the delimited', () => {
      const state: State = {
        row: b.row([
          b.char('a'),
          b.delimited(
            [b.char('x'), b.char('+'), b.char('y')],
            b.char('(', false),
            b.char(')', true),
          ),
          b.char('z'),
        ]),
        selection: SelectionUtils.makeSelection([1, 0], 1),
        selecting: false,
      };

      const newState = reducer(state, { type: 'Parens', char: ')' });

      expect(newState.row).toEqualEditorNode(
        b.row([
          b.char('a'),
          b.delimited([b.char('x')], b.char('(', false), b.char(')', false)),
          b.char('+'),
          b.char('y'),
          b.char('z'),
        ]),
      );
      // cursor is just after the completed delimited
      expect(newState.selection).toEqual(SelectionUtils.makeSelection([], 2));
    });

    it('should complete a pending left paren when nodes come before the delimited', () => {
      const state: State = {
        row: b.row([
          b.char('a'),
          b.delimited(
            [b.char('x'), b.char('+'), b.char('y')],
            b.char('(', true),
            b.char(')', false),
          ),
        ]),
        selection: SelectionUtils.makeSelection([1, 0], 2),
        selecting: false,
      };

      const newState = reducer(state, { type: 'Parens', char: '(' });

      expect(newState.row).toEqualEditorNode(
        b.row([
          b.char('a'),
          b.char('x'),
          b.char('+'),
          b.delimited([b.char('y')], b.char('(', false), b.char(')', false)),
        ]),
      );
      // cursor is at the start of the completed delimited's contents
      expect(newState.selection).toEqual(
        SelectionUtils.makeSelection([3, 0], 0),
      );
    });

    it('should complete a pending left paren after typing before the delimited', () => {
      // a ) → (a), then type b before it, move into it and type (
      const actions: readonly Action[] = [
        { type: 'Parens', char: ')' },
        { type: 'MoveToStart', scope: 'top' },
        { type: 'InsertChar', char: 'b' },
        { type: 'ArrowRight' },
        { type: 'Parens', char: '(' },
      ];
      const start: State = {
        row: b.row([b.char('a')]),
        selection: SelectionUtils.makeSelection([], 1),
        selecting: false,
      };

      const newState = actions.reduce(reducer, start);

      expect(newState.row).toEqualEditorNode(
        b.row([
          b.char('b'),
          b.delimited([b.char('a')], b.char('(', false), b.char(')', false)),
        ]),
      );
      expect(newState.selection).toEqual(
        SelectionUtils.makeSelection([1, 0], 0),
      );
    });
  });
});
