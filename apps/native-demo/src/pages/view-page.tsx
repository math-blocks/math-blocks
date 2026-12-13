import * as React from 'react';
import { ScrollView, Text, TextInput, View } from 'react-native';

import * as Tex from '@math-blocks/tex';
import type * as Editor from '@math-blocks/editor';
import { MathView } from '@math-blocks/react-native';
import type {
  EmptyRowPlaceholders,
  MathLayoutMetrics,
} from '@math-blocks/react-native';
import * as Typesetter from '@math-blocks/typesetter';

import { Chip, Choice, Toggle, useMathColors, useStyles } from '../ui';

const EXAMPLES = [
  'x=\\frac{-b\\pm\\sqrt{b^2-4ac}}{2a}',
  '\\sum_{n=1}^{\\infty}\\frac{1}{n^2}=\\frac{\\pi^2}{6}',
  '\\int_0^1 x^2\\,dx=\\frac{1}{3}',
  '\\left(\\frac{a}{b}\\right)^2+\\sqrt[3]{x+1}',
  '\\begin{pmatrix}a&b\\\\c&d\\end{pmatrix}',
  '\\frac{}{2}+x_{}',
];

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

const SENTENCE_FONT_SIZE = 18;

// Math in a line of text, sitting on the text's baseline. A view inside a
// Text is laid out inline with its bottom on the baseline, so it's moved down
// by the math's depth, the part below its baseline.
const InlineMath = ({
  tex,
  testID,
}: {
  readonly tex: string;
  readonly testID?: string;
}): React.ReactElement => {
  const math = React.useMemo(() => Tex.parse(tex), [tex]);
  const mathColors = useMathColors();
  const [metrics, setMetrics] = React.useState<MathLayoutMetrics | null>(null);
  const depth = metrics ? metrics.height - metrics.baseline : 0;
  return (
    <MathView
      math={math}
      {...mathColors}
      fontSize={SENTENCE_FONT_SIZE}
      mathStyle={Typesetter.MathStyle.Text}
      onLayoutMetrics={setMetrics}
      style={{ transform: [{ translateY: depth }] }}
      testID={testID}
    />
  );
};

/** `MathView`: TeX in, math out, with its options. */
export const ViewPage = (): React.ReactElement => {
  const styles = useStyles();
  const mathColors = useMathColors();
  const [tex, setTex] = React.useState(EXAMPLES[0]);
  const [fontSize, setFontSize] = React.useState(48);
  const [showHitboxes, setShowHitboxes] = React.useState(false);
  const [showSelection, setShowSelection] = React.useState(false);
  const [placeholders, setPlaceholders] =
    React.useState<EmptyRowPlaceholders>('dashed');

  const parsed = React.useMemo(() => parse(tex), [tex]);

  return (
    <>
      <Text style={styles.title}>MathView</Text>
      <Text style={styles.subtitle}>
        Draws math with React Native Skia: natively on iOS and Android, and with
        CanvasKit through react-native-web in a browser.
      </Text>

      <Text style={styles.label}>TeX</Text>
      <TextInput
        value={tex}
        onChangeText={setTex}
        style={styles.input}
        autoCapitalize="none"
        autoCorrect={false}
        multiline
        testID="view-tex"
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

      <Choice
        label="Size"
        options={[24, 32, 48, 64, 96]}
        value={fontSize}
        onChange={setFontSize}
        format={(size) => `${size}px`}
      />
      <Choice
        label="Empty rows"
        options={['dashed', 'solid', 'none'] as const}
        value={placeholders}
        onChange={setPlaceholders}
      />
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
        {'error' in parsed ? (
          <Text style={styles.error}>{parsed.error}</Text>
        ) : (
          // Wide math scrolls sideways, rather than running off the page.
          <ScrollView horizontal>
            <MathView
              math={parsed.row}
              {...mathColors}
              fontSize={fontSize}
              showHitboxes={showHitboxes}
              emptyRowPlaceholders={placeholders}
              selection={
                showSelection
                  ? selectFirst(Math.min(2, parsed.row.children.length))
                  : undefined
              }
              testID="view-math"
            />
          </ScrollView>
        )}
      </View>

      <Text style={styles.label}>In a sentence</Text>
      <View style={styles.preview}>
        <Text style={[styles.text, sentenceStyle]} testID="view-sentence">
          The roots of <InlineMath tex="ax^2+bx+c" /> are{' '}
          <InlineMath
            tex={'x=\\frac{-b\\pm\\sqrt{b^2-4ac}}{2a}'}
            testID="view-inline-math"
          />
          , so <InlineMath tex="y_1" /> is real when the discriminant is
          positive.
        </Text>
      </View>
    </>
  );
};

const sentenceStyle = {
  fontSize: SENTENCE_FONT_SIZE,
  // Room above and below each line for fractions.
  lineHeight: SENTENCE_FONT_SIZE * 2.4,
};
