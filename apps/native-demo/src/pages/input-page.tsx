import * as React from 'react';
import { Text, View } from 'react-native';

import * as Tex from '@math-blocks/tex';
import type * as Editor from '@math-blocks/editor';
import { MathInput } from '@math-blocks/react-native';
import type { MathInputVariant } from '@math-blocks/react-native';

import { Choice, Toggle, useStyles } from '../ui';

const SAMPLE = Tex.parse('\\frac{1}{2}+x^2');

// Every kind of node the editor has, to try cursor placement and selection
// on: delimiters, sums and limits, fractions, roots with and without an index,
// subscripts and superscripts, accents, operator names and a matrix. It's
// wider than a phone, so it scrolls too.
const EVERYTHING = Tex.parse(
  String.raw`f(x)=\sum_{n=1}^{\infty}\frac{\sqrt[3]{x^{2n}}}{n!}+\left(\int_{0}^{1}\hat{v}_{i}\,dt\right)^{2}-\lim_{h\to0}\sin\theta+\vec{AB}\cdot\begin{pmatrix}a_{1}&\frac{1}{2}\\\bar{y}&\sqrt{z}\end{pmatrix}`,
);

// Whether `row` answers "Solve 2x + 3 = 7", as `4` or `x=4`.
const isFour = (row: Editor.types.CharRow): boolean =>
  ['4', 'x=4'].includes(Tex.print(row).replace(/\s/g, ''));

// Font sizes to try, from the web MathInput's small, medium and large sizes.
// The box grows with the math, and both follow the system text size.
const FONT_SIZES = [16, 22, 30] as const;
type FontSize = (typeof FONT_SIZES)[number];

/** `MathInput`: a math editor in a box, for answers in a form. */
export const InputPage = (): React.ReactElement => {
  const styles = useStyles();
  const [fontSize, setFontSize] = React.useState<FontSize>(22);
  const [variant, setVariant] = React.useState<MathInputVariant>('outlined');
  const [disabled, setDisabled] = React.useState(false);
  const [readonly, setReadonly] = React.useState(false);
  const [invalid, setInvalid] = React.useState(false);
  const [answer, setAnswer] = React.useState<{
    readonly row: Editor.types.CharRow;
    readonly checked: boolean;
  } | null>(null);

  const correct = answer !== null && isFour(answer.row);
  const wrong = answer !== null && answer.checked && !correct;

  return (
    <>
      <Text style={styles.title}>MathInput</Text>
      <Text style={styles.subtitle}>
        Math edited in a box that looks like a text field. Press the box outside
        the math to focus it, with the cursor at the nearer end.
      </Text>

      <Choice
        label="Font size"
        options={FONT_SIZES}
        value={fontSize}
        onChange={setFontSize}
      />
      <Choice
        label="Variant"
        options={['outlined', 'filled', 'underlined'] as const}
        value={variant}
        onChange={setVariant}
      />
      <View style={styles.row}>
        <Toggle label="Disabled" value={disabled} onChange={setDisabled} />
        <Toggle label="Read-only" value={readonly} onChange={setReadonly} />
        <Toggle label="Invalid" value={invalid} onChange={setInvalid} />
      </View>

      <View style={{ marginTop: 16, gap: 12 }}>
        <MathInput
          fontSize={fontSize}
          variant={variant}
          disabled={disabled}
          readonly={readonly}
          invalid={invalid}
          placeholder="Type some math"
          testID="input-empty"
        />
        <MathInput
          math={SAMPLE}
          fontSize={fontSize}
          variant={variant}
          disabled={disabled}
          readonly={readonly}
          invalid={invalid}
          suffix={<Text style={styles.note}>cm²</Text>}
          testID="input-sample"
        />
      </View>

      <Text style={[styles.title, { marginTop: 24 }]}>Every kind of node</Text>
      <Text style={styles.subtitle}>
        For trying out cursor placement and selection.
      </Text>
      <View style={{ marginTop: 8 }}>
        <MathInput
          math={EVERYTHING}
          fontSize={fontSize}
          variant={variant}
          disabled={disabled}
          readonly={readonly}
          invalid={invalid}
          aria-label="Every kind of node"
          testID="input-everything"
        />
      </View>

      <Text style={[styles.title, { marginTop: 24 }]}>In a sentence</Text>
      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          alignItems: 'center',
          marginTop: 8,
        }}
      >
        <Text style={styles.text}>Solve 2x + 3 = 7: x = </Text>
        <MathInput
          inline
          placeholder="?"
          invalid={wrong}
          aria-label="Answer"
          onChange={(state) => setAnswer({ row: state.row, checked: false })}
          onSubmit={(state) => setAnswer({ row: state.row, checked: true })}
          testID="input-answer"
        />
        <Text style={styles.text}> and press Enter.</Text>
      </View>
      {answer?.checked && (
        <Text
          style={correct ? styles.note : styles.error}
          testID="input-result"
        >
          {correct ? 'Correct!' : 'Not quite. Try again.'}
        </Text>
      )}
    </>
  );
};
