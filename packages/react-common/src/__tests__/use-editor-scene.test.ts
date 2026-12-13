/**
 * @vitest-environment jsdom
 */
import fs from 'fs';
import path from 'path';

import { renderHook } from '@testing-library/react';
import type { RenderHookResult } from '@testing-library/react';

import * as Editor from '@math-blocks/editor';
import {
  getFontData,
  glyphGroups,
  loadFontSubsets,
} from '@math-blocks/opentype';
import type { FontData } from '@math-blocks/opentype';
import * as Tex from '@math-blocks/tex';
import * as Typesetter from '@math-blocks/typesetter';

import { useEditorScene } from '../use-editor-scene';
import type { EditorSceneOptions } from '../use-editor-scene';

// STIX Two Math, read from the subsets in @math-blocks/fonts, with the given
// glyph groups.
const loadStix = async (groups: readonly string[]): Promise<FontData> => {
  const font = await loadFontSubsets([...groups], async (group) => {
    const file = fs.readFileSync(
      path.join(
        __dirname,
        '../../../fonts/subsets/stix-two-math',
        `${group}.woff`,
      ),
    );
    const buffer = new ArrayBuffer(file.byteLength);
    new Uint8Array(buffer).set(file);
    return buffer;
  });
  return getFontData(font, 'STIX2');
};

let stix: FontData;
let stixBaseOnly: FontData;
// The typesetter keys the cursor's rect with Math.random(), so that it starts
// blinking again when it moves. Fixing it lets two scenes be compared.
beforeEach(() => {
  vi.spyOn(Math, 'random').mockReturnValue(0.5);
});
afterEach(() => {
  vi.restoreAllMocks();
});

// Whether the scene draws the cursor, a rect CSS blinks.
const drawsCursor = (scene: Typesetter.SceneGraph.Scene): boolean =>
  JSON.stringify(scene).includes('"className":"blink"');

beforeAll(async () => {
  stix = await loadStix(glyphGroups.map((group) => group.name));
  stixBaseOnly = await loadStix([]);
});

const stateOf = (tex: string): Editor.State => {
  const row = Tex.parse(tex);
  return {
    row,
    selection: Editor.SelectionUtils.makeSelection([], row.children.length),
    selecting: false,
  };
};

type HookProps = {
  readonly state: Editor.State;
  readonly options: EditorSceneOptions;
};

const setup = (
  initialProps: HookProps,
): RenderHookResult<ReturnType<typeof useEditorScene>, HookProps> =>
  renderHook(
    ({ state, options }: HookProps) => useEditorScene(state, options),
    { initialProps },
  );

// What both MathEditors typeset with by default.
const editorContext = (
  fontData: FontData,
  selection: Editor.Selection,
): Typesetter.Context => ({
  fontData,
  baseFontSize: 64,
  mathStyle: Typesetter.MathStyle.Display,
  cramped: false,
  renderMode: Typesetter.RenderMode.Dynamic,
  emptyRowPlaceholders: true,
  operators: Tex.operators,
  selection,
});

describe('useEditorScene', () => {
  test('typesets with the editors’ defaults', () => {
    const state = stateOf('\\frac{}{2}+x');
    const { result } = setup({
      state,
      options: { fontData: stix, active: true, showCursor: true },
    });
    expect(result.current.scene).toEqual(
      Typesetter.typeset(state.row, editorContext(stix, state.selection), {
        showCursor: true,
        showActivePlaceholder: true,
      }),
    );
  });

  test('passes the shared props and platform values to the typesetter', () => {
    const state = stateOf('\\frac{}{y}+\\sin x');
    const { result } = setup({
      state,
      options: {
        fontData: stix,
        fontSize: 30,
        inline: true,
        renderMode: Typesetter.RenderMode.Static,
        radicalDegreeAlgorithm: Typesetter.RadicalDegreeAlgorithm.MathML,
        glyphStrokeWidth: 0.02,
        fontVariations: { wght: 600 },
        emptyRowPlaceholders: 'none',
        active: false,
        showCursor: false,
        selectionColor: 'pink',
      },
    });
    expect(result.current.scene).toEqual(
      Typesetter.typeset(
        state.row,
        {
          ...editorContext(stix, state.selection),
          baseFontSize: 30,
          mathStyle: Typesetter.MathStyle.Text,
          renderMode: Typesetter.RenderMode.Static,
          radicalDegreeAlgorithm: Typesetter.RadicalDegreeAlgorithm.MathML,
          glyphStrokeWidth: 0.02,
          fontVariations: { wght: 600 },
          emptyRowPlaceholders: false,
        },
        {
          showCursor: false,
          showActivePlaceholder: false,
          selectionColor: 'pink',
        },
      ),
    );
  });

  test('shows no active placeholder in a read-only editor', () => {
    const state = stateOf('\\frac{}{2}');
    const { result } = setup({
      state,
      options: {
        fontData: stix,
        active: true,
        readonly: true,
        showCursor: true,
      },
    });
    expect(result.current.scene).toEqual(
      Typesetter.typeset(state.row, editorContext(stix, state.selection), {
        showCursor: true,
        showActivePlaceholder: false,
      }),
    );
  });

  test('keeps the scene when nothing it depends on changes', () => {
    const state = stateOf('x+1');
    const options: EditorSceneOptions = {
      fontData: stix,
      active: true,
      showCursor: true,
      fontVariations: { wght: 600 },
    };
    const { result, rerender } = setup({ state, options });
    const first = result.current.scene;
    // A new object with the same font variations isn't a change.
    rerender({ state, options: { ...options, fontVariations: { wght: 600 } } });
    expect(result.current.scene).toBe(first);
  });

  test('typesets again when the cursor is hidden', () => {
    const state = stateOf('x+1');
    const options = { fontData: stix, active: true, showCursor: true };
    const { result, rerender } = setup({ state, options });
    expect(drawsCursor(result.current.scene)).toBe(true);
    rerender({ state, options: { ...options, showCursor: false } });
    expect(drawsCursor(result.current.scene)).toBe(false);
  });

  test('reports the characters the font can’t draw after render', () => {
    const onMissingGlyph = vi.fn();
    const { result } = setup({
      state: stateOf('\\theta+1'),
      options: {
        fontData: stixBaseOnly,
        active: false,
        showCursor: false,
        onMissingGlyph,
      },
    });
    expect(onMissingGlyph.mock.calls).toEqual([['θ', 'trig-geometry']]);
    expect([...result.current.missingGlyphs.values()]).toEqual([
      ['θ', 'trig-geometry'],
    ]);
  });
});
