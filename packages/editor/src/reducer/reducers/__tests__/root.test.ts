import * as b from '../../../char/builders';

import { toEqualEditorNode } from '../../../test-util';
import { getReducer } from '../../reducer';
import * as SelectionUtils from '../../selection-utils';

import type { Action, State } from '../../types';

expect.extend({ toEqualEditorNode });

const reducer = getReducer({});

describe('root', () => {
  describe('without selection', () => {
    it('should insert an empty square root', () => {
      // Arrange
      const state: State = {
        row: b.row([b.char('1'), b.char('+'), b.char('x')]),
        selection: SelectionUtils.makeSelection([], 3),
        selecting: false,
      };
      const action: Action = { type: 'Root' };

      // Act
      const newState = reducer(state, action);

      // Assert
      expect(newState.row).toEqualEditorNode(
        b.row([b.char('1'), b.char('+'), b.char('x'), b.root(null, [])]),
      );
      expect(newState.selection).toEqual(
        SelectionUtils.makeSelection([3, 1], 0),
      );
    });
  });

  describe('with selection', () => {
    it('should insert an empty square root with the selection becoming the radicand', () => {
      // Arrange
      const state: State = {
        row: b.row([b.char('1'), b.char('+'), b.char('x')]),
        selection: SelectionUtils.makeRangeSelection([], 2, [], 3),
        selecting: false,
      };
      const action: Action = { type: 'Root' };

      // Act
      const newState = reducer(state, action);

      // Assert
      expect(newState.row).toEqualEditorNode(
        b.row([b.char('1'), b.char('+'), b.root(null, [b.char('x')])]),
      );
      expect(newState.selection).toEqual(SelectionUtils.makeSelection([], 3));
    });
  });

  describe('with an index', () => {
    it('should insert an empty nth root with the cursor in the index', () => {
      // Arrange
      const state: State = {
        row: b.row([b.char('1'), b.char('+')]),
        selection: SelectionUtils.makeSelection([], 2),
        selecting: false,
      };
      const action: Action = { type: 'Root', index: true };

      // Act
      const newState = reducer(state, action);

      // Assert
      expect(newState.row).toEqualEditorNode(
        b.row([b.char('1'), b.char('+'), b.root([], [])]),
      );
      expect(newState.selection).toEqual(
        SelectionUtils.makeSelection([2, 0], 0),
      );
    });

    it('should make the selection the radicand and put the cursor in the index', () => {
      // Arrange
      const state: State = {
        row: b.row([b.char('1'), b.char('+'), b.char('x')]),
        selection: SelectionUtils.makeRangeSelection([], 2, [], 3),
        selecting: false,
      };
      const action: Action = { type: 'Root', index: true };

      // Act
      const newState = reducer(state, action);

      // Assert
      expect(newState.row).toEqualEditorNode(
        b.row([b.char('1'), b.char('+'), b.root([], [b.char('x')])]),
      );
      expect(newState.selection).toEqual(
        SelectionUtils.makeSelection([2, 0], 0),
      );
    });
  });
});
