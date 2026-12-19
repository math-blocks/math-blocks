// PNG snapshots of the loupe as drawLoupe draws it, with Skia's headless
// mode; see draw-scene.test.tsx. Its behaviour is tested in
// loupe.native.test.tsx, and where it goes in loupe-layout.test.ts in
// @math-blocks/react-common.
import * as React from 'react';
import { LoadSkiaWeb } from '@shopify/react-native-skia/lib/module/web';
import type { SkImage } from '@shopify/react-native-skia';

import * as Editor from '@math-blocks/editor';
import type { FontData } from '@math-blocks/opentype';
import * as Tex from '@math-blocks/tex';
import * as Typesetter from '@math-blocks/typesetter';

import type * as Loupe from '../loupe';
import { layOutLoupe } from '@math-blocks/react-common';
import type * as DrawSceneToPicture from '../draw-scene-to-picture';
import { loadStix } from './fonts';
import { expectToMatchImageSnapshot } from './image-snapshot';

type Headless = typeof import('@shopify/react-native-skia/lib/module/headless');

let drawLoupe: typeof Loupe.drawLoupe;
let drawSceneToPicture: typeof DrawSceneToPicture.drawSceneToPicture;
let headless: Headless;
let stix: FontData;

beforeAll(async () => {
  await LoadSkiaWeb();
  // Imported after LoadSkiaWeb, which sets up the CanvasKit they draw with.
  ({ drawLoupe } = await import('../loupe'));
  ({ drawSceneToPicture } = await import('../draw-scene-to-picture'));
  headless = await import('@shopify/react-native-skia/lib/module/headless');
  stix = await loadStix();
});

// Typesets `tex` with the cursor after its `offset`th node, as the editor
// does while the loupe shows it.
const typeset = (
  tex: string,
  fontSize: number,
  offset: number,
): Typesetter.SceneGraph.Scene => {
  const row = Tex.parse(tex);
  return Typesetter.typeset(
    row,
    {
      fontData: stix,
      baseFontSize: fontSize,
      mathStyle: Typesetter.MathStyle.Display,
      cramped: false,
      renderMode: Typesetter.RenderMode.Dynamic,
      operators: Tex.operators,
      selection: Editor.SelectionUtils.makeSelection([], offset),
      emptyRowPlaceholders: true,
    },
    { showCursor: true },
  );
};

// Draws the loupe for an editor 300 wide, halfway down a phone's screen, with
// the finger at `fingerX` in the math.
const drawCase = async (
  scene: Typesetter.SceneGraph.Scene,
  fontSize: number,
  fingerX: number,
  // How far down the screen the editor is.
  editorTop = 390,
  // The card's color and the math's, for a dark color scheme.
  colors?: { readonly card: string; readonly math: string },
): Promise<SkImage> => {
  const offset = Typesetter.SceneGraph.getSceneOffset(scene);
  const drawing = Typesetter.SceneGraph.getSceneSize(scene);
  const caret = scene.cursor!;
  const layout = layOutLoupe({
    layer: { width: 390, height: 800 },
    insets: { top: 0, right: 0, bottom: 0, left: 0 },
    view: {
      x: 20,
      y: editorTop + 10,
      width: drawing.width,
      height: drawing.height,
    },
    clip: { x: 10, y: editorTop, width: 370, height: drawing.height + 20 },
    drawing,
    caret: {
      x: offset.x + caret.x,
      y: offset.y + caret.y,
      width: caret.width,
      height: caret.height,
    },
    firstX: offset.x,
    lastX: offset.x + scene.width,
    fingerX,
    side: null,
    fontSize,
  });
  const { bounds } = layout;
  const surface = headless.makeOffscreenSurface(
    Math.ceil(bounds.width),
    Math.ceil(bounds.height),
  );
  // On light grey, so that the white card and its shadow show.
  return headless.drawOffscreen(
    surface,
    <headless.Group>
      <headless.Fill color="#e5e5ea" />
      {drawLoupe(
        layout,
        drawSceneToPicture(scene, { color: colors?.math }),
        0,
        colors?.card,
      )}
    </headless.Group>,
  );
};

describe('drawLoupe', () => {
  test('magnifies small math the most', async () => {
    const scene = typeset('x^2+\\frac{1}{2}', 16, 2);
    const image = await drawCase(scene, 16, scene.cursor!.x);
    expectToMatchImageSnapshot(headless, image, 'loupe-small-font');
  });

  test('magnifies large math the least, cut to the card', async () => {
    const scene = typeset('x^2+\\frac{1}{2}=y', 64, 2);
    const image = await drawCase(scene, 64, scene.cursor!.x);
    expectToMatchImageSnapshot(headless, image, 'loupe-large-font');
  });

  test("at the screen's left edge, points along to the cursor", async () => {
    const scene = typeset('x^2+\\frac{1}{2}', 32, 0);
    const image = await drawCase(scene, 32, 0);
    expectToMatchImageSnapshot(headless, image, 'loupe-left-edge');
  });

  test('with no room above the editor, goes beside the finger', async () => {
    const scene = typeset('x^2+\\frac{1}{2}', 32, 2);
    const image = await drawCase(scene, 32, scene.cursor!.x, 10);
    expectToMatchImageSnapshot(headless, image, 'loupe-beside-finger');
  });

  test('draws light math on a card of the color given', async () => {
    const scene = typeset('x^2+\\frac{1}{2}', 16, 2);
    const image = await drawCase(scene, 16, scene.cursor!.x, 390, {
      card: '#1e1e1c',
      math: '#f3f3f0',
    });
    expectToMatchImageSnapshot(headless, image, 'loupe-dark');
  });
});
