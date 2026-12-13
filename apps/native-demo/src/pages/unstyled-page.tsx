import * as React from 'react';
import { Text, View } from 'react-native';

import * as Tex from '@math-blocks/tex';
import { MathInput } from '@math-blocks/react-native';

import { Choice, Toggle, useStyles, useTheme } from '../ui';

const INITIAL_ROW = Tex.parse('2x+\\frac{1}{3}=\\sqrt{y}');

/**
 * An unstyled `MathInput`: math edited in place, with no box, in the page's
 * own preview area. Focusing it brings up the keypad of the `MathProvider`
 * around the app, unless the system keyboard is turned on below.
 */
export const UnstyledPage = (): React.ReactElement => {
  const styles = useStyles();
  const theme = useTheme();
  const [row, setRow] = React.useState(INITIAL_ROW);
  const [fontSize, setFontSize] = React.useState(32);
  const [readonly, setReadonly] = React.useState(false);
  const [systemKeyboard, setSystemKeyboard] = React.useState(false);
  const [submitted, setSubmitted] = React.useState<string | null>(null);

  return (
    <>
      <Text style={styles.title}>Unstyled MathInput</Text>
      <Text style={styles.subtitle}>
        With `unstyled`, MathInput has no border, padding or background, for
        math edited in place or in a box the app draws itself. Tap to place the
        cursor. On a phone, long press and then drag to select, and swipe to
        scroll. In a browser, click and drag. Type `/` for a fraction, `^` for a
        superscript and `_` for a subscript.
      </Text>

      <View style={styles.preview}>
        <MathInput
          unstyled
          math={INITIAL_ROW}
          fontSize={fontSize}
          // The page's background, which the unstyled input doesn't draw.
          loupeColor={theme.background}
          readonly={readonly}
          // Left out, the editor uses the keypad.
          showSoftInputOnFocus={systemKeyboard ? true : undefined}
          onChange={(state) => setRow(state.row)}
          onSubmit={(state) => setSubmitted(Tex.print(state.row))}
          aria-label="Math editor"
          testID="unstyled"
        />
      </View>

      <Text style={styles.label}>TeX</Text>
      <Text style={styles.code} selectable testID="unstyled-tex">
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
          label="System keyboard instead of the keypad"
          value={systemKeyboard}
          onChange={setSystemKeyboard}
        />
      </View>
    </>
  );
};
