import * as React from 'react';
import { Canvas, Picture } from '@shopify/react-native-skia';
import {
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import {
  GestureDetector,
  GestureHandlerRootView,
  ScrollView,
} from 'react-native-gesture-handler';
import type {
  LayoutChangeEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
  ScrollViewInstance,
  StyleProp,
  TextInputInstance,
  TextInputKeyPressEvent,
  ViewStyle,
} from 'react-native';

import * as Editor from '@math-blocks/editor';
import {
  addMissingGlyph,
  useEditorState,
  useFontData,
  useReportMissingGlyphs,
} from '@math-blocks/react-common';
import type {
  MissingGlyphCallback,
  MissingGlyphs,
} from '@math-blocks/react-common';
import * as TeX from '@math-blocks/tex';
import * as Typesetter from '@math-blocks/typesetter';

import { useScenePicture } from './draw-scene';
import type { DrawSceneOptions, EmptyRowPlaceholders } from './draw-scene';
import { useEdgeAutoScroll } from './edge-auto-scroll';
import type { Drag } from './edge-auto-scroll';
import { useFontScale } from './font-scale';
import type { FontScalingProps } from './font-scale';
import { Loupe, makeFingerStore } from './loupe';
import { MathProviderContext, ScrollerContext } from './math-provider-context';
import type { MathProviderContextValue } from './math-provider-context';
import {
  DEFAULT_SELECTION_HANDLE_COLOR,
  SelectionHandles,
} from './selection-handles';
import { useTouchSelection } from './use-touch-selection';

/**
 * What a `ref` to `MathEditor` gives: methods that drive the editor from code,
 * such as `insert`, `run('moveLeft')` and `getState`, the same as
 * `MathEditorHandle` in `@math-blocks/react`.
 */
export type MathEditorHandle = Editor.EditorHandleCore & {
  /** Focuses the editor, which shows the soft keyboard. */
  readonly focus: () => void;
  /** Takes the focus away from the editor. */
  readonly blur: () => void;
  /**
   * Does nothing. On the web it reads font settings from CSS again; React
   * Native has no CSS. It's here so the handles of both editors match.
   */
  readonly refresh: () => void;
};

/**
 * The cursor's box in the window, in pixels, as `measureInWindow` gives it.
 * For a selection, it's a cursor-sized box at the selection's focus, the end
 * that moves when the selection is extended.
 */
export type CursorRect = {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly width: number;
  readonly height: number;
};

/** The props of `MathEditor`. */
export type MathEditorProps = FontScalingProps & {
  /** The math to edit. Passing a new `math` starts the editor over with it. */
  readonly math: Editor.types.CharRow;
  /** Whether the math can't be changed. Defaults to false. */
  readonly readonly?: boolean;
  /**
   * Whether the editor is turned off: the math can't be changed, focused or
   * selected, and screen readers say it's dimmed. Defaults to false. Draw it
   * muted with `color`.
   */
  readonly disabled?: boolean;
  /** Typesets the math in text style, to sit in a line of text. */
  readonly inline?: boolean;
  /**
   * The font size, in pixels, at the default system text size. Defaults to
   * 64. It's scaled by the system text size, as `Text`'s is, unless
   * `allowFontScaling` is false.
   */
  readonly fontSize?: number;
  /**
   * How to typeset the math. Defaults to `RenderMode.Dynamic`, which makes
   * every row at least as tall and deep as the cursor, or as an empty row's
   * placeholder when they're drawn, so that typing a letter with an ascender
   * or a descender, or filling in an empty row, doesn't change the size of
   * the math.
   */
  readonly renderMode?: Typesetter.RenderMode;
  readonly radicalDegreeAlgorithm?: Typesetter.RadicalDegreeAlgorithm;
  /**
   * The width of a stroke drawn around each glyph's outline in its own color,
   * as a fraction of the em. Defaults to 0, no stroke.
   */
  readonly glyphStrokeWidth?: number;
  /** Where to draw a variable font, by axis tag, e.g. `{ wght: 600 }`. */
  readonly fontVariations?: Readonly<Record<string, number>>;
  /**
   * How to draw empty rows, such as an empty numerator, so that the user can
   * see where they are. Defaults to `'solid'`. The top-level row never gets a
   * placeholder.
   */
  readonly emptyRowPlaceholders?: EmptyRowPlaceholders;

  /** The color of the math and the cursor. Defaults to black. */
  readonly color?: string;
  /**
   * The color to highlight a selection with. `MathInput` defaults it to its
   * color scheme's `selection` color; the editor on its own, to light blue.
   */
  readonly selectionColor?: string;
  /**
   * The color of the handles at the ends of a selection made by touch.
   * Defaults to the platform's blue.
   */
  readonly selectionHandleColor?: string;
  /**
   * The background of the loupe that magnifies the math while a finger moves
   * the cursor. `MathInput` defaults it to its color scheme's background;
   * the editor on its own, to white. Set it whenever the math has a color of
   * its own (`color`) or the host draws the background (`unstyled` on
   * `MathInput`), so that the math shows up on it.
   */
  readonly loupeColor?: string;
  /**
   * The placeholders' colors; see `MathView`. `MathInput` fills in any left
   * out from its color scheme's placeholders.
   */
  readonly placeholderColors?: Partial<Typesetter.SceneGraph.PlaceholderColors>;
  /** Draws the bounding box of each group and glyph. */
  readonly showHitboxes?: boolean;

  /** Called with the new state after each change, including cursor moves. */
  readonly onChange?: (state: Editor.State) => unknown;
  /** Called with the state when the user presses Enter. */
  readonly onSubmit?: (state: Editor.State) => unknown;
  /**
   * Called after rendering when the cursor has moved, or the state has
   * changed, with the cursor's box in the window (see `CursorRect`), e.g. to
   * show something beside the cursor.
   */
  readonly onCursorMove?: (rect: CursorRect) => void;
  /** See `MathView`. */
  readonly onMissingGlyph?: MissingGlyphCallback;
  /**
   * Whether focusing the editor shows the soft keyboard. Defaults to true,
   * or, inside a `MathProvider`, to showing its keypad instead. Set it
   * either way to leave that keypad out: false when the app shows its own.
   */
  readonly showSoftInputOnFocus?: boolean;
  /** Called when the editor gets the focus. */
  readonly onFocus?: () => void;
  /** Called when the editor loses the focus. */
  readonly onBlur?: () => void;

  /**
   * Names the editor for screen readers, which then read the math's TeX as
   * its value. Without it, they read the TeX as its name.
   */
  readonly 'aria-label'?: string;
  /** Tells screen readers what the editor is for, or how to use it. */
  readonly accessibilityHint?: string;
  readonly style?: StyleProp<ViewStyle>;
  /**
   * Finds the editor in tests. Its hidden input gets the ID with `-input`
   * added, the view the math is drawn in the ID with `-math` added, and the
   * `ScrollView` around it the ID with `-scroll` added.
   */
  readonly testID?: string;
};

// The selection color when the selectionColor prop is left out: the light
// blue of a text selection.
const DEFAULT_SELECTION_COLOR = '#b4d5fe';

// How long the cursor stays shown, and then hidden, while it blinks. It stays
// shown while the user types or moves it.
const BLINK_INTERVAL = 500;

// Shows the cursor for BLINK_INTERVAL, then hides it for as long, over and over
// while `active`. Each change to `restartKey`, such as a new state, starts the
// cycle over with the cursor shown, so it doesn't vanish while the user types.
const useBlink = (active: boolean, restartKey: unknown): boolean => {
  const [visible, setVisible] = React.useState(true);
  React.useEffect(() => {
    setVisible(true);
    if (!active) {
      return;
    }
    const timer = setInterval(
      () => setVisible((shown) => !shown),
      BLINK_INTERVAL,
    );
    return () => clearInterval(timer);
  }, [active, restartKey]);
  return active && visible;
};

// The modifier keys of a key press. They're only set on the web, where the
// event is a DOM keyboard event; React Native's own events leave them out.
const getModifiers = (
  nativeEvent: TextInputKeyPressEvent['nativeEvent'],
): Editor.KeyModifiers => {
  const event = nativeEvent as TextInputKeyPressEvent['nativeEvent'] & {
    readonly altKey?: boolean;
    readonly ctrlKey?: boolean;
    readonly metaKey?: boolean;
  };
  return {
    alt: event.altKey === true,
    ctrl: event.ctrlKey === true,
    meta: event.metaKey === true,
  };
};

/**
 * An editor for math, drawn with React Native Skia. It reads the font from
 * `FontDataContext` in `@math-blocks/react-common`. Pass a `ref` to get a
 * {@link MathEditorHandle}.
 *
 * It takes keys from a hidden `TextInput`, so that both hardware keyboards and
 * the soft keyboard type into it, and edits with the same reducer and key
 * mapping as `MathEditor` in `@math-blocks/react`.
 */
export const MathEditor = React.forwardRef<MathEditorHandle, MathEditorProps>(
  (props, ref) => {
    const { state, handle: core } = useEditorState({
      row: props.math,
      onChange: props.onChange,
      reducer,
    });
    const [active, setActive] = React.useState(false);
    const fontData = useFontData('MathEditor');

    const inputRef = React.useRef<TextInputInstance>(null);
    const rootRef = React.useRef<React.ComponentRef<typeof View>>(null);
    const canvasViewRef = React.useRef<React.ComponentRef<typeof View>>(null);
    const propsRef = React.useRef(props);
    propsRef.current = props;

    const handle = React.useMemo(
      (): MathEditorHandle => ({
        ...core,
        focus: () => inputRef.current?.focus(),
        blur: () => inputRef.current?.blur(),
        refresh: () => {},
      }),
      [core],
    );
    React.useImperativeHandle(ref, () => handle, [handle]);

    // The MathProvider around the editor, whose keypad shows in place of
    // the soft keyboard unless the app chose a keyboard with
    // showSoftInputOnFocus. A read-only or disabled editor can't be typed
    // in, so it leaves the keypad out too.
    //
    // An app usually has one MathProvider, at its root. It needs another
    // inside anything that opens a new native window, such as a Modal, a
    // react-native-screens or Expo Router modal or sheet, or a popover built
    // on Modal: the root provider's keypad would be hidden behind it. The
    // editor uses the nearest provider, which is the one in its window.
    // The package's README has more under "Modals and popovers".
    const mathProvider = React.useContext(MathProviderContext);
    const scroller = React.useContext(ScrollerContext);
    const withKeypad =
      mathProvider !== null &&
      props.showSoftInputOnFocus === undefined &&
      !props.readonly &&
      !props.disabled;
    const showSoftInputOnFocus = withKeypad
      ? false
      : props.showSoftInputOnFocus;
    const mathProviderRef = React.useRef(withKeypad ? mathProvider : null);
    mathProviderRef.current = withKeypad ? mathProvider : null;
    // When the editor gets the focus, it tells the provider and passes its
    // handle. This ref keeps both until the blur, when the editor tells the
    // provider again.
    //
    // mathProviderRef can't be used for the blur: by then the editor may
    // have become read-only or disabled, or may be unmounting, which makes
    // it null. The provider still needs to hear about the blur so that it
    // can hide the keypad.
    const focusedProvider = React.useRef<{
      readonly mathProvider: MathProviderContextValue;
      readonly handle: MathEditorHandle;
    } | null>(null);
    const releaseProvider = React.useCallback((): void => {
      focusedProvider.current?.mathProvider.blur(
        focusedProvider.current.handle,
      );
      focusedProvider.current = null;
    }, []);
    // An editor that's unmounted while it has the focus may get no blur
    // event, which would leave the keypad up, typing into nothing.
    React.useEffect(() => releaseProvider, [releaseProvider]);

    // Whether the input has the focus, for handleBlur to call onBlur once
    // per focus.
    const activeRef = React.useRef(false);
    const handleBlur = React.useCallback((): void => {
      if (!activeRef.current) {
        return;
      }
      activeRef.current = false;
      setActive(false);
      releaseProvider();
      propsRef.current.onBlur?.();
    }, [releaseProvider]);
    const handleFocus = (): void => {
      activeRef.current = true;
      setActive(true);
      const mathProvider = mathProviderRef.current;
      focusedProvider.current = mathProvider && { mathProvider, handle };
      mathProvider?.focus({ handle, view: rootRef, scroller });
      propsRef.current.onFocus?.();
    };

    // Turning `disabled` on doesn't always blur the TextInput on iOS and
    // Android, which would leave the cursor blinking and the editor focused
    // after it's enabled again. So blur it, and stop being active even if
    // the TextInput doesn't send a blur event; one that comes later does
    // nothing.
    React.useEffect(() => {
      if (props.disabled) {
        inputRef.current?.blur();
        handleBlur();
      }
    }, [props.disabled, handleBlur]);

    // On iOS and Android, one keystroke fires two events: onKeyPress, which
    // applies the key to the editor (so `/` starts a fraction), and then
    // onChangeText, because the key press can't be cancelled and its
    // character also lands in the TextInput. Applying both would type the key
    // twice. So keyedText holds the characters of key presses since the last
    // text change, and handleChangeText ignores them at the start of the text
    // it gets, inserting only what comes after. Text that arrives without key
    // presses, such as from autocomplete, dictation or an IME, is inserted in
    // full.
    const keyedText = React.useRef('');

    const handleKeyPress = (e: TextInputKeyPressEvent): void => {
      if (propsRef.current.readonly) {
        return;
      }
      const { key } = e.nativeEvent;
      // Enter submits, through onSubmitEditing. Shift on its own would start
      // extending the selection until it's released, and the TextInput has no
      // key-up event to say when that is.
      if (key === 'Enter' || key === 'Shift') {
        return;
      }
      const action = Editor.keyToAction(key, getModifiers(e.nativeEvent));
      if (!action) {
        return;
      }
      handle.apply(action);
      if (Platform.OS === 'web') {
        // Keep the character out of the input, so no text change follows.
        // Nothing is added to keyedText, which only a text change clears, so
        // that text pasted later isn't mistaken for these keys and ignored.
        e.preventDefault();
      } else if (key.length === 1) {
        // A key press can't be cancelled here, so its character also arrives
        // in the text change that follows. This only records it: the text
        // change is ignored in handleChangeText, below, which drops
        // keyedText from the start of the text it gets.
        keyedText.current += key;
      }
    };

    const handleChangeText = (text: string): void => {
      const keyed = keyedText.current;
      keyedText.current = '';
      // The input is kept empty, so `text` is what was just added. This is
      // where the text of key presses that handleKeyPress already applied is
      // ignored: `unkeyed` is `text` with keyedText dropped from its start.
      const unkeyed = text.startsWith(keyed) ? text.slice(keyed.length) : text;
      if (unkeyed !== '' && !propsRef.current.readonly) {
        handle.apply(Editor.textToActions(unkeyed));
      }
      // Clear the input. Its value is always '', so a render wouldn't.
      inputRef.current?.clear();
    };

    const handleSubmit = (): void => {
      propsRef.current.onSubmit?.(handle.getState());
    };

    const {
      fontSize: unscaledFontSize = 64,
      inline,
      emptyRowPlaceholders = 'solid',
      selectionColor = DEFAULT_SELECTION_COLOR,
    } = props;
    const fontSize = unscaledFontSize * useFontScale(props);

    // Where the finger is in the view the math is drawn in, while it moves
    // the cursor or a selection's end, for the loupe; null when no finger is.
    const [finger] = React.useState(makeFingerStore);
    const [loupeShown, setLoupeShown] = React.useState(false);
    const setLoupeX = (x: number | null): void => {
      finger.set(x);
      setLoupeShown(x !== null);
    };
    // The cursor stays shown, rather than blinking, while the loupe shows it.
    const cursorVisible = useBlink(active, state) || (active && loupeShown);

    // The math is typeset, and its drawing made, again only when something
    // they depend on changes, and not on every render: a drag renders the
    // editor each time the finger moves, for the loupe, and long math takes
    // a while to lay out and draw on a phone.
    const {
      fontVariations,
      renderMode = Typesetter.RenderMode.Dynamic,
      radicalDegreeAlgorithm,
      glyphStrokeWidth,
      color,
      showHitboxes,
      placeholderColors,
    } = props;
    const showActivePlaceholder = active && !props.readonly;
    // The characters the font can't draw are recorded as the math is
    // typeset, into a map made with the scene, rather than with
    // useMissingGlyphs, whose callback is new on each render and would
    // typeset the math again on every render.
    const reportsMissingGlyphs = props.onMissingGlyph !== undefined;
    const { scene, missingGlyphs } = React.useMemo(() => {
      const missing: MissingGlyphs = new Map();
      const recordMissingGlyph = reportsMissingGlyphs
        ? (char: string, group: string | undefined): void => {
            addMissingGlyph(missing, char, group);
          }
        : undefined;
      return {
        missingGlyphs: missing,
        scene: Typesetter.typeset(
          state.row,
          {
            fontData,
            fontVariations,
            baseFontSize: fontSize,
            mathStyle: inline
              ? Typesetter.MathStyle.Text
              : Typesetter.MathStyle.Display,
            cramped: false,
            renderMode,
            radicalDegreeAlgorithm,
            glyphStrokeWidth,
            selection: state.selection,
            emptyRowPlaceholders: emptyRowPlaceholders !== 'none',
            operators: TeX.operators,
            recordMissingGlyph,
          },
          {
            showCursor: cursorVisible,
            // A read-only editor's rows can't be filled in, so none is shown
            // as the one to fill in next.
            showActivePlaceholder,
            selectionColor,
          },
        ),
      };
    }, [
      state.row,
      state.selection,
      fontData,
      fontVariations,
      fontSize,
      inline,
      renderMode,
      radicalDegreeAlgorithm,
      glyphStrokeWidth,
      emptyRowPlaceholders,
      reportsMissingGlyphs,
      cursorVisible,
      showActivePlaceholder,
      selectionColor,
    ]);
    useReportMissingGlyphs(missingGlyphs, props.onMissingGlyph);
    const size = Typesetter.SceneGraph.getSceneSize(scene);
    const drawOptions = React.useMemo(
      (): DrawSceneOptions => ({
        color,
        showHitboxes,
        placeholders:
          emptyRowPlaceholders === 'none' ? undefined : emptyRowPlaceholders,
        placeholderColors,
      }),
      [color, showHitboxes, emptyRowPlaceholders, placeholderColors],
    );
    // Recorded as a picture with Skia's canvas calls, which is much quicker
    // than rendering drawScene's elements, and which the loupe draws too.
    const picture = useScenePicture(scene, drawOptions);

    const latestScene = React.useRef(scene);
    latestScene.current = scene;

    // The math scrolls sideways in a ScrollView when it's wider than the
    // editor. scrollX and scrollViewWidth follow the ScrollView, which has
    // no way to read them back. scrollViewWidth is the part of the editor
    // the math is seen through, not the math's width.
    const scrollRef = React.useRef<ScrollViewInstance>(null);
    const scrollX = React.useRef(0);
    const [scrollViewWidth, setScrollViewWidth] = React.useState<number | null>(
      null,
    );
    const handleScroll = (e: NativeSyntheticEvent<NativeScrollEvent>): void => {
      scrollX.current = e.nativeEvent.contentOffset.x;
    };
    // The offset again, set on the UI thread as the math scrolls, for the
    // selection handles to move with it in the same frame. The web has no UI
    // thread, and follows the scroll events.
    const [animatedScrollX] = React.useState(() => new Animated.Value(0));
    const latestHandleScroll = React.useRef(handleScroll);
    latestHandleScroll.current = handleScroll;
    const onScroll = React.useMemo(
      () =>
        Animated.event(
          [{ nativeEvent: { contentOffset: { x: animatedScrollX } } }],
          {
            useNativeDriver: Platform.OS !== 'web',
            listener: (e: NativeSyntheticEvent<NativeScrollEvent>) =>
              latestHandleScroll.current(e),
          },
        ),
      [animatedScrollX],
    );
    const handleLayout = (e: LayoutChangeEvent): void => {
      setScrollViewWidth(e.nativeEvent.layout.width);
    };

    // While a drag holds near the left or right edge, the math scrolls, and
    // what it drags follows. The loupe follows a touch's drag.
    const scrollViewWidthRef = React.useRef(scrollViewWidth);
    scrollViewWidthRef.current = scrollViewWidth;
    const mathWidthRef = React.useRef(0);
    mathWidthRef.current = Math.max(size.width, scrollViewWidth ?? 0);
    const dragByMouse = React.useRef(false);
    // Whether a drag is moving the cursor or a selection's end. The math
    // then scrolls only at its edges, rather than to the cursor after each
    // move, so that it doesn't jump past the finger.
    const dragging = React.useRef(false);
    const autoScroll = useEdgeAutoScroll({
      scrollRef,
      scrollX,
      getViewportWidth: () => scrollViewWidthRef.current,
      getContentWidth: () => mathWidthRef.current,
      onScrolled: (point) => {
        if (!dragByMouse.current) {
          setLoupeX(point.x);
        }
      },
    });
    const handleDrag = (drag: Drag | null): void => {
      dragByMouse.current = drag?.byMouse ?? false;
      dragging.current = drag !== null;
      setLoupeX(drag && !drag.byMouse ? drag.x : null);
      autoScroll(drag);
    };
    const getScrollX = (): number => scrollX.current;

    // The selection a touch made, or a handle changed last. Handles show
    // while it's still the editor's selection, so that typing, a key, or a
    // mouse changing the selection hides them.
    const [touchSelection, setTouchSelection] =
      React.useState<Editor.Selection | null>(null);
    const { gesture, selecting, movingCursor } = useTouchSelection({
      view: canvasViewRef,
      getScene: () => latestScene.current,
      active,
      enabled: !props.disabled,
      focus: handle.focus,
      apply: handle.apply,
      run: handle.run,
      onTouchSelect: () => setTouchSelection(handle.getState().selection),
      onDrag: handleDrag,
      getScrollX,
    });

    const { cursor } = scene;
    const offset = Typesetter.SceneGraph.getSceneOffset(scene);

    // Scrolls just enough to show the cursor, with a margin, as the web
    // editor does. It's rebuilt each render so that it sees the latest
    // cursor.
    const scrollToCursor = (): void => {
      const scroller = scrollRef.current;
      if (!cursor || !scroller || scrollViewWidth === null) {
        return;
      }
      // The drawing is the ScrollView's only content, so the cursor's
      // position in the drawing is its position in the content.
      const start = offset.x + cursor.x;
      const x = Typesetter.getScrollLeftToShow(
        { scrollLeft: scrollX.current, clientWidth: scrollViewWidth },
        start,
        start + cursor.width,
        Typesetter.getCursorMargin(fontSize, scrollViewWidth),
      );
      if (x !== scrollX.current) {
        scrollX.current = x;
        scroller.scrollTo({ x, animated: false });
      }
    };

    // After the state changes, or the cursor moves, scroll to the cursor and
    // report where it is in the window. Re-renders that change neither, such
    // as focusing the editor, leave the scroll position alone, so that it
    // stays where the user swiped it. A drag scrolls the math itself, at its
    // edges.
    const onCursorMoveRef = React.useRef(props.onCursorMove);
    onCursorMoveRef.current = props.onCursorMove;
    React.useLayoutEffect(() => {
      if (!dragging.current) {
        scrollToCursor();
      }
      const view = canvasViewRef.current;
      if (!cursor || !view || !onCursorMoveRef.current) {
        return;
      }
      view.measureInWindow((x, y) => {
        const left = x + offset.x + cursor.x;
        const top = y + offset.y + cursor.y;
        onCursorMoveRef.current?.({
          left,
          top,
          right: left + cursor.width,
          bottom: top + cursor.height,
          width: cursor.width,
          height: cursor.height,
        });
      });
      // scene, offset and scrollToCursor are new on every render; the
      // cursor's position stands in for them.
      // oxlint-disable-next-line react/exhaustive-deps
    }, [state, fontSize, cursor?.x, cursor?.y, cursor?.width, cursor?.height]);

    // When the editor gets narrower or wider, e.g. when the phone is turned,
    // scroll to the cursor again so that it doesn't end up past an edge.
    React.useLayoutEffect(() => {
      scrollToCursor();
      // oxlint-disable-next-line react/exhaustive-deps
    }, [scrollViewWidth]);

    const tex = React.useMemo(() => TeX.print(state.row), [state.row]);
    const label = props['aria-label'];

    return (
      <Pressable
        ref={rootRef}
        // Pressing the editor focuses it, which shows the soft keyboard.
        // Touches on the math are handled by the view the math is drawn in,
        // so this is for a press around the math, or a screen reader's.
        onPress={() => inputRef.current?.focus()}
        accessible={true}
        aria-label={label ?? tex}
        aria-valuetext={label !== undefined ? tex : undefined}
        accessibilityHint={props.accessibilityHint}
        aria-readonly={props.readonly || undefined}
        aria-disabled={props.disabled || undefined}
        disabled={props.disabled}
        style={props.style}
        testID={props.testID}
      >
        <TextInput
          ref={inputRef}
          style={styles.hiddenInput}
          value=""
          onKeyPress={handleKeyPress}
          onChangeText={handleChangeText}
          onSubmitEditing={handleSubmit}
          // Keep the focus, and the keyboard, after Enter. react-native-web
          // only reads the older blurOnSubmit.
          submitBehavior="submit"
          // oxlint-disable-next-line typescript/no-deprecated
          blurOnSubmit={Platform.OS === 'web' ? false : undefined}
          onFocus={handleFocus}
          onBlur={handleBlur}
          editable={!props.readonly && !props.disabled}
          showSoftInputOnFocus={showSoftInputOnFocus}
          // react-native-web ignores showSoftInputOnFocus. Browsers keep the
          // soft keyboard down for an input whose inputmode is none.
          inputMode={
            Platform.OS === 'web' && showSoftInputOnFocus === false
              ? 'none'
              : undefined
          }
          autoCorrect={false}
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
          // The editor around it is what screen readers see.
          aria-hidden={true}
          importantForAccessibility="no-hide-descendants"
          testID={props.testID ? `${props.testID}-input` : undefined}
        />
        {/* gesture-handler only recognizes gestures inside a
          GestureHandlerRootView. The editor has its own, so that apps don't
          need one; one inside another does nothing more. */}
        <GestureHandlerRootView style={styles.gestureRoot}>
          <AnimatedScrollView
            ref={scrollRef}
            horizontal
            onScroll={onScroll}
            scrollEventThrottle={16}
            onLayout={handleLayout}
            // A drag that's selecting, or moving the cursor, doesn't scroll.
            scrollEnabled={!selecting && !movingCursor}
            // Taps on the math reach it while the keyboard is up, rather than
            // only closing the keyboard.
            keyboardShouldPersistTaps="always"
            testID={props.testID ? `${props.testID}-scroll` : undefined}
          >
            <GestureDetector gesture={gesture}>
              <View
                ref={canvasViewRef}
                // As wide as the math, and at least as wide as the ScrollView.
                // Short math then still fills the editor, so a tap in the empty
                // space right of it reaches the gestures, which put the
                // cursor at the math's end, as a click there does on the web.
                // Long math makes this wider than the ScrollView, which scrolls.
                style={[size, { minWidth: scrollViewWidth ?? 0 }]}
                testID={props.testID ? `${props.testID}-math` : undefined}
              >
                {/* Skia's web Canvas puts its style straight on a <div>, so it must
              be one plain object. */}
                <Canvas style={size}>
                  <Picture picture={picture} />
                </Canvas>
              </View>
            </GestureDetector>
          </AnimatedScrollView>
          {/* The handles are drawn over the ScrollView, rather than in the
            overlay, so that they move with the math, and with any ScrollView
            around the editor, in the same frame. */}
          <SelectionHandles
            shown={
              active &&
              !selecting &&
              touchSelection !== null &&
              touchSelection === state.selection
            }
            color={props.selectionHandleColor ?? DEFAULT_SELECTION_HANDLE_COLOR}
            view={canvasViewRef}
            clip={rootRef}
            scene={scene}
            getScene={() => latestScene.current}
            getState={handle.getState}
            apply={handle.apply}
            onChange={setTouchSelection}
            onDrag={handleDrag}
            getScrollX={getScrollX}
            scrollX={animatedScrollX}
            viewportWidth={scrollViewWidth}
          />
        </GestureHandlerRootView>
        <Loupe
          finger={finger}
          enabled={active}
          scene={scene}
          view={canvasViewRef}
          clip={rootRef}
          picture={picture}
          fontSize={fontSize}
          color={props.loupeColor}
        />
      </Pressable>
    );
  },
);

MathEditor.displayName = 'MathEditor';

// gesture-handler's ScrollView, which can set an Animated.Value on the UI
// thread as it scrolls.
const AnimatedScrollView = Animated.createAnimatedComponent(ScrollView);

const baseReducer = Editor.getReducer(TeX.macros);

const sameCaret = (
  a: Editor.Selection['anchor'],
  b: Editor.Selection['anchor'],
): boolean => a.offset === b.offset && Editor.PathUtils.equals(a.path, b.path);

// The editor's reducer, but an action that leaves the state as it was returns
// the same state. A drag applies an action each time the finger moves, and
// most leave the selection where it was; a new state would render the editor
// again, and lay out its math, for nothing.
const reducer: Editor.Reducer = (state, action) => {
  const next = baseReducer(state, action);
  return next !== state &&
    next.row === state.row &&
    next.selecting === state.selecting &&
    sameCaret(next.selection.anchor, state.selection.anchor) &&
    sameCaret(next.selection.focus, state.selection.focus)
    ? state
    : next;
};

const styles = StyleSheet.create({
  // GestureHandlerRootView fills its parent by default: it uses `flex: 1`
  // only when it's given no style (`style ?? { flex: 1 }`), so an empty style
  // replaces that, and the editor's sizes itself to its content instead.
  gestureRoot: {},
  // The input that takes the keys. It has to be on screen, and have a size,
  // for iOS and Android to focus it and show the keyboard, so it's made
  // transparent rather than hidden.
  hiddenInput: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: 1,
    height: 1,
    opacity: 0,
    padding: 0,
    borderWidth: 0,
  },
});
