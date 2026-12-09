import * as React from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import {
  SafeAreaProvider,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';

import * as Tex from '@math-blocks/tex';
import type * as Editor from '@math-blocks/editor';
import type { FontFolder } from '@math-blocks/fonts';

import { FONTS, useFont } from './fonts';
import { MathRenderer } from './skia/math-renderer';
import type { EmptyRowPlaceholders } from './skia/scene-renderer';
import { DEFAULT_KEYPAD_STYLE, Keypad } from './skia/keypad';
import type { Key, KeypadStyle } from './skia/keypad';

const EXAMPLES = [
  'x=\\frac{-b\\pm\\sqrt{b^2-4ac}}{2a}',
  '\\sum_{n=1}^{\\infty}\\frac{1}{n^2}=\\frac{\\pi^2}{6}',
  '\\int_0^1 x^2\\,dx=\\frac{1}{3}',
  '\\left(\\frac{a}{b}\\right)^2+\\sqrt[3]{x+1}',
  '\\begin{pmatrix}a&b\\\\c&d\\end{pmatrix}',
  '\\frac{}{2}+x_{}',
];

const KEYS: readonly Key[] = [
  { label: '\\frac{}{}', insert: '\\frac{}{}' },
  { label: '\\sqrt{}', insert: '\\sqrt{}' },
  { label: '\\sqrt[]{}', insert: '\\sqrt[]{}' },
  { label: 'x^{}', insert: '^{}' },
  { label: 'x_{}', insert: '_{}' },
  { label: '\\pi', insert: '\\pi' },
  { label: '\\int', insert: '\\int' },
  { label: '\\sum', insert: '\\sum' },
  { label: '\\left(\\right)', insert: '\\left(\\right)' },
  { label: '\\le', insert: '\\le' },
  { label: '\\ge', insert: '\\ge' },
  { label: '\\pm', insert: '\\pm' },
  { label: '\\sin', insert: '\\sin' },
  { label: '\\log', insert: '\\log' },
  { label: '\\theta', insert: '\\theta' },
  { label: '\\infty', insert: '\\infty' },
];

// Style presets for the keypad, to try out looks while prototyping.
const KEYPAD_THEMES: Record<string, Partial<KeypadStyle>> = {
  Light: DEFAULT_KEYPAD_STYLE,
  Outlined: {
    background: '#ffffff',
    pressedBackground: '#eaf1fd',
    borderWidth: 1.5,
    borderColor: '#2f6fdf',
    labelColor: '#2f6fdf',
    placeholderColor: '#b6cdf5',
    radius: 12,
  },
  Dark: {
    background: '#30363d',
    pressedBackground: '#57606a',
    labelColor: '#f0f6fc',
    placeholderColor: '#6e7781',
    radius: 6,
  },
  Round: {
    keyWidth: 60,
    keyHeight: 60,
    radius: 30,
    background: '#ffe8cc',
    pressedBackground: '#ffc078',
    labelColor: '#7c2d12',
    placeholderColor: '#fdba74',
  },
};

const parse = (
  tex: string,
): { row: Editor.types.CharRow } | { error: string } => {
  try {
    return { row: Tex.parse(tex) };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
};

// Selects the top-level row's first `count` nodes, to show the selection
// layer.
const selectFirst = (count: number): Editor.Selection => ({
  anchor: { path: [], offset: 0 },
  focus: { path: [], offset: count },
});

const Chip = (props: {
  readonly label: string;
  readonly selected: boolean;
  readonly onPress: () => void;
}): React.ReactElement => (
  <Pressable
    onPress={props.onPress}
    style={[styles.chip, props.selected && styles.chipSelected]}
  >
    <Text style={props.selected ? styles.chipTextSelected : undefined}>
      {props.label}
    </Text>
  </Pressable>
);

const Toggle = (props: {
  readonly label: string;
  readonly value: boolean;
  readonly onChange: (value: boolean) => void;
}): React.ReactElement => (
  <Pressable
    style={styles.toggle}
    onPress={() => props.onChange(!props.value)}
    accessibilityRole="switch"
    accessibilityState={{ checked: props.value }}
  >
    <Switch value={props.value} onValueChange={props.onChange} />
    <Text>{props.label}</Text>
  </Pressable>
);

const Demo = (): React.ReactElement => {
  const [tex, setTex] = React.useState(EXAMPLES[0]);
  const [folder, setFolder] = React.useState<FontFolder>('stix-two-math');
  const [fontSize, setFontSize] = React.useState(48);
  const [showHitboxes, setShowHitboxes] = React.useState(false);
  const [showSelection, setShowSelection] = React.useState(false);
  const [placeholders, setPlaceholders] =
    React.useState<EmptyRowPlaceholders>('dashed');
  const fontData = useFont(folder);
  const [theme, setTheme] = React.useState('Light');
  const [labelSize, setLabelSize] = React.useState(24);
  const [renderTime, setRenderTime] = React.useState<number | null>(null);

  const parsed = React.useMemo(() => parse(tex), [tex]);

  // Keeps the page clear of the notch or Dynamic Island, the status bar and
  // the home indicator.
  const insets = useSafeAreaInsets();
  // The width inside the page's padding, and inside the preview's.
  const window = useWindowDimensions();
  const contentWidth =
    Math.min(window.width - insets.left - insets.right, MAX_PAGE_WIDTH) -
    2 * PAGE_PADDING;
  const previewWidth = contentWidth - 2 * (PREVIEW_PADDING + 1);

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[
        styles.page,
        {
          paddingTop: PAGE_PADDING + insets.top,
          paddingBottom: PAGE_PADDING + insets.bottom,
          marginLeft: insets.left,
          marginRight: insets.right,
        },
      ]}
    >
      <Text style={styles.title}>Skia scene graph renderer</Text>
      <Text style={styles.subtitle}>
        @math-blocks/typesetter scenes drawn with @shopify/react-native-skia:
        natively on iOS and Android, and with CanvasKit through react-native-web
        in a browser.
      </Text>

      <Text style={styles.label}>TeX</Text>
      <TextInput
        value={tex}
        onChangeText={setTex}
        style={styles.input}
        autoCapitalize="none"
        autoCorrect={false}
        multiline
      />
      <View style={styles.row}>
        {EXAMPLES.map((example, i) => (
          <Chip
            key={example}
            label={`Example ${i + 1}`}
            selected={tex === example}
            onPress={() => setTex(example)}
          />
        ))}
      </View>

      <Text style={styles.label}>Font</Text>
      <View style={styles.row}>
        {FONTS.map((font) => (
          <Chip
            key={font.folder}
            label={font.name}
            selected={folder === font.folder}
            onPress={() => setFolder(font.folder)}
          />
        ))}
      </View>

      <Text style={styles.label}>Size</Text>
      <View style={styles.row}>
        {[24, 32, 48, 64, 96].map((size) => (
          <Chip
            key={size}
            label={`${size}px`}
            selected={fontSize === size}
            onPress={() => setFontSize(size)}
          />
        ))}
      </View>

      <Text style={styles.label}>Empty rows</Text>
      <View style={styles.row}>
        {(['dashed', 'solid', 'none'] as const).map((value) => (
          <Chip
            key={value}
            label={value}
            selected={placeholders === value}
            onPress={() => setPlaceholders(value)}
          />
        ))}
      </View>

      <View style={styles.row}>
        <Toggle
          label="Hitboxes"
          value={showHitboxes}
          onChange={setShowHitboxes}
        />
        <Toggle
          label="Selection"
          value={showSelection}
          onChange={setShowSelection}
        />
      </View>

      <View style={styles.preview}>
        {!fontData ? (
          <Text>Loading font…</Text>
        ) : 'error' in parsed ? (
          <Text style={styles.error}>{parsed.error}</Text>
        ) : (
          <MathRenderer
            row={parsed.row}
            fontData={fontData}
            fontSize={fontSize}
            showHitboxes={showHitboxes}
            maxWidth={previewWidth}
            emptyRowPlaceholders={placeholders}
            selection={
              showSelection
                ? selectFirst(Math.min(2, parsed.row.children.length))
                : undefined
            }
          />
        )}
      </View>

      <Text style={styles.title}>Keypad</Text>
      <Text style={styles.subtitle}>
        {
          "Each key's label is typeset once and drawn off screen into an image, at the screen's pixel ratio. One Canvas then draws the keys and their images. Changing the theme or label size draws the labels again. Press a key to insert it."
        }
      </Text>
      <Text style={styles.label}>Theme</Text>
      <View style={styles.row}>
        {Object.keys(KEYPAD_THEMES).map((name) => (
          <Chip
            key={name}
            label={name}
            selected={theme === name}
            onPress={() => setTheme(name)}
          />
        ))}
      </View>
      <Text style={styles.label}>Label size</Text>
      <View style={styles.row}>
        {[18, 24, 30].map((size) => (
          <Chip
            key={size}
            label={`${size}px`}
            selected={labelSize === size}
            onPress={() => setLabelSize(size)}
          />
        ))}
      </View>
      {fontData && (
        <View style={styles.keypad}>
          <Keypad
            keys={KEYS}
            fontData={fontData}
            columns={8}
            maxWidth={contentWidth}
            keypadStyle={{ ...KEYPAD_THEMES[theme], labelSize }}
            onPress={(key) => setTex((current) => current + key.insert)}
            onRendered={setRenderTime}
          />
          {renderTime !== null && (
            <Text style={styles.note}>
              Labels drawn in {renderTime.toFixed(1)} ms
            </Text>
          )}
        </View>
      )}
    </ScrollView>
  );
};

export const App = (): React.ReactElement => (
  <SafeAreaProvider>
    <Demo />
  </SafeAreaProvider>
);

const MAX_PAGE_WIDTH = 960;
const PAGE_PADDING = 16;
const PREVIEW_PADDING = 16;

const styles = StyleSheet.create({
  // An explicit background, since Expo Go's own is dark when the phone is in
  // dark mode, and the math and text are drawn in dark colors.
  screen: { flex: 1, backgroundColor: 'white' },
  page: { padding: PAGE_PADDING, gap: 8, maxWidth: MAX_PAGE_WIDTH },
  title: { fontSize: 24, fontWeight: '600' },
  subtitle: { color: '#555', marginBottom: 8 },
  label: { fontWeight: '600', marginTop: 8 },
  input: {
    borderWidth: 1,
    borderColor: '#ccc',
    borderRadius: 6,
    padding: 8,
    fontFamily: 'monospace',
    color: 'black',
    minHeight: 40,
  },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    borderWidth: 1,
    borderColor: '#ccc',
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  chipSelected: { backgroundColor: '#2f6fdf', borderColor: '#2f6fdf' },
  chipTextSelected: { color: 'white' },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 },
  preview: {
    marginTop: 16,
    padding: PREVIEW_PADDING,
    borderWidth: 1,
    borderColor: '#e2e2e2',
    borderRadius: 8,
    alignItems: 'flex-start',
    minHeight: 120,
  },
  error: { color: '#b00020' },
  keypad: { marginTop: 8, gap: 8 },
  note: { color: '#555', fontSize: 12 },
});
