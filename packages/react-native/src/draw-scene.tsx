import * as React from 'react';
import { Picture } from '@shopify/react-native-skia';
import type { SkPicture } from '@shopify/react-native-skia';

import type { SceneGraph } from '@math-blocks/typesetter';

import { drawSceneToPicture } from './draw-scene-to-picture';
import type { DrawSceneOptions } from './draw-scene-to-picture';

export type {
  DrawSceneOptions,
  EmptyRowPlaceholders,
} from './draw-scene-to-picture';

// Disposing of a picture waits for the next frame, by which time the canvases
// that drew it have drawn the next one. Headless Skia, in Node, has no frames.
const afterNextFrame = (fn: () => void): void => {
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(fn);
  } else {
    setTimeout(fn, 0);
  }
};

/**
 * Records `scene` as a picture each time it or `options` change, and disposes
 * of each picture once it's been replaced and nothing draws it any more.
 *
 * On the web, a picture lives in CanvasKit's memory, which isn't garbage
 * collected, so a picture that isn't disposed of is never freed. On iOS and
 * Android it's freed once its JavaScript object is collected, which may be
 * long after it's replaced. An editor makes a new picture on each edit and
 * each move of the cursor, so either way the old ones would pile up.
 *
 * A picture is disposed of a frame after it's replaced, or after the
 * component unmounts, rather than at once: by then the canvases that drew it,
 * such as the editor's and the loupe's, have drawn the new one.
 *
 * @param scene The scene to draw.
 * @param options How to draw it. Only its values matter: a new object with the
 *   same values keeps the picture.
 * @returns The picture of the scene, the same one until `scene` or one of
 *   `options`'s values changes.
 */
export const useScenePicture = (
  scene: SceneGraph.Scene,
  options: DrawSceneOptions,
): SkPicture => {
  const { color, showHitboxes, highlight, placeholders } = options;
  // The placeholder colors are compared one by one, so that an object written
  // out in a component's props, new on each render, keeps the picture.
  const { borderColor, activeBorderColor, activeBackground, solidBackground } =
    options.placeholderColors ?? {};
  const picture = React.useMemo(
    () =>
      drawSceneToPicture(scene, {
        color,
        showHitboxes,
        highlight,
        placeholders,
        // Without the ones left out, which take the defaults.
        placeholderColors: Object.fromEntries(
          Object.entries({
            borderColor,
            activeBorderColor,
            activeBackground,
            solidBackground,
          }).filter(([, value]) => value !== undefined),
        ),
      }),
    [
      scene,
      color,
      showHitboxes,
      highlight,
      placeholders,
      borderColor,
      activeBorderColor,
      activeBackground,
      solidBackground,
    ],
  );
  React.useEffect(
    () => () => {
      afterNextFrame(() => picture.dispose?.());
    },
    [picture],
  );
  return picture;
};

type ScenePictureProps = {
  readonly scene: SceneGraph.Scene;
  readonly options: DrawSceneOptions;
};

// Draws the picture of a scene, recorded again only when it changes.
const ScenePicture = ({
  scene,
  options,
}: ScenePictureProps): React.ReactElement => (
  <Picture picture={useScenePicture(scene, options)} />
);

/**
 * Returns the Skia element that draws `scene`, with the top-left corner of the
 * drawing at (0, 0). The drawing is `SceneGraph.getSceneSize(scene)` in size.
 *
 * `MathRenderer` draws it in a `Canvas`. It can also be drawn off screen, for
 * example into a picture with Skia's `drawAsPicture`, to draw math as part of
 * something else. The scene is drawn as one picture, recorded with Skia's
 * canvas calls, which is much quicker than an element for each glyph. The
 * picture is recorded again only when the scene or one of the options
 * changes.
 *
 * @param scene The scene to draw.
 * @param options How to draw it.
 * @returns The element that draws it.
 */
export const drawScene = (
  scene: SceneGraph.Scene,
  options: DrawSceneOptions = {},
): React.ReactElement => <ScenePicture scene={scene} options={options} />;
