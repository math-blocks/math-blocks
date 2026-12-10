/**
 * @vitest-environment jsdom
 */
import { act, renderHook } from '@testing-library/react';
import type { RenderHookResult } from '@testing-library/react';

import * as Editor from '@math-blocks/editor';
import { print } from '@math-blocks/tex';

import { useEditorState } from '../use-editor-state';
import type {
  EditorStateOptions,
  EditorStateResult,
} from '../use-editor-state';

const { row, char } = Editor.builders;

const setup = (
  options: EditorStateOptions,
): RenderHookResult<EditorStateResult, EditorStateOptions> =>
  renderHook((props: EditorStateOptions) => useEditorState(props), {
    initialProps: options,
  });

describe('useEditorState', () => {
  test('starts with the cursor at the start of row', () => {
    const start = row([char('x')]);
    const { result } = setup({ row: start });
    expect(result.current.state.row).toBe(start);
    expect(result.current.state.selection).toEqual(
      Editor.SelectionUtils.makeSelection([], 0),
    );
    expect(result.current.handle.canUndo()).toBe(false);
  });

  test('re-renders with each change and calls onChange with it', () => {
    const onChange = vi.fn();
    const { result } = setup({ row: row([]), onChange });

    act(() => {
      result.current.handle.insert('2x');
    });
    expect(print(result.current.state.row)).toEqual('2x');
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenLastCalledWith(result.current.state);
  });

  test('applies calls in a row to the latest state, before a re-render', () => {
    const { result } = setup({ row: row([]) });
    const { handle } = result.current;

    act(() => {
      handle.insert('a');
      handle.insert('b');
      expect(print(handle.getState().row)).toEqual('ab');
    });
    expect(print(result.current.state.row)).toEqual('ab');
  });

  test('undoes and redoes through the handle', () => {
    const { result } = setup({ row: row([]) });

    act(() => {
      result.current.handle.insert('a');
    });
    act(() => {
      result.current.handle.run('undo');
    });
    expect(print(result.current.state.row)).toEqual('');
    expect(result.current.handle.canRedo()).toBe(true);

    act(() => {
      result.current.handle.run('redo');
    });
    expect(print(result.current.state.row)).toEqual('a');
  });

  test('keeps the same handle across renders', () => {
    const { result, rerender } = setup({ row: row([]) });
    const { handle } = result.current;
    rerender({ row: row([]), onChange: () => undefined });
    expect(result.current.handle).toBe(handle);
  });

  test('calls the latest onChange', () => {
    const first = vi.fn();
    const second = vi.fn();
    const start = row([]);
    const { result, rerender } = setup({ row: start, onChange: first });
    rerender({ row: start, onChange: second });

    act(() => {
      result.current.handle.insert('x');
    });
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  test('starts over with a new undo history when row changes', () => {
    const { result, rerender } = setup({ row: row([]) });
    act(() => {
      result.current.handle.insert('a');
    });

    const next = row([char('y')]);
    rerender({ row: next });
    expect(result.current.state.row).toBe(next);
    expect(result.current.handle.canUndo()).toBe(false);
  });

  test('applies actions with the reducer it is given', () => {
    const reducer = vi.fn<Editor.Reducer>((state) => state);
    const { result } = setup({ row: row([]), reducer });

    act(() => {
      result.current.handle.insert('x');
    });
    expect(reducer).toHaveBeenCalled();
    expect(print(result.current.state.row)).toEqual('');
  });
});
