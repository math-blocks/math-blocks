// MathProvider on iOS and Android: the keypad shows while an editor
// inside it has the focus, in place of the system keyboard, and its keys type
// into that editor. These run in Jest with React Native's preset; see
// math-editor.native.test.tsx.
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
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react-native/pure';
import { Skia } from '@shopify/react-native-skia';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import * as Editor from '@math-blocks/editor';
import type { FontData } from '@math-blocks/opentype';
import { FontDataContext } from '@math-blocks/react-common';
import * as Tex from '@math-blocks/tex';

import { MathEditor } from '../math-editor';
import type { MathEditorHandle } from '../math-editor';
import { MathInput } from '../math-input';
import { MathProvider } from '../math-provider';
import type { MathProviderProps } from '../math-provider';
import { MathProviderContext } from '../math-provider-context';
import type {
  MathProviderContextValue,
  ViewRef,
} from '../math-provider-context';
import { MathScrollView } from '../math-scroll-view';
import { OverlayPortal } from '../overlay-portal';
import { FontProvider } from './font-provider';
import { loadStix } from './fonts';

let stix: FontData;
beforeAll(async () => {
  stix = await loadStix();
});
afterEach(cleanup);

const hidden = { includeHiddenElements: true };

// Waits out the keypad's delay after a blur, and its slide.
const wait = (ms: number): Promise<void> =>
  act(() => new Promise((resolve) => setTimeout(resolve, ms)));

const renderWithKeypad = async (
  children: React.ReactNode,
  keypadStyle?: MathProviderProps['keypadStyle'],
): Promise<void> => {
  await render(
    <FontProvider value={stix}>
      <MathProvider testID="provider" keypadStyle={keypadStyle}>
        {children}
      </MathProvider>
    </FontProvider>,
  );
  // Jest lays nothing out, so give the provider a phone's size: the keys
  // are only drawn once it knows its width.
  await fireEvent(screen.getByTestId('provider'), 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 800 } },
  });
  await fireEvent(screen.getByTestId('provider-keypad', hidden), 'layout', {
    nativeEvent: { layout: { x: 0, y: 500, width: 390, height: 300 } },
  });
};

const getInput = (testID = 'editor'): ReturnType<typeof screen.getByTestId> =>
  screen.getByTestId(`${testID}-input`, hidden);

const isKeypadShown = (): boolean => {
  const keypad = screen.getByTestId('provider-keypad', hidden);
  return keypad.props['aria-hidden'] === false;
};

const tex = (handle: React.RefObject<MathEditorHandle | null>): string =>
  Tex.print(handle.current!.getState().row);

const pressKey = (name: string): Promise<void> =>
  fireEvent.press(screen.getByRole('button', { name }));

describe('MathProvider', () => {
  test('shows the keypad while an editor has the focus', async () => {
    await renderWithKeypad(
      <MathEditor math={Editor.builders.row([])} testID="editor" />,
    );
    expect(isKeypadShown()).toBe(false);
    // Keys that are down aren't there for screen readers.
    expect(screen.queryByRole('button', { name: '7' })).toBeNull();

    await fireEvent(getInput(), 'focus');
    expect(isKeypadShown()).toBe(true);
    expect(screen.getByRole('button', { name: '7' })).toBeTruthy();

    await fireEvent(getInput(), 'blur');
    await wait(100);
    expect(isKeypadShown()).toBe(false);
  });

  test('makes room for the keypad only while the keypad covers it', async () => {
    await renderWithKeypad(
      <MathEditor math={Editor.builders.row([])} testID="editor" />,
    );
    // The view around the children, which leaves room at its bottom.
    const room = (): unknown => {
      const view = screen.getByTestId('provider', hidden).children[0];
      return typeof view === 'string'
        ? undefined
        : StyleSheet.flatten(view.props.style).paddingBottom;
    };

    // While the keypad slides in, the children keep their height, so
    // nothing behind them shows above the keypad.
    await fireEvent(getInput(), 'focus');
    expect(room()).toBe(0);
    await waitFor(() => expect(room()).toBe(300));

    // They take the room back as soon as it starts to slide out.
    await fireEvent(getInput(), 'blur');
    await wait(100);
    expect(room()).toBe(0);
  });

  test('draws the math on the keys once it has the font', async () => {
    // Skia's Jest mock records no picture and can't play one into a
    // surface, so the picture and the surface are stand-ins.
    // The module object itself: an import of it gets a copy.
    const SkiaModule = jest.requireMock<
      typeof import('@shopify/react-native-skia')
    >('@shopify/react-native-skia');
    const picture = jest
      .spyOn(SkiaModule, 'drawAsPicture')
      .mockImplementation(
        async () =>
          ({ dispose: () => {} }) as unknown as Awaited<
            ReturnType<typeof SkiaModule.drawAsPicture>
          >,
      );
    const image = { dispose: () => {} };
    const make = jest.spyOn(Skia.Surface, 'Make').mockImplementation(
      () =>
        ({
          getCanvas: () => ({ drawPicture: () => {} }),
          flush: () => {},
          makeImageSnapshot: () => image,
          dispose: () => {},
        }) as unknown as ReturnType<typeof Skia.Surface.Make>,
    );
    // A label size of its own, so that no label is in the cache from
    // another test, where drawing it failed.
    await renderWithKeypad(
      <MathEditor math={Editor.builders.row([])} testID="editor" />,
      { labelSize: 23 },
    );
    await fireEvent(getInput(), 'focus');
    await wait(500);
    // One image per math label, at the label's size: a fraction is taller
    // than it's wide.
    const sizes = make.mock.calls.map(([width, height]) => ({ width, height }));
    expect(sizes.length).toBeGreaterThan(50);
    expect(sizes.every(({ width, height }) => width > 0 && height > 0)).toBe(
      true,
    );
    make.mockRestore();
    picture.mockRestore();
  });

  test('draws no math on the keys without a font', async () => {
    const make = jest.spyOn(Skia.Surface, 'Make');
    await render(
      <MathProvider testID="provider">
        <Text>No editors</Text>
      </MathProvider>,
    );
    await fireEvent(screen.getByTestId('provider'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 800 } },
    });
    await wait(100);
    expect(make).not.toHaveBeenCalled();
    make.mockRestore();
  });

  test('keys do nothing while no editor has the focus', async () => {
    await renderWithKeypad(
      <MathEditor math={Editor.builders.row([])} testID="editor" />,
    );
    // The keys are there while the keypad is down, out of sight.
    await fireEvent.press(
      screen.getByRole('button', { name: 'Hide keypad', ...hidden }),
    );
    await fireEvent.press(screen.getByRole('button', { name: '7', ...hidden }));
    expect(isKeypadShown()).toBe(false);
    expect(getInput().props.showSoftInputOnFocus).toBe(false);
  });

  test('tells what reads its context which editor has the focus', async () => {
    const handle = React.createRef<MathEditorHandle>();
    let focused: MathProviderContextValue['focused'] = null;
    const Reader = (): null => {
      focused = React.useContext(MathProviderContext)?.focused ?? null;
      return null;
    };
    await renderWithKeypad(
      <>
        <MathEditor
          ref={handle}
          math={Editor.builders.row([])}
          testID="editor"
        />
        <Reader />
      </>,
    );
    expect(focused).toBeNull();
    await fireEvent(getInput(), 'focus');
    expect(focused!.handle).toBe(handle.current);
    await fireEvent(getInput(), 'blur');
    await wait(100);
    expect(focused).toBeNull();
  });

  test('keeps the system keyboard down', async () => {
    await renderWithKeypad(
      <MathEditor math={Editor.builders.row([])} testID="editor" />,
    );
    expect(getInput().props.showSoftInputOnFocus).toBe(false);
  });

  test('stays up while the focus moves to another editor', async () => {
    await renderWithKeypad(
      <>
        <MathInput testID="a" />
        <MathInput testID="b" />
      </>,
    );
    await fireEvent(getInput('a-editor'), 'focus');
    // The first editor loses the focus before the second gets it.
    await fireEvent(getInput('a-editor'), 'blur');
    await fireEvent(getInput('b-editor'), 'focus');
    await wait(100);
    expect(isKeypadShown()).toBe(true);
  });

  test('types into the editor with the focus', async () => {
    const a = React.createRef<MathEditorHandle>();
    const b = React.createRef<MathEditorHandle>();
    await renderWithKeypad(
      <>
        <MathInput ref={a} testID="a" />
        <MathInput ref={b} testID="b" />
      </>,
    );
    await fireEvent(getInput('b-editor'), 'focus');
    // A key shows that it's pressed while the finger is on it.
    await fireEvent(screen.getByRole('button', { name: '7' }), 'pressIn');
    await fireEvent(screen.getByRole('button', { name: '7' }), 'pressOut');
    await pressKey('7');
    await pressKey('Plus');
    await pressKey('Fraction');
    await pressKey('1');
    expect(tex(a)).toBe('');
    expect(tex(b)).toBe('7+\\frac{1}{}');
  });

  test('shows numbers and arithmetic first, and other palettes in tabs', async () => {
    const handle = React.createRef<MathEditorHandle>();
    await renderWithKeypad(
      <MathEditor
        ref={handle}
        math={Editor.builders.row([])}
        testID="editor"
      />,
    );
    await fireEvent(getInput(), 'focus');
    for (const name of ['0', '9', 'Plus', 'Minus', 'Times', 'Divide']) {
      expect(screen.getByRole('button', { name })).toBeTruthy();
    }
    expect(screen.queryByRole('button', { name: 'alpha' })).toBeNull();

    await fireEvent.press(screen.getByRole('tab', { name: 'Greek letters' }));
    expect(screen.queryByRole('button', { name: '7' })).toBeNull();
    await pressKey('alpha');
    expect(tex(handle)).toBe('\\alpha');
  });

  test('moves into and out of a fraction, and between its rows', async () => {
    const handle = React.createRef<MathEditorHandle>();
    await renderWithKeypad(
      <MathEditor
        ref={handle}
        math={Editor.builders.row([])}
        testID="editor"
      />,
    );
    await fireEvent(getInput(), 'focus');
    await pressKey('Fraction');
    await pressKey('1');
    await pressKey('Move down');
    await pressKey('2');
    await pressKey('Move up');
    await pressKey('3');
    await pressKey('Move out, forward');
    await pressKey('Plus');
    expect(tex(handle)).toBe('\\frac{13}{2}+');

    // Into the denominator from the right, then out backward.
    await pressKey('Delete');
    await pressKey('Move left');
    await pressKey('4');
    await pressKey('Move out, backward');
    await pressKey('5');
    expect(tex(handle)).toBe('5\\frac{13}{24}');
  });

  test('undoes and redoes', async () => {
    const handle = React.createRef<MathEditorHandle>();
    await renderWithKeypad(
      <MathEditor
        ref={handle}
        math={Editor.builders.row([])}
        testID="editor"
      />,
    );
    await fireEvent(getInput(), 'focus');
    await pressKey('7');
    await pressKey('8');
    await pressKey('Undo');
    expect(tex(handle)).toBe('7');
    await pressKey('Undo');
    expect(tex(handle)).toBe('');
    await pressKey('Redo');
    await pressKey('Redo');
    expect(tex(handle)).toBe('78');
  });

  test('has a tab of trig functions and the letters for angles', async () => {
    const handle = React.createRef<MathEditorHandle>();
    await renderWithKeypad(
      <MathEditor
        ref={handle}
        math={Editor.builders.row([])}
        testID="editor"
      />,
    );
    await fireEvent(getInput(), 'focus');
    await fireEvent.press(screen.getByRole('tab', { name: 'Trigonometry' }));
    await pressKey('secant');
    await pressKey('theta');
    // The inverse is the function with a superscript of −1, and the cursor
    // is after it, ready for the argument.
    await pressKey('inverse sine');
    await pressKey('pi');
    expect(tex(handle)).toBe('\\sec\\theta\\sin^{-1}\\pi');
  });

  test('moves between the cells of a matrix', async () => {
    const handle = React.createRef<MathEditorHandle>();
    await renderWithKeypad(
      <MathEditor
        ref={handle}
        math={Editor.builders.row([])}
        testID="editor"
      />,
    );
    await fireEvent(getInput(), 'focus');
    await fireEvent.press(screen.getByRole('tab', { name: 'Matrices' }));
    await pressKey('2×2 matrix with brackets');
    // Into the last cell, then up to the cell above it.
    await pressKey('Move left');
    await pressKey('Move up');
    await fireEvent.press(screen.getByRole('tab', { name: 'Numbers' }));
    await pressKey('7');
    // Down to the cell below.
    await pressKey('Move down');
    await pressKey('8');
    expect(tex(handle)).toBe('\\begin{bmatrix}1&07\\\\0&18\\end{bmatrix}');
  });

  test('has a tab of letters, and never shows the system keyboard', async () => {
    const handle = React.createRef<MathEditorHandle>();
    await renderWithKeypad(
      <MathEditor
        ref={handle}
        math={Editor.builders.row([])}
        testID="editor"
      />,
    );
    await fireEvent(getInput(), 'focus');
    await fireEvent.press(screen.getByRole('tab', { name: 'Letters' }));
    for (const name of ['a', 'm', 'z']) {
      await pressKey(name);
    }
    expect(tex(handle)).toBe('amz');
    expect(
      screen.queryByRole('button', { name: 'Letters keyboard' }),
    ).toBeNull();
    expect(getInput().props.showSoftInputOnFocus).toBe(false);
  });

  test('the hide key takes the focus from the editor', async () => {
    const handle = React.createRef<MathEditorHandle>();
    await renderWithKeypad(
      <MathEditor
        ref={handle}
        math={Editor.builders.row([])}
        testID="editor"
      />,
    );
    await fireEvent(getInput(), 'focus');
    const blur = jest.spyOn(handle.current!, 'blur');
    await pressKey('Hide keypad');
    expect(blur).toHaveBeenCalled();
  });

  test("isn't used by an editor that chooses its keyboard, or can't be typed in", async () => {
    await renderWithKeypad(
      <>
        <MathEditor
          math={Editor.builders.row([])}
          showSoftInputOnFocus={true}
          testID="system"
        />
        <MathEditor
          math={Editor.builders.row([])}
          readonly={true}
          testID="readonly"
        />
      </>,
    );
    await fireEvent(getInput('system'), 'focus');
    expect(isKeypadShown()).toBe(false);
    expect(getInput('system').props.showSoftInputOnFocus).toBe(true);
    await fireEvent(getInput('system'), 'blur');

    await fireEvent(getInput('readonly'), 'focus');
    expect(isKeypadShown()).toBe(false);
  });

  test('hides when the focused editor is unmounted', async () => {
    const row = Editor.builders.row([]);
    const tree = (shown: boolean): React.ReactElement => (
      <FontProvider value={stix}>
        <MathProvider testID="provider">
          {shown && <MathEditor math={row} testID="editor" />}
        </MathProvider>
      </FontProvider>
    );
    await render(tree(true));
    await fireEvent(getInput(), 'focus');
    expect(isKeypadShown()).toBe(true);
    // Without a blur event, as when a screen with the editor goes away.
    await screen.rerender(tree(false));
    await wait(100);
    expect(isKeypadShown()).toBe(false);
  });

  test('hides when the focused editor is disabled', async () => {
    const row = Editor.builders.row([]);
    const tree = (disabled: boolean): React.ReactElement => (
      <FontProvider value={stix}>
        <MathProvider testID="provider">
          <MathEditor math={row} disabled={disabled} testID="editor" />
        </MathProvider>
      </FontProvider>
    );
    await render(tree(false));
    await fireEvent(getInput(), 'focus');
    expect(isKeypadShown()).toBe(true);
    await screen.rerender(tree(true));
    await wait(100);
    expect(isKeypadShown()).toBe(false);
  });
});

// Where each view, by testID, is in the window: y and height. Jest lays
// nothing out, and React Native's preset mocks View as a class whose
// measureInWindow does nothing.
const placeInWindow = (boxes: Record<string, [number, number]>): void => {
  const MockView = View as unknown as {
    prototype: {
      measureInWindow: (
        callback: (x: number, y: number, w: number, h: number) => void,
      ) => void;
    };
  };
  jest
    .spyOn(MockView.prototype, 'measureInWindow')
    .mockImplementation(function (
      this: { props: { testID?: string } },
      callback,
    ) {
      const [y, height] = boxes[this.props.testID ?? ''] ?? [0, 0];
      callback(0, y, 390, height);
    });
};

describe('MathProvider turned sideways', () => {
  // Where a key is, in the grid of keys.
  const place = (name: string): Record<string, unknown> => {
    const { left, top, width, height } = StyleSheet.flatten(
      screen.getByRole('button', { name }).props.style,
    );
    return { left, top, width, height };
  };
  const resize = (width: number, height: number): Promise<void> =>
    fireEvent(screen.getByTestId('provider'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width, height } },
    });

  test('lays the keys out in three rows on a short, wide screen', async () => {
    await renderWithKeypad(
      <MathEditor math={Editor.builders.row([])} testID="editor" />,
    );
    await fireEvent(getInput(), 'focus');
    // Upright: 7 columns of keys across the 378 points inside the gaps,
    // with 1 in the third row and the navigation keys in two columns.
    const unit = (378 - 6 * 6) / 7;
    expect(place('1')).toEqual({
      left: unit + 6,
      top: 2 * 52,
      width: unit,
      height: 46,
    });
    expect(place('Undo')).toEqual({
      left: 5 * (unit + 6),
      top: 52,
      width: unit,
      height: 46,
    });

    // Sideways: 14 columns, the digits in the first row, and the keys
    // shorter.
    await resize(844, 390);
    const wide = (844 - 12 - 13 * 6) / 14;
    expect(place('1')).toMatchObject({ left: 0, top: 0, height: 40 });
    expect(place('0')).toMatchObject({ left: 9 * (wide + 6), top: 0 });
    expect(place('Move out, forward')).toEqual({
      left: 12 * (wide + 6),
      top: 2 * 46,
      width: 2 * wide + 6,
      height: 40,
    });

    // Upright again.
    await resize(390, 800);
    expect(place('1')).toMatchObject({ top: 2 * 52, height: 46 });
  });

  test('keeps the upright layout on a wide screen with room for it', async () => {
    await renderWithKeypad(
      <MathEditor math={Editor.builders.row([])} testID="editor" />,
    );
    await fireEvent(getInput(), 'focus');
    // A tablet turned sideways: wider than it is tall, but the keypad
    // takes well under half of its height.
    await resize(1024, 768);
    expect(place('1')).toMatchObject({ top: 2 * 52, height: 46 });
  });

  test('keeps the keys clear of the sides', async () => {
    await render(
      <FontProvider value={stix}>
        <MathProvider testID="provider" insets={{ left: 59, right: 47 }}>
          <MathEditor math={Editor.builders.row([])} testID="editor" />
        </MathProvider>
      </FontProvider>,
    );
    await resize(852, 393);
    await fireEvent(getInput(), 'focus');
    const keypad = screen.getByTestId('provider-keypad').children[0];
    const style = StyleSheet.flatten(
      (keypad as unknown as { props: { style: object } }).props.style,
    ) as Record<string, number>;
    expect(style.paddingLeft).toBe(6 + 59);
    expect(style.paddingRight).toBe(6 + 47);
    // The keys fill what's left.
    const wide = (852 - 59 - 47 - 12 - 13 * 6) / 14;
    expect(place('Delete')).toMatchObject({ width: wide });
  });
});

describe('MathScrollView', () => {
  // React Native's Jest preset mocks ScrollView as a class with none of
  // the methods reveal uses, so they're stubbed here: the ScrollView's top
  // is at the window's top, its content view is `content`, and the editor
  // is at y 600 to 650 in that content.
  const stubScrollView = (): jest.Mock => {
    const content = {};
    const proto = ScrollView.prototype as unknown as Record<string, unknown>;
    const scrollTo = jest.fn();
    Object.assign(proto, {
      scrollTo,
      getInnerViewRef: () => content,
      measureInWindow: (
        callback: (x: number, y: number, w: number, h: number) => void,
      ) => callback(0, 0, 390, 800),
    });
    const MockView = View as unknown as {
      prototype: { measureLayout: (...args: unknown[]) => void };
    };
    jest
      .spyOn(MockView.prototype, 'measureLayout')
      .mockImplementation(function (
        this: { props: { testID?: string } },
        relativeTo: unknown,
        callback: unknown,
      ) {
        if (relativeTo === content && this.props.testID === 'input-editor') {
          (callback as (x: number, y: number, w: number, h: number) => void)(
            0,
            600,
            390,
            50,
          );
        }
      });
    return scrollTo;
  };
  afterEach(() => {
    const proto = ScrollView.prototype as unknown as Record<string, unknown>;
    delete proto.scrollTo;
    delete proto.getInnerViewRef;
    delete proto.measureInWindow;
    jest.restoreAllMocks();
  });

  test('scrolls the focused editor above the keypad, once', async () => {
    const scrollTo = stubScrollView();
    await renderWithKeypad(
      <MathScrollView testID="scroll">
        <MathInput testID="input" />
      </MathScrollView>,
    );
    // The keypad's top is at 500: the provider is 800 high and the keypad
    // 300.
    placeInWindow({ provider: [0, 800] });
    await fireEvent(getInput('input-editor'), 'focus');
    // Once the keypad has slid in and the children have made room for it.
    // 650 plus a margin of 16, less the 500 above the keypad.
    await waitFor(() =>
      expect(scrollTo).toHaveBeenCalledWith({ y: 166, animated: true }),
    );

    // A second reveal before the scroll reports where it got to goes to the
    // same place, rather than adding to where the first one was going.
    await fireEvent(getInput('input-editor'), 'blur');
    await fireEvent(getInput('input-editor'), 'focus');
    await wait(400);
    expect(scrollTo).toHaveBeenCalledTimes(1);
  });

  test('scrolls the focused editor above the keypad again when the screen turns', async () => {
    const scrollTo = stubScrollView();
    await renderWithKeypad(
      <MathScrollView testID="scroll">
        <MathInput testID="input" />
      </MathScrollView>,
    );
    placeInWindow({ provider: [0, 800] });
    await fireEvent(getInput('input-editor'), 'focus');
    // Once the keypad has slid in and the children have made room for it.
    await waitFor(() =>
      expect(scrollTo).toHaveBeenLastCalledWith({ y: 166, animated: true }),
    );

    // Turned sideways, the provider is 400 high, and the keypad's top,
    // still 300 high in this test, is at 100.
    placeInWindow({ provider: [0, 400] });
    await fireEvent(screen.getByTestId('provider'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 844, height: 400 } },
    });
    await wait(50);
    // 650 plus a margin of 16, less the 100 above the keypad.
    expect(scrollTo).toHaveBeenLastCalledWith({ y: 566, animated: true });
  });

  test('passes scroll events on', async () => {
    const onScroll = jest.fn();
    await renderWithKeypad(
      <MathScrollView testID="scroll" onScroll={onScroll}>
        <MathInput testID="input" />
      </MathScrollView>,
    );
    await fireEvent.scroll(screen.getByTestId('scroll'), {
      nativeEvent: { contentOffset: { x: 0, y: 40 } },
    });
    expect(onScroll).toHaveBeenCalledTimes(1);
  });
});

describe('OverlayPortal', () => {
  const overlay = (): ReturnType<typeof within> =>
    within(screen.getByTestId('provider-overlay'));

  test('draws its children in the overlay, above the app and below the keypad', async () => {
    await renderWithKeypad(
      <View testID="app">
        <OverlayPortal>
          <Text>handle</Text>
        </OverlayPortal>
      </View>,
    );
    expect(overlay().getByText('handle')).toBeTruthy();
    expect(within(screen.getByTestId('app')).queryByText('handle')).toBeNull();
    // Drawn after the app and before the keypad, so the keypad covers it.
    const root = screen.getByTestId('provider');
    const layers = (root.children as { props: { testID?: string } }[]).map(
      (layer) => layer.props.testID,
    );
    expect(layers.slice(-2)).toEqual(['provider-overlay', 'provider-keypad']);
  });

  test('follows its children, and goes when it unmounts', async () => {
    const tree = (label: string | null): React.ReactElement => (
      <FontProvider value={stix}>
        <MathProvider testID="provider">
          {label !== null && (
            <OverlayPortal>
              <Text>{label}</Text>
            </OverlayPortal>
          )}
        </MathProvider>
      </FontProvider>
    );
    await render(tree('start'));
    expect(overlay().getByText('start')).toBeTruthy();

    await screen.rerender(tree('end'));
    expect(overlay().queryByText('start')).toBeNull();
    expect(overlay().getByText('end')).toBeTruthy();

    await screen.rerender(tree(null));
    expect(overlay().queryByText('end')).toBeNull();
  });

  test('keeps entries apart', async () => {
    await renderWithKeypad(
      <>
        <OverlayPortal>
          <Text>first</Text>
        </OverlayPortal>
        <OverlayPortal>
          <Text>second</Text>
        </OverlayPortal>
      </>,
    );
    expect(overlay().getByText('first')).toBeTruthy();
    expect(overlay().getByText('second')).toBeTruthy();
  });

  test('forwards the font from where it is rendered', async () => {
    const other: FontData = { ...stix, fontFamily: 'Other' };
    const FontName = (): React.ReactElement => {
      const fontData = React.useContext(
        FontDataContext as unknown as React.Context<FontData>,
      );
      return <Text>{fontData.fontFamily}</Text>;
    };
    await renderWithKeypad(
      <FontProvider value={other}>
        <OverlayPortal>
          <FontName />
        </OverlayPortal>
      </FontProvider>,
    );
    expect(overlay().getByText('Other')).toBeTruthy();
  });

  test('draws nothing without a MathProvider', async () => {
    await render(
      <View testID="app">
        <OverlayPortal>
          <Text>handle</Text>
        </OverlayPortal>
      </View>,
    );
    expect(screen.queryByText('handle')).toBeNull();
  });

  test("measures views from the overlay's corner", async () => {
    let host: MathProviderContextValue['overlay'] | null = null;
    const Probe = (): null => {
      host = React.useContext(MathProviderContext)?.overlay ?? null;
      return null;
    };
    const target = React.createRef<ViewRef>();
    await renderWithKeypad(
      <View ref={target} testID="target">
        <Probe />
      </View>,
    );
    // The overlay starts 100 down the window, under a header.
    placeInWindow({ 'provider-overlay': [100, 700], target: [250, 40] });
    const measured = await new Promise((resolve) => {
      host!.measure(target.current!, (rect, layer) => resolve({ rect, layer }));
    });
    // The view's box, and the overlay's size.
    expect(measured).toEqual({
      rect: { x: 0, y: 150, width: 390, height: 40 },
      layer: { width: 390, height: 700 },
    });
    jest.restoreAllMocks();
  });

  test('passes its insets on, for the loupe to keep clear of', async () => {
    const insets: unknown[] = [];
    const Probe = (): null => {
      insets.push(React.useContext(MathProviderContext)?.overlay.insets);
      return null;
    };
    await render(
      <FontProvider value={stix}>
        <MathProvider insets={{ top: 47, left: 10, right: 20 }}>
          <Probe />
        </MathProvider>
      </FontProvider>,
    );
    expect(insets.at(-1)).toEqual({ top: 47, right: 20, bottom: 0, left: 10 });
  });

  test('gives editors the same overlay while the focus moves', async () => {
    const hosts = new Set<MathProviderContextValue['overlay']>();
    const Probe = (): null => {
      const value = React.useContext(MathProviderContext);
      if (value) {
        hosts.add(value.overlay);
      }
      return null;
    };
    await renderWithKeypad(
      <>
        <Probe />
        <MathEditor math={Editor.builders.row([])} testID="editor" />
      </>,
    );
    await fireEvent(getInput(), 'focus');
    await fireEvent(getInput(), 'blur');
    await wait(100);
    expect(hosts.size).toBe(1);
  });
});
