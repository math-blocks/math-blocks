// MathInput passes the editor's props on to the MathEditor inside it. The
// editor is wrapped to record the props it gets, since its drawing doesn't
// show most of them.
import { afterEach, beforeAll, expect, jest, test } from '@jest/globals';
import * as React from 'react';
import * as ReactNative from 'react-native';
import { cleanup, render } from '@testing-library/react-native/pure';

import type { FontData } from '@math-blocks/opentype';
import * as Tex from '@math-blocks/tex';
import * as Typesetter from '@math-blocks/typesetter';

import type { MathEditorProps } from '../math-editor';
import { MATH_INPUT_COLORS, MathInput } from '../math-input';
import type { MathInputProps } from '../math-input';
import { FontProvider } from './font-provider';
import { loadStix } from './fonts';

// jest.mock's factory may only use variables whose names start with `mock`.
const mockEditorProps: MathEditorProps[] = [];

jest.mock('../math-editor', () => {
  const actual =
    jest.requireActual<typeof import('../math-editor')>('../math-editor');
  const ReactInMock = jest.requireActual<typeof import('react')>('react');
  return {
    ...actual,
    MathEditor: ReactInMock.forwardRef(
      (props: MathEditorProps, ref: React.Ref<unknown>) => {
        mockEditorProps.push(props);
        return ReactInMock.createElement(actual.MathEditor, {
          ...props,
          ref,
        } as React.ComponentProps<typeof actual.MathEditor>);
      },
    ),
  };
});

let stix: FontData;
beforeAll(async () => {
  stix = await loadStix();
});
afterEach(async () => {
  await cleanup();
});

test('MathInput passes the editor props on to its editor', async () => {
  const passed = {
    renderMode: Typesetter.RenderMode.Static,
    radicalDegreeAlgorithm: Typesetter.RadicalDegreeAlgorithm.MathML,
    glyphStrokeWidth: 0.02,
    fontVariations: { wght: 600 },
    selectionColor: '#ffcc00',
    selectionHandleColor: '#00aa00',
    loupeColor: '#123456',
    placeholderColors: { borderColor: '#999999' },
    showHitboxes: true,
    onCursorMove: () => {},
    onMissingGlyph: () => {},
  } as const satisfies Partial<MathInputProps>;
  await render(
    <FontProvider value={stix}>
      <MathInput math={Tex.parse('x')} {...passed} />
    </FontProvider>,
  );
  expect(mockEditorProps.at(-1)).toMatchObject(passed);
});

test("MathInput's loupe is its color scheme's background by default", async () => {
  await render(
    <FontProvider value={stix}>
      <MathInput math={Tex.parse('x')} />
    </FontProvider>,
  );
  expect(mockEditorProps.at(-1)?.loupeColor).toBe(
    MATH_INPUT_COLORS.light.background,
  );
});

test("MathInput's selection and placeholders follow a dark color scheme", async () => {
  // React Native's Jest preset makes useColorScheme a mock that returns
  // 'light'. That's put back afterwards, since every test shares the mock.
  const useColorScheme = ReactNative.useColorScheme as unknown as jest.Mock<
    () => string
  >;
  useColorScheme.mockImplementation(() => 'dark');
  try {
    await render(
      <FontProvider value={stix}>
        <MathInput
          math={Tex.parse('x')}
          placeholderColors={{
            borderColor: '#999999',
            activeBorderColor: undefined,
          }}
        />
      </FontProvider>,
    );
    expect(mockEditorProps.at(-1)).toMatchObject({
      selectionColor: MATH_INPUT_COLORS.dark.selection,
      placeholderColors: {
        ...Typesetter.SceneGraph.PLACEHOLDER_COLORS.dark,
        borderColor: '#999999',
      },
    });
  } finally {
    useColorScheme.mockImplementation(() => 'light');
  }
});
