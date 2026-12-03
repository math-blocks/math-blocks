import * as b from '../../../char/builders';

import { toEqualEditorNode } from '../../../test-util';
import { getReducer } from '../../reducer';
import * as SelectionUtils from '../../selection-utils';

import type { Action, State } from '../../types';

expect.extend({ toEqualEditorNode });

const reducer = getReducer({});

describe('subsup', () => {
  describe('without selection', () => {
    it('should insert a superscript after the cursor', () => {
      // Arrange
      const state: State = {
        row: b.row([b.char('a')]),
        selection: SelectionUtils.makeSelection([], 1),
        selecting: false,
      };
      const action: Action = { type: 'Superscript' };

      // Act
      const newState = reducer(state, action);

      // Assert
      expect(newState.row).toEqualEditorNode(
        b.row([b.char('a'), b.subsup(undefined, [])]),
      );
      expect(newState.selection).toEqual(
        SelectionUtils.makeSelection([1, 1], 0),
      );
    });

    it('should insert a subscript after the cursor', () => {
      // Arrange
      const state: State = {
        row: b.row([b.char('a')]),
        selection: SelectionUtils.makeSelection([], 1),
        selecting: false,
      };
      const action: Action = { type: 'Subscript' };

      // Act
      const newState = reducer(state, action);

      // Assert
      expect(newState.row).toEqualEditorNode(
        b.row([b.char('a'), b.subsup([], undefined)]),
      );
      expect(newState.selection).toEqual(
        SelectionUtils.makeSelection([1, 0], 0),
      );
    });

    it('should add a superscript to an existing subscript', () => {
      // Arrange
      const state: State = {
        row: b.row([b.char('a'), b.subsup([b.char('n')], undefined)]),
        selection: SelectionUtils.makeSelection([], 1),
        selecting: false,
      };
      const action: Action = { type: 'Superscript' };

      // Act
      const newState = reducer(state, action);

      // Assert
      expect(newState.row).toEqualEditorNode(
        b.row([b.char('a'), b.subsup([b.char('n')], [])]),
      );
      expect(newState.selection).toEqual(
        SelectionUtils.makeSelection([1, 1], 0),
      );
    });

    it('should add a subscript to an existing superscript', () => {
      // Arrange
      const state: State = {
        row: b.row([b.char('a'), b.subsup(undefined, [b.char('2')])]),
        selection: SelectionUtils.makeSelection([], 1),
        selecting: false,
      };
      const action: Action = { type: 'Subscript' };

      // Act
      const newState = reducer(state, action);

      // Assert
      expect(newState.row).toEqualEditorNode(
        b.row([b.char('a'), b.subsup([], [b.char('2')])]),
      );
      expect(newState.selection).toEqual(
        SelectionUtils.makeSelection([1, 0], 0),
      );
    });

    it('should move into an existing subscript', () => {
      // Arrange
      const state: State = {
        row: b.row([b.char('a'), b.subsup([b.char('n')], undefined)]),
        selection: SelectionUtils.makeSelection([], 1),
        selecting: false,
      };
      const action: Action = { type: 'Subscript' };

      // Act
      const newState = reducer(state, action);

      // Assert
      expect(newState.row).toEqualEditorNode(
        b.row([b.char('a'), b.subsup([b.char('n')], undefined)]),
      );
      expect(newState.selection).toEqual(
        SelectionUtils.makeSelection([1, 0], 0),
      );
    });

    it('should move into an existing superscript', () => {
      // Arrange
      const state: State = {
        row: b.row([b.char('a'), b.subsup(undefined, [b.char('2')])]),
        selection: SelectionUtils.makeSelection([], 1),
        selecting: false,
      };
      const action: Action = { type: 'Superscript' };

      // Act
      const newState = reducer(state, action);

      // Assert
      expect(newState.row).toEqualEditorNode(
        b.row([b.char('a'), b.subsup(undefined, [b.char('2')])]),
      );
      expect(newState.selection).toEqual(
        SelectionUtils.makeSelection([1, 1], 0),
      );
    });

    it('should add a superscript to a subscript before the cursor', () => {
      // Arrange
      const state: State = {
        row: b.row([b.char('a'), b.subsup([b.char('n')], undefined)]),
        selection: SelectionUtils.makeSelection([], 2),
        selecting: false,
      };
      const action: Action = { type: 'Superscript' };

      // Act
      const newState = reducer(state, action);

      // Assert
      expect(newState.row).toEqualEditorNode(
        b.row([b.char('a'), b.subsup([b.char('n')], [])]),
      );
      expect(newState.selection).toEqual(
        SelectionUtils.makeSelection([1, 1], 0),
      );
    });

    it('should add a subscript to a superscript before the cursor', () => {
      // Arrange
      const state: State = {
        row: b.row([b.char('a'), b.subsup(undefined, [b.char('2')])]),
        selection: SelectionUtils.makeSelection([], 2),
        selecting: false,
      };
      const action: Action = { type: 'Subscript' };

      // Act
      const newState = reducer(state, action);

      // Assert
      expect(newState.row).toEqualEditorNode(
        b.row([b.char('a'), b.subsup([], [b.char('2')])]),
      );
      expect(newState.selection).toEqual(
        SelectionUtils.makeSelection([1, 0], 0),
      );
    });

    it('should move to the end of an existing superscript before the cursor', () => {
      // Arrange
      const state: State = {
        row: b.row([
          b.char('a'),
          b.subsup(undefined, [b.char('1'), b.char('2')]),
        ]),
        selection: SelectionUtils.makeSelection([], 2),
        selecting: false,
      };
      const action: Action = { type: 'Superscript' };

      // Act
      const newState = reducer(state, action);

      // Assert
      expect(newState.row).toEqualEditorNode(
        b.row([b.char('a'), b.subsup(undefined, [b.char('1'), b.char('2')])]),
      );
      expect(newState.selection).toEqual(
        SelectionUtils.makeSelection([1, 1], 2),
      );
    });

    it('should move to the end of an existing subscript before the cursor', () => {
      // Arrange
      const state: State = {
        row: b.row([b.char('a'), b.subsup([b.char('n')], [b.char('2')])]),
        selection: SelectionUtils.makeSelection([], 2),
        selecting: false,
      };
      const action: Action = { type: 'Subscript' };

      // Act
      const newState = reducer(state, action);

      // Assert
      expect(newState.row).toEqualEditorNode(
        b.row([b.char('a'), b.subsup([b.char('n')], [b.char('2')])]),
      );
      expect(newState.selection).toEqual(
        SelectionUtils.makeSelection([1, 0], 1),
      );
    });

    it('should prefer the subsup after the cursor to the one before it', () => {
      // Arrange
      const state: State = {
        row: b.row([
          b.subsup([b.char('n')], undefined),
          b.subsup([b.char('m')], undefined),
        ]),
        selection: SelectionUtils.makeSelection([], 1),
        selecting: false,
      };
      const action: Action = { type: 'Superscript' };

      // Act
      const newState = reducer(state, action);

      // Assert
      expect(newState.row).toEqualEditorNode(
        b.row([
          b.subsup([b.char('n')], undefined),
          b.subsup([b.char('m')], []),
        ]),
      );
      expect(newState.selection).toEqual(
        SelectionUtils.makeSelection([1, 1], 0),
      );
    });

    it('should not reuse a subsup that is not next to the cursor', () => {
      // Arrange
      const state: State = {
        row: b.row([b.subsup([b.char('n')], undefined), b.char('a')]),
        selection: SelectionUtils.makeSelection([], 2),
        selecting: false,
      };
      const action: Action = { type: 'Superscript' };

      // Act
      const newState = reducer(state, action);

      // Assert
      expect(newState.row).toEqualEditorNode(
        b.row([
          b.subsup([b.char('n')], undefined),
          b.char('a'),
          b.subsup(undefined, []),
        ]),
      );
      expect(newState.selection).toEqual(
        SelectionUtils.makeSelection([2, 1], 0),
      );
    });

    it('should give one subsup for `_`, `i=0`, ArrowRight, `^`, `n`', () => {
      // Arrange
      let state: State = {
        row: b.row([b.char('\u2211')]),
        selection: SelectionUtils.makeSelection([], 1),
        selecting: false,
      };
      const actions: Action[] = [
        { type: 'Subscript' },
        { type: 'InsertChar', char: 'i' },
        { type: 'InsertChar', char: '=' },
        { type: 'InsertChar', char: '0' },
        { type: 'ArrowRight' },
        { type: 'Superscript' },
        { type: 'InsertChar', char: 'n' },
      ];

      // Act
      for (const action of actions) {
        state = reducer(state, action);
      }

      // Assert
      expect(state.row).toEqualEditorNode(
        b.row([
          b.char('\u2211'),
          b.subsup([b.char('i'), b.char('='), b.char('0')], [b.char('n')]),
        ]),
      );
      expect(state.selection).toEqual(SelectionUtils.makeSelection([1, 1], 1));
    });

    it('should do nothing if the focus path is not a row', () => {
      // Arrange
      const state: State = {
        row: b.row([b.char('a')]),
        selection: SelectionUtils.makeSelection([0], 0),
        selecting: false,
      };
      const action: Action = { type: 'Superscript' };

      // Act
      const newState = reducer(state, action);

      // Assert
      expect(newState).toBe(state);
    });
  });

  // TODO: test 'with selection' once this behavior is implemented. Vitest
  // fails on an empty describe block, so there isn't one here yet.
});
