import * as React from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  useColorScheme,
} from 'react-native';
import type {
  GestureResponderEvent,
  LayoutChangeEvent,
  StyleProp,
  TextStyle,
  ViewStyle,
} from 'react-native';

import * as Editor from '@math-blocks/editor';
import * as Typesetter from '@math-blocks/typesetter';

import type { EmptyRowPlaceholders } from './draw-scene';
import { useFontScale } from './font-scale';
import type { FontScalingProps } from './font-scale';
import { MathEditor } from './math-editor';
import type { MathEditorHandle, MathEditorProps } from './math-editor';

export type MathInputVariant = 'outlined' | 'filled' | 'underlined';

/**
 * Styles for MathInput's parts, added after the built-in ones (or used on
 * their own with `unstyled`), the same parts as `classNames` on the web
 * `MathInput`.
 */
export type MathInputStyles = {
  /** The box. The same as the `style` prop. */
  readonly root?: StyleProp<ViewStyle>;
  /** The view around the editor, which also holds the placeholder. */
  readonly math?: StyleProp<ViewStyle>;
  /** The placeholder's text, shown while the math is empty. */
  readonly placeholder?: StyleProp<TextStyle>;
  /** The view around `suffix`. */
  readonly suffix?: StyleProp<ViewStyle>;
};

/**
 * The colors of MathInput's built-in look, for a light or a dark color
 * scheme. The values are the web `MathInput`'s defaults.
 */
export type MathInputColors = {
  readonly text: string;
  readonly background: string;
  readonly filledBackground: string;
  readonly mutedBackground: string;
  readonly border: string;
  readonly strongBorder: string;
  readonly disabledBorder: string;
  readonly muted: string;
  readonly accent: string;
  readonly focusGlow: string;
  readonly invalid: string;
  /** The fill behind selected math. */
  readonly selection: string;
};

export const MATH_INPUT_COLORS: {
  readonly light: MathInputColors;
  readonly dark: MathInputColors;
} = {
  light: {
    text: '#1e1e1c',
    background: '#ffffff',
    filledBackground: '#f3f3f0',
    mutedBackground: '#f1f1ee',
    border: '#d9d9d3',
    strongBorder: '#5f5f5a',
    disabledBorder: '#e3e3de',
    muted: '#5f5f5a',
    accent: '#2b59c3',
    focusGlow: 'rgba(43, 89, 195, 0.1)',
    invalid: '#b42318',
    selection: '#b4d5fe',
  },
  dark: {
    text: '#f3f3f0',
    background: '#1e1e1c',
    filledBackground: '#2a2a27',
    mutedBackground: '#2a2a27',
    border: '#45453f',
    strongBorder: '#a3a39c',
    disabledBorder: '#34342f',
    muted: '#a3a39c',
    accent: '#7c9cf0',
    focusGlow: 'rgba(124, 156, 240, 0.12)',
    invalid: '#f07466',
    selection: '#34507f',
  },
};

/**
 * The handle a `MathInput`'s `ref` gets: `insert`, `run`, `apply` and
 * `getState`, as on the web editor's handle, and `focus` and `blur`.
 */
export type MathInputHandle = MathEditorHandle;

// The editor's props that MathInput passes on as they are, documented on
// MathEditorProps.
type EditorProps = Pick<
  MathEditorProps,
  | 'renderMode'
  | 'radicalDegreeAlgorithm'
  | 'glyphStrokeWidth'
  | 'fontVariations'
  | 'selectionColor'
  | 'selectionHandleColor'
  | 'loupeColor'
  | 'placeholderColors'
  | 'showHitboxes'
  | 'onCursorMove'
  | 'onMissingGlyph'
>;

export type MathInputProps = FontScalingProps &
  EditorProps & {
    /**
     * The math the input starts with, e.g. from `parse()` in
     * `@math-blocks/tex`. Defaults to empty math. A new `math` object, even
     * one with the same math, replaces the math and starts a new undo
     * history, so keep it in state or a ref rather than parsing it on each
     * render.
     */
    readonly math?: Editor.types.CharRow;
    /**
     * Shown where the cursor sits while the math is empty. A string is drawn
     * in the placeholder's style, and is also the screen reader hint when
     * `accessibilityHint` is left out.
     */
    readonly placeholder?: React.ReactNode;
    /**
     * `'outlined'` (the default) draws a border all round, `'filled'` a shaded
     * box with a bottom border, and `'underlined'` only a bottom border.
     */
    readonly variant?: MathInputVariant;
    /** A small input that sits on a line of text, e.g. a blank in a sentence. */
    readonly inline?: boolean;
    /** The math can't be changed or focused, and is drawn muted. */
    readonly disabled?: boolean;
    /** The math can be selected, but not changed. */
    readonly readonly?: boolean;
    /** Marks the math as wrong, e.g. after a check, with a red border. */
    readonly invalid?: boolean;
    /**
     * Leaves out the built-in look (the box, its colors, its padding and the
     * placeholder's position) but keeps the behaviour, for apps that style the
     * input themselves with `style` and `styles`.
     */
    readonly unstyled?: boolean;
    /**
     * The math's font size, in pixels, at the default system text size.
     * Defaults to 22, or 18 for an inline input. The box's padding, minimum
     * height and corner radius grow and shrink with it. The math and the box
     * are both scaled by the system text size, as `Text` is, unless
     * `allowFontScaling` is false; so is a string `placeholder`.
     */
    readonly fontSize?: number;
    /** Shown inside the box after the math, e.g. a "Correct" badge or a unit. */
    readonly suffix?: React.ReactNode;
    /**
     * How to draw empty rows inside the math, such as an empty numerator, so
     * that the user can see where they are: `'solid'` (the default) or
     * `'dashed'` boxes, or `'none'`. `placeholder` is shown instead while the
     * whole input is empty.
     */
    readonly emptyRowPlaceholders?: EmptyRowPlaceholders;
    /**
     * The color of the math. Defaults to the color scheme's text color, or its
     * muted color while disabled.
     */
    readonly color?: string;
    /**
     * Whether focusing the input shows the soft keyboard. Defaults to true,
     * or, inside a `MathProvider`, to showing its keypad instead. Set it
     * either way to leave that keypad out: false when the app shows its own.
     */
    readonly showSoftInputOnFocus?: boolean;

    /** Called after every change, including when only the cursor moves. */
    readonly onChange?: (state: Editor.State) => unknown;
    /** Called when Enter is pressed in the input. */
    readonly onSubmit?: (state: Editor.State) => unknown;
    /** Called when the input gets the focus. */
    readonly onFocus?: () => void;
    /** Called when the input loses the focus. */
    readonly onBlur?: () => void;

    /**
     * Names the input for screen readers, who then hear the math's TeX as its
     * value. Without it, the TeX is its name.
     */
    readonly 'aria-label'?: string;
    /** Tells screen readers what the input is for, or how to use it. */
    readonly accessibilityHint?: string;

    /** The box's style, after the built-in one. */
    readonly style?: StyleProp<ViewStyle>;
    /** Styles for the input's parts. See `MathInputStyles`. */
    readonly styles?: MathInputStyles;
    /**
     * Finds the input in tests. The editor inside it gets the ID with
     * `-editor` added, its hidden text input `-editor-input`, the view the
     * math is drawn in `-editor-math` and its `ScrollView` `-editor-scroll`.
     * The view around the editor gets `-math`, the placeholder
     * `-placeholder` and the suffix's view `-suffix`.
     */
    readonly testID?: string;
  };

const DEFAULT_FONT_SIZE = 22;
const INLINE_FONT_SIZE = 18;

// The box's padding, minimum height and corner radius, from the web
// MathInput's stylesheet: its medium size, whose math is 22px, and its inline
// input, whose math is 18px. They grow in step with the math's font size.
type Metrics = {
  readonly paddingVertical: number;
  readonly paddingHorizontal: number;
  readonly borderRadius: number;
  readonly minHeight: number;
};

const BOX: Metrics = {
  paddingVertical: 10,
  paddingHorizontal: 14,
  borderRadius: 10,
  minHeight: 48,
};

const INLINE: Metrics = {
  paddingVertical: 3,
  paddingHorizontal: 8,
  borderRadius: 8,
  minHeight: 0,
};
const INLINE_MIN_WIDTH = 40;

const scaleMetrics = (metrics: Metrics, scale: number): Metrics => ({
  paddingVertical: metrics.paddingVertical * scale,
  paddingHorizontal: metrics.paddingHorizontal * scale,
  borderRadius: metrics.borderRadius * scale,
  minHeight: metrics.minHeight * scale,
});

type BoxState = {
  /** The math's font size, after the system text size scales it. */
  readonly fontSize: number;
  readonly variant: MathInputVariant;
  readonly inline: boolean;
  readonly focused: boolean;
  readonly invalid: boolean;
  readonly readonly: boolean;
  readonly disabled: boolean;
};

/**
 * The box's built-in style for a state: the web `MathInput`'s look. Later
 * states win, as there, so an input that's disabled and invalid looks
 * disabled.
 */
export const getMathInputBoxStyle = (
  state: BoxState,
  colors: MathInputColors,
): ViewStyle => {
  const scale =
    state.fontSize / (state.inline ? INLINE_FONT_SIZE : DEFAULT_FONT_SIZE);
  let style: ViewStyle = {
    ...scaleMetrics(state.inline ? INLINE : BOX, scale),
    backgroundColor: colors.background,
  };
  if (state.inline) {
    style = {
      ...style,
      alignSelf: 'flex-start',
      minWidth: INLINE_MIN_WIDTH * scale,
    };
  }
  switch (state.variant) {
    case 'outlined':
      style = { ...style, borderWidth: 1.5, borderColor: colors.border };
      break;
    case 'filled':
      style = {
        ...style,
        borderBottomWidth: 2,
        borderColor: colors.strongBorder,
        borderBottomLeftRadius: 0,
        borderBottomRightRadius: 0,
        backgroundColor: colors.filledBackground,
      };
      break;
    case 'underlined':
      style = {
        ...style,
        paddingHorizontal: 2,
        borderBottomWidth: 1.5,
        borderColor: colors.strongBorder,
        borderRadius: 0,
        backgroundColor: 'transparent',
      };
      break;
  }
  if (state.focused) {
    style = { ...style, borderColor: colors.accent };
    if (state.variant === 'outlined') {
      style = { ...style, boxShadow: `0 0 0 4px ${colors.focusGlow}` };
    }
  }
  if (state.invalid) {
    style = { ...style, borderColor: colors.invalid };
  }
  if (state.readonly) {
    style = {
      ...style,
      borderColor: 'transparent',
      backgroundColor: colors.mutedBackground,
    };
  }
  if (state.disabled) {
    style = {
      ...style,
      borderColor: colors.disabledBorder,
      backgroundColor: colors.mutedBackground,
    };
  }
  return style;
};

/**
 * Edits math in a box drawn as a form input, with a placeholder, a focus
 * ring, variants, and disabled, read-only and invalid states, like the
 * web `MathInput`. A press on the box outside the math focuses the editor,
 * with the cursor at the nearer end of the math. Pass a `ref` to get the
 * input's `MathInputHandle`.
 *
 * It reads the font from `FontDataContext`, as `MathView` does, and picks
 * its colors, including the selection's and the empty rows' placeholders',
 * from the system's light or dark color scheme (`MATH_INPUT_COLORS` and
 * `SceneGraph.PLACEHOLDER_COLORS`).
 */
export const MathInput = React.forwardRef<MathInputHandle, MathInputProps>(
  (props, ref) => {
    const {
      math,
      placeholder,
      variant = 'outlined',
      inline = false,
      disabled = false,
      readonly = false,
      invalid = false,
      unstyled = false,
      fontSize: unscaledFontSize,
      suffix,
      styles: partStyles = {},
      testID,
    } = props;

    const fontSize =
      (unscaledFontSize ?? (inline ? INLINE_FONT_SIZE : DEFAULT_FONT_SIZE)) *
      useFontScale(props);
    const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
    const colors = MATH_INPUT_COLORS[scheme];
    // The color scheme's placeholders, with any the app gives in their place.
    // An undefined color keeps the scheme's. The colors are compared one by
    // one, so that an object written out in the props, new on each render,
    // keeps the same result.
    const {
      borderColor,
      activeBorderColor,
      activeBackground,
      solidBackground,
    } = props.placeholderColors ?? {};
    const placeholderColors = React.useMemo(() => {
      const defaults = Typesetter.SceneGraph.PLACEHOLDER_COLORS[scheme];
      return {
        borderColor: borderColor ?? defaults.borderColor,
        activeBorderColor: activeBorderColor ?? defaults.activeBorderColor,
        activeBackground: activeBackground ?? defaults.activeBackground,
        solidBackground: solidBackground ?? defaults.solidBackground,
      };
    }, [
      scheme,
      borderColor,
      activeBorderColor,
      activeBackground,
      solidBackground,
    ]);

    const initial = React.useMemo(
      () => math ?? Editor.builders.row([]),
      [math],
    );
    // The latest row, to know whether to show the placeholder. A new `math`
    // replaces it, as it replaces the editor's math.
    const [current, setCurrent] = React.useState(initial);
    const [shown, setShown] = React.useState(initial);
    if (shown !== initial) {
      setShown(initial);
      setCurrent(initial);
    }
    const [focused, setFocused] = React.useState(false);

    // The editor's handle, for presses on the box, which is also the
    // input's ref.
    const editor = React.useRef<MathEditorHandle | null>(null);
    const setEditor = React.useCallback(
      (handle: MathEditorHandle | null): void => {
        editor.current = handle;
        if (typeof ref === 'function') {
          ref(handle);
        } else if (ref) {
          ref.current = handle;
        }
      },
      [ref],
    );

    // Where the math starts in the box, to tell a press on the box's left
    // padding from one past the math.
    const mathX = React.useRef(0);
    const handleMathLayout = (e: LayoutChangeEvent): void => {
      mathX.current = e.nativeEvent.layout.x;
    };

    // A press on the box outside the math focuses the editor, with the
    // cursor at the end of the math nearer the press, as a mouse down on
    // the web MathInput's box does. A press on the editor itself goes to
    // the editor. Only a press on the box's own padding, left of the math,
    // goes to the start: a press on the suffix, which is a child of the box,
    // has a locationX in the suffix, so it's left out.
    // The Pressable is disabled along with the input, so this isn't called
    // then.
    const handleBoxPress = (e: GestureResponderEvent): void => {
      const onBox = e.target === e.currentTarget;
      const before = onBox && e.nativeEvent.locationX < mathX.current;
      editor.current?.run(before ? 'moveToStart' : 'moveToEnd');
      editor.current?.focus();
    };

    const empty = current.children.length === 0;
    const showPlaceholder =
      empty &&
      placeholder !== undefined &&
      placeholder !== null &&
      placeholder !== false;
    const hasSuffix =
      suffix !== undefined && suffix !== null && suffix !== false;

    const boxStyle = unstyled
      ? undefined
      : getMathInputBoxStyle(
          {
            fontSize,
            variant,
            inline,
            // Disabling the editor blurs it, but only after this render, so
            // hide the focus ring at once.
            focused: focused && !disabled,
            invalid,
            readonly,
            disabled,
          },
          colors,
        );

    return (
      <Pressable
        onPress={handleBoxPress}
        disabled={disabled}
        // The editor inside is what screen readers see.
        accessible={false}
        style={[styles.root, boxStyle, partStyles.root, props.style]}
        testID={testID}
      >
        <View
          style={[styles.math, partStyles.math]}
          onLayout={handleMathLayout}
          testID={testID ? `${testID}-math` : undefined}
        >
          <MathEditor
            ref={setEditor}
            math={initial}
            readonly={readonly}
            disabled={disabled}
            inline={inline}
            emptyRowPlaceholders={props.emptyRowPlaceholders}
            renderMode={props.renderMode}
            radicalDegreeAlgorithm={props.radicalDegreeAlgorithm}
            glyphStrokeWidth={props.glyphStrokeWidth}
            fontVariations={props.fontVariations}
            selectionColor={props.selectionColor ?? colors.selection}
            selectionHandleColor={props.selectionHandleColor}
            loupeColor={props.loupeColor ?? colors.background}
            placeholderColors={placeholderColors}
            showHitboxes={props.showHitboxes}
            onCursorMove={props.onCursorMove}
            onMissingGlyph={props.onMissingGlyph}
            fontSize={fontSize}
            // fontSize is already scaled by the system text size.
            allowFontScaling={false}
            color={props.color ?? (disabled ? colors.muted : colors.text)}
            showSoftInputOnFocus={props.showSoftInputOnFocus}
            onChange={(state) => {
              setCurrent(state.row);
              props.onChange?.(state);
            }}
            onSubmit={props.onSubmit}
            onFocus={() => {
              setFocused(true);
              props.onFocus?.();
            }}
            onBlur={() => {
              setFocused(false);
              props.onBlur?.();
            }}
            aria-label={props['aria-label']}
            accessibilityHint={
              props.accessibilityHint ??
              (typeof placeholder === 'string' ? placeholder : undefined)
            }
            testID={testID ? `${testID}-editor` : undefined}
          />
          {showPlaceholder && (
            <View
              style={unstyled ? undefined : styles.placeholderBox}
              pointerEvents="none"
              aria-hidden={true}
              importantForAccessibility="no-hide-descendants"
              testID={testID ? `${testID}-placeholder` : undefined}
            >
              {typeof placeholder === 'string' ? (
                <Text
                  style={[
                    unstyled ? undefined : { color: colors.muted },
                    unstyled ? undefined : styles.placeholderText,
                    partStyles.placeholder,
                  ]}
                  numberOfLines={1}
                  allowFontScaling={props.allowFontScaling}
                  maxFontSizeMultiplier={props.maxFontSizeMultiplier}
                >
                  {placeholder}
                </Text>
              ) : (
                placeholder
              )}
            </View>
          )}
        </View>
        {hasSuffix && (
          <View
            style={[unstyled ? undefined : styles.suffix, partStyles.suffix]}
            testID={testID ? `${testID}-suffix` : undefined}
          >
            {suffix}
          </View>
        )}
      </Pressable>
    );
  },
);

MathInput.displayName = 'MathInput';

const styles = StyleSheet.create({
  // Laid out like the web MathInput's box, with or without `unstyled`: the
  // math, then the suffix at the far end.
  root: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    maxWidth: '100%',
  },
  // Lets the editor shrink and scroll inside a box of fixed width.
  math: {
    flexShrink: 1,
    minWidth: 0,
    justifyContent: 'center',
  },
  // The placeholder sits over the empty editor, where the cursor is.
  placeholderBox: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    justifyContent: 'center',
  },
  placeholderText: {
    fontSize: 16,
  },
  suffix: {
    marginLeft: 'auto',
    flexDirection: 'row',
    alignItems: 'center',
  },
});
