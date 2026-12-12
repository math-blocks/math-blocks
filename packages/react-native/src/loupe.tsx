import * as React from 'react';
import {
  Canvas,
  Group,
  Path,
  PathOp,
  Picture,
  Shadow,
  Skia,
  drawAsPicture,
} from '@shopify/react-native-skia';
import type { SkPicture } from '@shopify/react-native-skia';
import { Animated, Easing, StyleSheet } from 'react-native';
import type { LayoutRectangle } from 'react-native';

import * as Typesetter from '@math-blocks/typesetter';

import { drawScene } from './draw-scene';
import type { DrawSceneOptions } from './draw-scene';
import { layOutLoupe, LOUPE_RADIUS, POINTER_WIDTH } from './loupe-layout';
import type { LoupeLayout, LoupeSide } from './loupe-layout';
import { MathProviderContext } from './math-provider-context';
import type { ViewRef } from './math-provider-context';
import { OverlayPortal } from './overlay-portal';
import { useOverlayBoxes } from './overlay-boxes';

/** The loupe's `testID`, which finds it in tests. */
export const LOUPE_TEST_ID = 'math-loupe';

// How long the loupe takes to fade and grow in, and to slide to another row.
const SHOW_MS = 100;
const SLIDE_MS = 100;
// How big the loupe starts when it grows in.
const START_SCALE = 0.8;

const CARD_COLOR = 'white';
const SHADOW_COLOR = 'rgba(0, 0, 0, 0.2)';

// The card and its pointer, as one shape, in the canvas, whose top-left
// corner is at `origin` in the overlay. The two are joined into one outline,
// rather than drawn as two shapes in one path, where the strip they overlap
// in can cancel out and leave a seam, and so that the shadow falls around
// the outline as a whole.
const makeOutline = (
  layout: LoupeLayout,
  origin: { readonly x: number; readonly y: number },
): ReturnType<typeof Skia.Path.Make> => {
  const { card, base, tip, placement } = layout;
  const body = Skia.PathBuilder.Make()
    .addRRect(
      Skia.RRectXY(
        Skia.XYWHRect(
          card.x - origin.x,
          card.y - origin.y,
          card.width,
          card.height,
        ),
        LOUPE_RADIUS,
        LOUPE_RADIUS,
      ),
    )
    .build();
  const half = POINTER_WIDTH / 2;
  // The pointer starts a little inside the card, so that the two overlap.
  const pointer = Skia.PathBuilder.Make();
  if (placement === 'above') {
    pointer.moveTo(base.x - half - origin.x, base.y - 1 - origin.y);
    pointer.lineTo(tip.x - origin.x, tip.y - origin.y);
    pointer.lineTo(base.x + half - origin.x, base.y - 1 - origin.y);
  } else {
    const inside = placement === 'right' ? 1 : -1;
    pointer.moveTo(base.x + inside - origin.x, base.y - half - origin.y);
    pointer.lineTo(tip.x - origin.x, tip.y - origin.y);
    pointer.lineTo(base.x + inside - origin.x, base.y + half - origin.y);
  }
  pointer.close();
  return Skia.Path.MakeFromOp(body, pointer.build(), PathOp.Union) ?? body;
};

/**
 * Returns the Skia elements that draw the loupe laid out as `layout`: a card
 * with a pointer and a shadow, showing `scene` magnified. The canvas they're
 * drawn in covers `layout.bounds`, so its top-left corner is there.
 *
 * @param scene The editor's scene.
 * @param layout Where the loupe goes, and how far it magnifies.
 * @param options How the scene is drawn.
 * @param slideY How far the drawing is moved down from where the layout puts
 *   it, while it slides to another row.
 * @param picture The scene drawn already, by `useScenePicture`, which is much
 *   quicker to draw again than the scene. Without it, the scene is drawn.
 * @returns The loupe's Skia elements.
 */
export const drawLoupe = (
  scene: Typesetter.SceneGraph.Scene,
  layout: LoupeLayout,
  options: DrawSceneOptions = {},
  slideY = 0,
  picture: SkPicture | null = null,
): React.ReactElement => {
  const origin = { x: layout.bounds.x, y: layout.bounds.y };
  const { card, zoom } = layout;
  const cardX = card.x - origin.x;
  const cardY = card.y - origin.y;
  const clip = Skia.RRectXY(
    Skia.XYWHRect(cardX, cardY, card.width, card.height),
    LOUPE_RADIUS,
    LOUPE_RADIUS,
  );
  return (
    <Group>
      <Path path={makeOutline(layout, origin)} color={CARD_COLOR}>
        <Shadow dx={0} dy={1} blur={6} color={SHADOW_COLOR} />
      </Path>
      <Group clip={clip}>
        <Group
          transform={[
            { translateX: cardX + layout.translateX },
            { translateY: cardY + layout.translateY + slideY },
            { scale: zoom },
          ]}
        >
          {picture ? <Picture picture={picture} /> : drawScene(scene, options)}
        </Group>
      </Group>
    </Group>
  );
};

/**
 * The scene drawn as a picture, made again when the scene changes. The loupe
 * draws again each time the finger moves, and as it slides, and drawing the
 * whole scene each time is too slow on a phone for long math.
 *
 * @param scene The editor's scene.
 * @param options How the scene is drawn.
 * @returns The picture of the scene. Until the picture of a new scene is
 *   ready, which takes a moment, it's the last one, or null for the first.
 */
const useScenePicture = (
  scene: Typesetter.SceneGraph.Scene,
  options: DrawSceneOptions,
): SkPicture | null => {
  const [picture, setPicture] = React.useState<SkPicture | null>(null);
  React.useEffect(() => {
    let current = true;
    // Skia's Jest mock of drawAsPicture returns nothing.
    const drawn = drawAsPicture(drawScene(scene, options)) as
      | Promise<SkPicture>
      | undefined;
    void drawn?.then((next) => {
      if (current) {
        setPicture(next);
      }
    });
    return () => {
      current = false;
    };
  }, [scene, options]);
  return picture;
};

// Follows `target`, sliding to a new value over SLIDE_MS rather than jumping
// to it. It returns how far the value shown is from `target`.
const useSlide = (target: number): number => {
  const [lag, setLag] = React.useState(0);
  const previous = React.useRef(target);
  React.useLayoutEffect(() => {
    const from = previous.current - target + lag;
    previous.current = target;
    if (from === 0) {
      return;
    }
    const start = Date.now();
    let frame = 0;
    const tick = (): void => {
      const t = Math.min((Date.now() - start) / SLIDE_MS, 1);
      // Eases out, as a quadratic.
      setLag(from * (1 - t) * (1 - t));
      if (t < 1) {
        frame = requestAnimationFrame(tick);
      }
    };
    tick();
    return () => cancelAnimationFrame(frame);
    // Only a new target starts a slide; lag is read as it is then.
    // oxlint-disable-next-line react/exhaustive-deps
  }, [target]);
  return lag;
};

type CardProps = {
  readonly scene: Typesetter.SceneGraph.Scene;
  readonly layout: LoupeLayout;
  readonly options: DrawSceneOptions;
};

// The loupe's canvas, which fades and grows in when it's first shown.
const LoupeCanvas = ({
  scene,
  layout,
  options,
}: CardProps): React.ReactElement => {
  const shown = React.useRef(new Animated.Value(0)).current;
  React.useEffect(() => {
    Animated.timing(shown, {
      toValue: 1,
      duration: SHOW_MS,
      easing: Easing.out((t) => Easing.quad(t)),
      useNativeDriver: false,
    }).start();
  }, [shown]);
  // The drawing slides when it moves to another row, but follows the finger
  // along a row at once.
  const slideY = useSlide(layout.translateY);
  const picture = useScenePicture(scene, options);
  const { bounds, tip } = layout;
  // It grows from the pointer's tip.
  const pivot = { x: tip.x - bounds.x, y: tip.y - bounds.y };
  const scale = shown.interpolate({
    inputRange: [0, 1],
    outputRange: [START_SCALE, 1],
  });
  const size: LayoutRectangle = bounds;
  return (
    <Animated.View
      pointerEvents="none"
      aria-hidden={true}
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.loupe,
        {
          left: size.x,
          top: size.y,
          width: size.width,
          height: size.height,
          opacity: shown,
          transform: [{ scale }],
          transformOrigin: [pivot.x, pivot.y, 0],
        },
      ]}
      testID={LOUPE_TEST_ID}
    >
      <Canvas style={{ width: size.width, height: size.height }}>
        {drawLoupe(scene, layout, options, slideY, picture)}
      </Canvas>
    </Animated.View>
  );
};

/**
 * Where the finger is, in the view the math is drawn in, while it moves the
 * cursor or a selection's end, or null when no finger is. It's kept outside
 * React's state, so that a move of the finger renders only the loupe, rather
 * than the editor around it.
 */
export type FingerStore = {
  readonly get: () => number | null;
  readonly set: (x: number | null) => void;
  readonly subscribe: (listener: () => void) => () => void;
};

/**
 * Makes a store for where the finger is, which starts with no finger.
 *
 * @returns The store. Its listeners are called only when the value changes.
 */
export const makeFingerStore = (): FingerStore => {
  let x: number | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => x,
    set: (next) => {
      if (next !== x) {
        x = next;
        for (const listener of listeners) {
          listener();
        }
      }
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
};

type Props = {
  /** Where the finger is. The loupe shows while it's set. */
  readonly finger: FingerStore;
  /** Whether the loupe can show: false while the editor isn't focused. */
  readonly enabled: boolean;
  readonly scene: Typesetter.SceneGraph.Scene;
  /** The view the math is drawn in. */
  readonly view: React.RefObject<ViewRef | null>;
  /** The editor's view. The loupe goes above it. */
  readonly clip: React.RefObject<ViewRef | null>;
  /** How the editor draws the math, which the loupe draws the same way. */
  readonly options: DrawSceneOptions;
  /** The editor's font size, which sets the loupe's zoom. */
  readonly fontSize: number;
};

/**
 * Shows the math around the cursor, or the selection's moving end,
 * magnified above the editor, in the overlay of the `MathProvider` around
 * it, while the finger is set. Without a `MathProvider`, it draws nothing.
 */
export const Loupe = (props: Props): React.ReactElement | null => {
  const x = React.useSyncExternalStore(
    props.finger.subscribe,
    props.finger.get,
    props.finger.get,
  );
  const fingerX = props.enabled ? x : null;
  const shown = fingerX !== null;
  const boxes = useOverlayBoxes(shown, props.view, props.clip);
  const insets = React.useContext(MathProviderContext)?.overlay.insets;
  // Which side of the finger the card is on, when it's beside it, kept for
  // the whole drag. It's stored after each committed render, so that a
  // render React throws away or repeats doesn't change it.
  const side = React.useRef<LoupeSide | null>(null);
  const { scene } = props;
  const caret = scene.cursor;
  let layout: LoupeLayout | null = null;
  if (fingerX !== null && boxes && insets && caret) {
    const offset = Typesetter.SceneGraph.getSceneOffset(scene);
    layout = layOutLoupe({
      layer: boxes.layer,
      insets,
      view: boxes.view,
      clip: boxes.clip,
      drawing: Typesetter.SceneGraph.getSceneSize(scene),
      caret: {
        x: offset.x + caret.x,
        y: offset.y + caret.y,
        width: caret.width,
        height: caret.height,
      },
      firstX: offset.x,
      lastX: offset.x + scene.width,
      fingerX,
      side: side.current,
      fontSize: props.fontSize,
    });
  }
  const nextSide = layout?.side ?? null;
  React.useLayoutEffect(() => {
    side.current = nextSide;
  }, [nextSide]);
  if (!layout) {
    return null;
  }
  return (
    <OverlayPortal>
      <LoupeCanvas scene={scene} layout={layout} options={props.options} />
    </OverlayPortal>
  );
};

const styles = StyleSheet.create({
  loupe: { position: 'absolute' },
});
