import * as React from 'react';
import { Text, View } from 'react-native';

import * as Tex from '@math-blocks/tex';
import { MathInput, MathView } from '@math-blocks/react-native';

import { styles } from '../ui';

// The derivatives of x to the powers 1 to 40.
const DERIVATIVES = Array.from({ length: 40 }, (_, i) => {
  const n = i + 1;
  return Tex.parse(`\\frac{d}{dx}x^{${n}}=${n}x^{${n - 1}}`);
});

const ANSWERS = ['x^2', '\\frac{1}{x}', '\\sqrt{x+1}', 'e^{2x}'].map((tex) =>
  Tex.parse(tex),
);

/**
 * A page with more math than a browser has WebGL contexts for: 40
 * `MathView`s and 4 `MathInput`s. On the web, each draws on the CPU, so all
 * of them draw. The e2e tests check that they do.
 */
export const ManyPage = (): React.ReactElement => (
  <>
    <Text style={styles.title}>Lots of math</Text>
    <Text style={styles.subtitle}>
      Browsers keep only about 16 WebGL contexts on a page. On the web, math is
      drawn on the CPU, so a page can have more math than that. On iOS and
      Android, it’s drawn on the GPU.
    </Text>

    <Text style={styles.label}>Inputs</Text>
    <View style={styles.row}>
      {ANSWERS.map((math, i) => (
        <MathInput
          key={i}
          math={math}
          fontSize={24}
          aria-label={`Answer ${i + 1}`}
          testID={`many-input-${i}`}
        />
      ))}
    </View>

    <Text style={styles.label}>Derivatives</Text>
    <View style={styles.row} testID="many-views">
      {DERIVATIVES.map((math, i) => (
        <MathView key={i} math={math} fontSize={20} testID={`many-view-${i}`} />
      ))}
    </View>
  </>
);
