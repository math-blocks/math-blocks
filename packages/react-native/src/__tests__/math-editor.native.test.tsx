// MathEditor on iOS and Android, where its behaviour differs from the web's.
// These tests run in Jest with React Native's preset, so the events are React
// Native's own; see jest.config.js. Platform.OS is 'ios', the preset's default
// platform. MathEditor only tells the web apart, so Android takes the same
// path. The rest of
// MathEditor's tests run in Vitest with react-native-web, in
// math-editor.test.tsx.
import { afterEach, beforeAll, describe, expect, test } from '@jest/globals';
import * as React from 'react';
// The pure entry leaves out RNTL's Jest matchers. Their global types would
// clash with jest-dom's in the Vitest tests, which tsc checks in the same
// program. It also leaves out the automatic cleanup, which afterEach does.
import {
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react-native/pure';

import * as Editor from '@math-blocks/editor';
import type { FontData } from '@math-blocks/opentype';
import * as Tex from '@math-blocks/tex';

import { MathEditor } from '../math-editor';
import type { MathEditorHandle } from '../math-editor';
import { FontProvider } from './font-provider';
import { loadStix } from './fonts';

let stix: FontData;
beforeAll(async () => {
  stix = await loadStix();
});
afterEach(cleanup);

const tex = (state: Editor.State): string => Tex.print(state.row);

const renderEditor = async (): Promise<
  React.RefObject<MathEditorHandle | null>
> => {
  const handle = React.createRef<MathEditorHandle>();
  await render(
    <FontProvider value={stix}>
      <MathEditor ref={handle} row={Editor.builders.row([])} testID="editor" />
    </FontProvider>,
  );
  return handle;
};

// The hidden input that takes the keys. It's hidden from screen readers,
// which RNTL's queries leave out unless asked.
const getInput = (): ReturnType<typeof screen.getByTestId> =>
  screen.getByTestId('editor-input', { includeHiddenElements: true });

// A key press, as iOS and Android report it to onKeyPress. Unlike on the web,
// it can't be cancelled, so its character also reaches the input.
const press = (key: string): Promise<void> =>
  fireEvent(getInput(), 'keyPress', {
    nativeEvent: { key },
  });

const changeText = (text: string): Promise<void> =>
  fireEvent.changeText(getInput(), text);

describe('MathEditor on iOS and Android', () => {
  // A key press's character also arrives as a text change, which handleChangeText ignores.
  test("text a key press already typed isn't typed again", async () => {
    const handle = await renderEditor();
    await press('a');
    await changeText('a');
    expect(tex(handle.current!.getState())).toEqual('a');
    await press('/');
    await changeText('/');
    expect(tex(handle.current!.getState())).toEqual('\\frac{a}{}');
  });

  test('text that arrives with a key press, past its character, is inserted', async () => {
    const handle = await renderEditor();
    await press('a');
    await changeText('ab');
    expect(tex(handle.current!.getState())).toEqual('ab');
  });
});
