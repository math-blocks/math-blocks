// MathRenderer and MathEditor follow the system text size, as React Native's
// Text does. These run in Jest, whose React Native preset lets a test set the
// window's fontScale; see jest-font-scale.ts. MathInput's own tests are in
// math-input.native.test.tsx.
import { afterEach, beforeAll, describe, expect, test } from '@jest/globals';
import * as React from 'react';
import {
  act,
  cleanup,
  render,
  screen,
} from '@testing-library/react-native/pure';
import { StyleSheet } from 'react-native';

import type { FontData } from '@math-blocks/opentype';
import * as Tex from '@math-blocks/tex';

import type { FontScalingProps } from '../font-scale';
import { MathEditor } from '../math-editor';
import { MathRenderer } from '../math-renderer';
import { FontProvider } from './font-provider';
import { loadStix } from './fonts';
import { setFontScale } from './jest-font-scale';

let stix: FontData;
beforeAll(async () => {
  stix = await loadStix();
});
afterEach(async () => {
  setFontScale(1);
  await cleanup();
});

const ROW = Tex.parse('\\frac{x}{2}');

type Props = FontScalingProps & { readonly fontSize: number };

const components = {
  MathRenderer: {
    element: (props: Props) => <MathRenderer row={ROW} testID="m" {...props} />,
    // The view the math is drawn in, which is the math's size.
    view: 'm',
  },
  MathEditor: {
    element: (props: Props) => <MathEditor row={ROW} testID="m" {...props} />,
    view: 'm-math',
  },
};

describe.each(Object.entries(components))('%s', (_, { element, view }) => {
  const draw = async (props: Props): Promise<void> => {
    await render(<FontProvider value={stix}>{element(props)}</FontProvider>);
  };
  const height = (): number =>
    (
      StyleSheet.flatten(screen.getByTestId(view).props.style) as {
        readonly height: number;
      }
    ).height;
  const heightAt = async (props: Props): Promise<number> => {
    await draw(props);
    const result = height();
    await cleanup();
    return result;
  };

  test('the system text size scales fontSize', async () => {
    const doubled = await heightAt({ fontSize: 40 });
    setFontScale(2);
    expect(await heightAt({ fontSize: 20 })).toBe(doubled);
  });

  test('the math follows the text size as it changes', async () => {
    const doubled = await heightAt({ fontSize: 40 });
    await draw({ fontSize: 20 });
    await act(() => {
      setFontScale(2);
    });
    expect(height()).toBe(doubled);
  });

  test('allowFontScaling={false} ignores the text size', async () => {
    const unscaled = await heightAt({ fontSize: 20 });
    setFontScale(2);
    expect(await heightAt({ fontSize: 20, allowFontScaling: false })).toBe(
      unscaled,
    );
  });

  test('maxFontSizeMultiplier limits the text size', async () => {
    const limited = await heightAt({ fontSize: 30 });
    setFontScale(2);
    expect(await heightAt({ fontSize: 20, maxFontSizeMultiplier: 1.5 })).toBe(
      limited,
    );
  });
});
