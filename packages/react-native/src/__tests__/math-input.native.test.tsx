// MathInput's look, placeholder, suffix and presses on its box. These run in
// Jest with React Native Testing Library, where a host view's props, such as
// its style, can be read straight off it; see jest.config.js.
import {
  afterEach,
  beforeAll,
  describe,
  expect,
  jest,
  test,
} from '@jest/globals';
import * as React from 'react';
import {
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react-native/pure';
import * as ReactNative from 'react-native';
import { StyleSheet, Text } from 'react-native';

import type { FontData } from '@math-blocks/opentype';
import * as Tex from '@math-blocks/tex';

import type { MathInputHandle } from '../math-input';
import { MATH_INPUT_COLORS, MathInput } from '../math-input';
import type { MathInputProps } from '../math-input';
import { FontProvider } from './font-provider';
import { loadStix } from './fonts';
import { setFontScale } from './jest-font-scale';

let stix: FontData;
beforeAll(async () => {
  stix = await loadStix();
});
afterEach(async () => {
  jest.restoreAllMocks();
  await cleanup();
});

const { light, dark } = MATH_INPUT_COLORS;

const renderInput = async (
  props: Partial<MathInputProps> = {},
): Promise<React.RefObject<MathInputHandle | null>> => {
  const handle = React.createRef<MathInputHandle>();
  await render(
    <FontProvider value={stix}>
      <MathInput ref={handle} testID="input" {...props} />
    </FontProvider>,
  );
  return handle;
};

// The box's style, flattened.
const boxStyle = (): ReactNative.ViewStyle =>
  StyleSheet.flatten(screen.getByTestId('input').props.style);

const getInput = (): ReturnType<typeof screen.getByTestId> =>
  screen.getByTestId('input-editor-input', { includeHiddenElements: true });

// The size of the drawing of the math, which grows with the font size.
const mathHeight = (): number =>
  (
    StyleSheet.flatten(screen.getByTestId('input-editor-math').props.style) as {
      readonly height: number;
    }
  ).height;

describe('sizes', () => {
  afterEach(() => {
    setFontScale(1);
  });

  test('the default has the web medium input’s padding, radius and minimum height', async () => {
    await renderInput();
    expect(boxStyle()).toMatchObject({
      paddingVertical: 10,
      paddingHorizontal: 14,
      borderRadius: 10,
      minHeight: 48,
    });
  });

  test('the box grows in step with fontSize', async () => {
    await renderInput({ fontSize: 33 });
    expect(boxStyle()).toMatchObject({
      paddingVertical: 15,
      paddingHorizontal: 21,
      borderRadius: 15,
      minHeight: 72,
    });
  });

  test('the math is bigger with a bigger fontSize', async () => {
    const heightFor = async (fontSize: number): Promise<number> => {
      await renderInput({ fontSize, math: Tex.parse('x') });
      const height = mathHeight();
      await cleanup();
      return height;
    };
    const small = await heightFor(16);
    const medium = await heightFor(22);
    const large = await heightFor(30);
    expect(small).toBeLessThan(medium);
    expect(medium).toBeLessThan(large);
  });

  test('the math and the box follow the system text size', async () => {
    await renderInput({ fontSize: 33, math: Tex.parse('x') });
    const height = mathHeight();
    await cleanup();
    // 1.5 times the default 22 is 33.
    setFontScale(1.5);
    await renderInput({ math: Tex.parse('x') });
    expect(boxStyle()).toMatchObject({ paddingVertical: 15, minHeight: 72 });
    expect(mathHeight()).toBe(height);
  });

  test('a string placeholder follows the system text size', async () => {
    await renderInput({ placeholder: 'Type' });
    // Text scales itself unless allowFontScaling is false.
    expect(
      screen.getByText('Type', { includeHiddenElements: true }).props
        .allowFontScaling,
    ).toBeUndefined();
  });

  test('the editor inside doesn’t scale the math a second time', async () => {
    setFontScale(1.5);
    await renderInput({ fontSize: 20, math: Tex.parse('x') });
    const scaled = mathHeight();
    await cleanup();
    setFontScale(1);
    await renderInput({ fontSize: 30, math: Tex.parse('x') });
    expect(scaled).toBe(mathHeight());
  });

  test('allowFontScaling={false} ignores the system text size', async () => {
    setFontScale(1.5);
    await renderInput({ allowFontScaling: false, placeholder: 'Type' });
    expect(boxStyle()).toMatchObject({ paddingVertical: 10, minHeight: 48 });
    expect(
      screen.getByText('Type', { includeHiddenElements: true }).props
        .allowFontScaling,
    ).toBe(false);
  });

  test('maxFontSizeMultiplier limits the system text size', async () => {
    setFontScale(2);
    await renderInput({ maxFontSizeMultiplier: 1.5, placeholder: 'Type' });
    expect(boxStyle()).toMatchObject({ paddingVertical: 15, minHeight: 72 });
    expect(
      screen.getByText('Type', { includeHiddenElements: true }).props
        .maxFontSizeMultiplier,
    ).toBe(1.5);
  });

  test('inline sits on a line of text, with smaller padding', async () => {
    await renderInput({ inline: true });
    expect(boxStyle()).toMatchObject({
      paddingVertical: 3,
      paddingHorizontal: 8,
      minHeight: 0,
      minWidth: 40,
      alignSelf: 'flex-start',
    });
  });

  test('an inline input’s padding grows with its fontSize', async () => {
    await renderInput({ inline: true, fontSize: 27 });
    expect(boxStyle()).toMatchObject({
      paddingVertical: 4.5,
      paddingHorizontal: 12,
      minWidth: 60,
    });
  });
});

describe('variants', () => {
  test('outlined, the default, has a border all round', async () => {
    await renderInput();
    expect(boxStyle()).toMatchObject({
      borderWidth: 1.5,
      borderColor: light.border,
      backgroundColor: light.background,
    });
  });

  test('filled has a shaded box with a bottom border', async () => {
    await renderInput({ variant: 'filled' });
    const style = boxStyle();
    expect(style).toMatchObject({
      borderBottomWidth: 2,
      borderColor: light.strongBorder,
      backgroundColor: light.filledBackground,
      borderBottomLeftRadius: 0,
    });
    expect(style.borderWidth).toBeUndefined();
  });

  test('underlined has only a bottom border', async () => {
    await renderInput({ variant: 'underlined' });
    const style = boxStyle();
    expect(style).toMatchObject({
      borderBottomWidth: 1.5,
      borderRadius: 0,
      backgroundColor: 'transparent',
    });
    expect(style.borderWidth).toBeUndefined();
  });
});

describe('states', () => {
  test('focused: the accent border and, when outlined, a focus ring', async () => {
    await renderInput();
    await fireEvent(getInput(), 'focus');
    expect(boxStyle()).toMatchObject({
      borderColor: light.accent,
      boxShadow: `0 0 0 4px ${light.focusGlow}`,
    });
    await fireEvent(getInput(), 'blur');
    expect(boxStyle().borderColor).toBe(light.border);
  });

  test('focused and filled: the accent border, without a ring', async () => {
    await renderInput({ variant: 'filled' });
    await fireEvent(getInput(), 'focus');
    expect(boxStyle().borderColor).toBe(light.accent);
    expect(boxStyle().boxShadow).toBeUndefined();
  });

  test('invalid: a red border', async () => {
    await renderInput({ invalid: true });
    expect(boxStyle().borderColor).toBe(light.invalid);
  });

  test("readOnly: a muted box, and the math can't be changed", async () => {
    await renderInput({ readOnly: true });
    expect(boxStyle()).toMatchObject({
      borderColor: 'transparent',
      backgroundColor: light.mutedBackground,
    });
    expect(getInput().props.editable).toBe(false);
  });

  test("disabled: a muted box, which can't be pressed or edited, and wins over invalid", async () => {
    const handle = await renderInput({
      disabled: true,
      invalid: true,
      math: Tex.parse('x'),
    });
    const focus = jest.spyOn(handle.current!, 'focus');
    expect(boxStyle()).toMatchObject({
      borderColor: light.disabledBorder,
      backgroundColor: light.mutedBackground,
    });
    expect(getInput().props.editable).toBe(false);
    await fireEvent.press(screen.getByTestId('input'), {
      nativeEvent: { locationX: 0 },
    });
    expect(focus).not.toHaveBeenCalled();
    expect(handle.current!.getState().selection.focus.offset).toBe(0);
    expect(
      screen.getByTestId('input-editor').props.accessibilityState,
    ).toMatchObject({ disabled: true });
  });

  test('disabled while focused: no focus ring', async () => {
    await renderInput();
    await fireEvent(getInput(), 'focus');
    expect(boxStyle()).toMatchObject({ borderColor: light.accent });
    await screen.rerender(
      <FontProvider value={stix}>
        <MathInput testID="input" disabled />
      </FontProvider>,
    );
    expect(boxStyle()).toMatchObject({ borderColor: light.disabledBorder });
    expect(boxStyle().boxShadow).toBeUndefined();
  });

  test('disabled while focused, then enabled again: no focus ring', async () => {
    await renderInput();
    await fireEvent(getInput(), 'focus');
    for (const disabled of [true, false]) {
      await screen.rerender(
        <FontProvider value={stix}>
          <MathInput testID="input" disabled={disabled} />
        </FontProvider>,
      );
    }
    expect(boxStyle()).toMatchObject({ borderColor: light.border });
    expect(boxStyle().boxShadow).toBeUndefined();
  });

  test('takes its colors from a dark color scheme', async () => {
    // React Native's Jest preset makes useColorScheme a mock that returns
    // 'light'. That's put back afterwards, since every test shares the mock.
    const useColorScheme = ReactNative.useColorScheme as unknown as jest.Mock<
      () => string
    >;
    useColorScheme.mockImplementation(() => 'dark');
    try {
      await renderInput();
      expect(boxStyle()).toMatchObject({
        borderColor: dark.border,
        backgroundColor: dark.background,
      });
    } finally {
      useColorScheme.mockImplementation(() => 'light');
    }
  });
});

describe('placeholder', () => {
  test('a string shows while the math is empty, and is the hint', async () => {
    await renderInput({ placeholder: 'Your answer' });
    expect(
      screen.getByText('Your answer', { includeHiddenElements: true }),
    ).toBeTruthy();
    expect(screen.getByTestId('input-editor').props.accessibilityHint).toBe(
      'Your answer',
    );
    await fireEvent.changeText(getInput(), 'x');
    expect(
      screen.queryByText('Your answer', { includeHiddenElements: true }),
    ).toBeNull();
  });

  test("isn't shown over math", async () => {
    await renderInput({ placeholder: 'Your answer', math: Tex.parse('x') });
    expect(
      screen.queryByText('Your answer', { includeHiddenElements: true }),
    ).toBeNull();
  });

  test('can be any node', async () => {
    await renderInput({ placeholder: <Text>Type here</Text> });
    expect(
      screen.getByText('Type here', { includeHiddenElements: true }),
    ).toBeTruthy();
    expect(
      screen.getByTestId('input-editor').props.accessibilityHint,
    ).toBeUndefined();
  });

  test('shows again when a new, empty row replaces the math', async () => {
    await renderInput({ placeholder: 'Answer', math: Tex.parse('x') });
    expect(
      screen.queryByText('Answer', { includeHiddenElements: true }),
    ).toBeNull();
    await screen.rerender(
      <FontProvider value={stix}>
        <MathInput testID="input" placeholder="Answer" math={Tex.parse('')} />
      </FontProvider>,
    );
    expect(
      screen.getByText('Answer', { includeHiddenElements: true }),
    ).toBeTruthy();
  });

  test('is hidden from screen readers', async () => {
    await renderInput({ placeholder: 'Your answer' });
    expect(
      screen.getByTestId('input-placeholder', { includeHiddenElements: true })
        .props['aria-hidden'],
    ).toBe(true);
  });
});

test('suffix shows after the math', async () => {
  await renderInput({ suffix: <Text>cm</Text> });
  expect(screen.getByTestId('input-suffix')).toBeTruthy();
  expect(screen.getByText('cm')).toBeTruthy();
});

describe('pressing the box outside the math', () => {
  // Where the math starts in the box: after the box's left padding.
  const MATH_X = 14;

  // A press on the box itself, not on one of its children.
  const pressBox = async (locationX: number): Promise<void> => {
    await fireEvent(screen.getByTestId('input-math'), 'layout', {
      nativeEvent: { layout: { x: MATH_X, y: 10, width: 50, height: 30 } },
    });
    const box = screen.getByTestId('input');
    await fireEvent.press(box, {
      target: 'box',
      currentTarget: 'box',
      nativeEvent: { locationX },
    });
  };

  test('left of the math focuses the editor with the cursor at the start', async () => {
    const handle = await renderInput({ math: Tex.parse('abc') });
    handle.current!.run('moveToEnd');
    const focus = jest.spyOn(handle.current!, 'focus');
    await pressBox(MATH_X - 5);
    expect(handle.current!.getState().selection.focus.offset).toBe(0);
    expect(focus).toHaveBeenCalled();
  });

  test('past the math focuses the editor with the cursor at the end', async () => {
    const handle = await renderInput({ math: Tex.parse('abc') });
    const focus = jest.spyOn(handle.current!, 'focus');
    await pressBox(10000);
    expect(handle.current!.getState().selection.focus.offset).toBe(3);
    expect(focus).toHaveBeenCalled();
  });

  test('on the suffix puts the cursor at the end', async () => {
    const handle = await renderInput({
      math: Tex.parse('abc'),
      suffix: <Text>cm</Text>,
    });
    await fireEvent.press(screen.getByText('cm'), {
      target: 'suffix',
      currentTarget: 'box',
      nativeEvent: { locationX: 0 },
    });
    expect(handle.current!.getState().selection.focus.offset).toBe(3);
  });
});

describe('styling', () => {
  test('style and styles are added after the built-in look', async () => {
    await renderInput({
      placeholder: 'Your answer',
      suffix: <Text>cm</Text>,
      style: { borderRadius: 0 },
      styles: {
        root: { minHeight: 99 },
        math: { paddingLeft: 3 },
        placeholder: { fontStyle: 'italic' },
        suffix: { opacity: 0.5 },
      },
    });
    expect(boxStyle()).toMatchObject({
      borderRadius: 0,
      minHeight: 99,
      borderWidth: 1.5,
    });
    expect(
      StyleSheet.flatten(
        screen.getByText('Your answer', { includeHiddenElements: true }).props
          .style,
      ),
    ).toMatchObject({ fontStyle: 'italic', color: light.muted });
    expect(
      StyleSheet.flatten(screen.getByTestId('input-suffix').props.style),
    ).toMatchObject({ opacity: 0.5, marginLeft: 'auto' });
  });

  test('unstyled leaves out the built-in look', async () => {
    await renderInput({ unstyled: true, placeholder: 'Your answer' });
    const style = boxStyle();
    expect(style.borderWidth).toBeUndefined();
    expect(style.backgroundColor).toBeUndefined();
    expect(style.minHeight).toBeUndefined();
    expect(
      StyleSheet.flatten(
        screen.getByText('Your answer', { includeHiddenElements: true }).props
          .style,
      )?.color,
    ).toBeUndefined();
  });
});

test('a callback ref gets the editor’s handle', async () => {
  const ref = jest.fn<(handle: MathInputHandle | null) => void>();
  await render(
    <FontProvider value={stix}>
      <MathInput ref={ref} />
    </FontProvider>,
  );
  expect(ref).toHaveBeenLastCalledWith(
    expect.objectContaining({ focus: expect.any(Function) }),
  );
});

test('onChange, onFocus and onBlur are called', async () => {
  const onChange = jest.fn();
  const onFocus = jest.fn();
  const onBlur = jest.fn();
  await renderInput({ onChange, onFocus, onBlur });
  await fireEvent(getInput(), 'focus');
  await fireEvent.changeText(getInput(), 'x');
  await fireEvent(getInput(), 'blur');
  expect(onFocus).toHaveBeenCalledTimes(1);
  expect(onChange).toHaveBeenCalled();
  expect(onBlur).toHaveBeenCalledTimes(1);
});
