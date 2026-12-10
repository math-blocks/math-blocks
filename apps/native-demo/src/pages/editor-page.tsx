import * as React from 'react';
import { Text, View } from 'react-native';

import * as Tex from '@math-blocks/tex';
import type * as Editor from '@math-blocks/editor';
import type { FontData } from '@math-blocks/opentype';
import { MathEditor } from '@math-blocks/react-native';
import type { MathEditorHandle } from '@math-blocks/react-native';

import { DEFAULT_KEYPAD_STYLE, Keypad } from '../keypad';
import type { Key, KeypadStyle } from '../keypad';
import { Choice, Toggle, styles } from '../ui';

type EditorKey = Key & {
  // A command to run, or text to insert as if it were typed: `\sin ` types
  // the command's name, which the trailing space finishes.
  readonly action: { command: Editor.EditorCommand } | { text: string };
};

const KEYS: readonly EditorKey[] = [
  {
    label: '\\frac{}{}',
    name: 'fraction',
    action: { command: 'insertFraction' },
  },
  { label: '\\sqrt{}', name: 'square root', action: { command: 'insertSqrt' } },
  {
    label: 'x^{}',
    name: 'superscript',
    action: { command: 'insertSuperscript' },
  },
  { label: 'x_{}', name: 'subscript', action: { command: 'insertSubscript' } },
  { label: '\\pi', name: 'pi', action: { text: 'π' } },
  { label: '\\theta', name: 'theta', action: { text: 'θ' } },
  { label: '\\infty', name: 'infinity', action: { text: '∞' } },
  { label: '\\pm', name: 'plus or minus', action: { text: '±' } },
  { label: '\\le', name: 'less than or equal', action: { text: '≤' } },
  { label: '\\ge', name: 'greater than or equal', action: { text: '≥' } },
  { label: '\\int', name: 'integral', action: { text: '∫' } },
  { label: '\\sum', name: 'sum', action: { text: '∑' } },
  { label: '\\sin', name: 'sine', action: { text: '\\sin ' } },
  { label: '\\log', name: 'log', action: { text: '\\log ' } },
  { label: '(', name: 'left parenthesis', action: { text: '(' } },
  { label: ')', name: 'right parenthesis', action: { text: ')' } },
];

// Style presets for the keypad, to try out looks.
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

const INITIAL_ROW = Tex.parse('2x+\\frac{1}{3}=\\sqrt{y}');

/**
 * `MathEditor`, with an on-screen keypad. The keypad is an example that
 * lives in this app: it typesets each key's label once and draws it off
 * screen into an image.
 */
export const EditorPage = (props: {
  readonly fontData: FontData;
  readonly contentWidth: number;
}): React.ReactElement => {
  const editor = React.useRef<MathEditorHandle>(null);
  const [row, setRow] = React.useState(INITIAL_ROW);
  const [fontSize, setFontSize] = React.useState(32);
  const [readonly, setReadonly] = React.useState(false);
  const [useKeypad, setUseKeypad] = React.useState(false);
  const [submitted, setSubmitted] = React.useState<string | null>(null);
  const [theme, setTheme] = React.useState('Light');
  const [labelSize, setLabelSize] = React.useState(24);
  const [renderTime, setRenderTime] = React.useState<number | null>(null);

  const pressKey = (key: EditorKey): void => {
    const handle = editor.current;
    if (!handle) {
      return;
    }
    if ('command' in key.action) {
      handle.run(key.action.command);
    } else {
      handle.insert(key.action.text);
    }
    // Pressing a key takes the focus on the web. Give it back, so the cursor
    // shows and typing goes on where the key left off.
    handle.focus();
  };

  return (
    <>
      <Text style={styles.title}>MathEditor</Text>
      <Text style={styles.subtitle}>
        Tap to place the cursor. On a phone, long press and then drag to select,
        and swipe to scroll. In a browser, click and drag. Type `/` for a
        fraction, `^` for a superscript and `_` for a subscript.
      </Text>

      <View style={styles.preview}>
        <MathEditor
          ref={editor}
          row={INITIAL_ROW}
          fontSize={fontSize}
          readonly={readonly}
          showSoftInputOnFocus={!useKeypad}
          onChange={(state) => setRow(state.row)}
          onSubmit={(state) => setSubmitted(Tex.print(state.row))}
          aria-label="Math editor"
          testID="editor"
        />
      </View>

      <Text style={styles.label}>TeX</Text>
      <Text style={styles.code} selectable testID="editor-tex">
        {Tex.print(row)}
      </Text>
      {submitted !== null && (
        <Text style={styles.note}>Enter pressed with {submitted}</Text>
      )}

      <Choice
        label="Size"
        options={[24, 32, 48]}
        value={fontSize}
        onChange={setFontSize}
        format={(size) => `${size}px`}
      />
      <View style={styles.row}>
        <Toggle label="Read-only" value={readonly} onChange={setReadonly} />
        <Toggle
          label="Keypad instead of the soft keyboard"
          value={useKeypad}
          onChange={setUseKeypad}
        />
      </View>

      <Text style={styles.title}>Keypad</Text>
      <Text style={styles.subtitle}>
        {
          "Each key's label is typeset once and drawn off screen into an image, at the screen's pixel ratio. One Canvas then draws the keys and their images. Changing the theme or label size draws the labels again."
        }
      </Text>
      <Choice
        label="Theme"
        options={Object.keys(KEYPAD_THEMES)}
        value={theme}
        onChange={setTheme}
      />
      <Choice
        label="Label size"
        options={[18, 24, 30]}
        value={labelSize}
        onChange={setLabelSize}
        format={(size) => `${size}px`}
      />
      <View style={{ marginTop: 8, gap: 8 }}>
        <Keypad
          keys={KEYS}
          fontData={props.fontData}
          columns={8}
          maxWidth={props.contentWidth}
          keypadStyle={{ ...KEYPAD_THEMES[theme], labelSize }}
          onPress={pressKey}
          onRendered={setRenderTime}
        />
        {renderTime !== null && (
          <Text style={styles.note}>
            Labels drawn in {renderTime.toFixed(1)} ms
          </Text>
        )}
      </View>
    </>
  );
};
