import * as React from 'react';
import { createPortal } from 'react-dom';

import * as Typesetter from '@math-blocks/typesetter';
import {
  layOutLoupe,
  LOUPE_RADIUS,
  POINTER_WIDTH,
} from '@math-blocks/react-common';
import type { Insets, LoupeLayout, LoupeSide } from '@math-blocks/react-common';

import SceneView from './scene-view';
import type { EmptyRowPlaceholders } from './scene-view';
import styles from './loupe.module.css';

/**
 * Where the finger is, in client coordinates, while it drags the cursor or a
 * selection's end, or null when no finger is. It's kept outside React's
 * state, so that a move of the finger renders only the loupe, rather than
 * the editor around it.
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

/** The attribute that marks the loupe, which finds it in tests. */
export const LOUPE_ATTRIBUTE = 'data-math-loupe';

// The card's color behind dark math, and behind light math, as in dark mode.
const LIGHT_CARD = '#ffffff';
const DARK_CARD = '#2c2c2e';

// The placeholders' custom properties, which the loupe copies from the
// editor: it's drawn in a portal, outside the elements that may set them.
const PLACEHOLDER_PROPERTIES = [
  'border-color',
  'active-border-color',
  'active-background',
  'solid-background',
];

type Colors = {
  // The math's color.
  readonly color: string;
  // The card's color.
  readonly background: string;
  // The placeholders' colors, as custom properties.
  readonly properties: Readonly<Record<string, string>>;
};

// Whether a CSS color, as getComputedStyle gives it, is light, as math drawn
// in dark mode is.
const isLight = (color: string): boolean => {
  const channels = color.match(/[\d.]+/g)?.map(Number);
  if (!channels || channels.length < 3) {
    return false;
  }
  const [r, g, b] = channels;
  // Relative luminance, near enough for picking a light or a dark card.
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 > 0.5;
};

// Reads the colors the editor draws its math in, so that the loupe draws it
// the same way, on a card that it shows up on.
const readColors = (svg: SVGSVGElement, background?: string): Colors => {
  const style = getComputedStyle(svg);
  const properties: Record<string, string> = {};
  for (const name of PLACEHOLDER_PROPERTIES) {
    const value =
      style.getPropertyValue(`--math-placeholder-${name}`).trim() ||
      style.getPropertyValue(`--_math-placeholder-${name}`).trim();
    if (value) {
      properties[`--math-placeholder-${name}`] = value;
    }
  }
  return {
    color: style.color,
    background: background ?? (isLight(style.color) ? DARK_CARD : LIGHT_CARD),
    properties,
  };
};

// What the page shows of the window: all of it, less any part that zooming
// in, or the phone's keyboard, hides. The loupe stays inside it.
const getInsets = (width: number, height: number): Insets => {
  const viewport = window.visualViewport;
  if (!viewport) {
    return { top: 0, right: 0, bottom: 0, left: 0 };
  }
  return {
    top: Math.max(viewport.offsetTop, 0),
    left: Math.max(viewport.offsetLeft, 0),
    right: Math.max(width - viewport.offsetLeft - viewport.width, 0),
    bottom: Math.max(height - viewport.offsetTop - viewport.height, 0),
  };
};

// The pointer from the card to the cursor, as the points of a polygon in the
// loupe. It starts a pixel inside the card, so that the two overlap.
const getPointer = (
  layout: LoupeLayout,
  origin: { readonly x: number; readonly y: number },
): string => {
  const { base, tip, placement } = layout;
  const half = POINTER_WIDTH / 2;
  const points =
    placement === 'above'
      ? [
          [base.x - half, base.y - 1],
          [tip.x, tip.y],
          [base.x + half, base.y - 1],
        ]
      : [
          [base.x + (placement === 'right' ? 1 : -1), base.y - half],
          [tip.x, tip.y],
          [base.x + (placement === 'right' ? 1 : -1), base.y + half],
        ];
  return points.map(([x, y]) => `${x - origin.x},${y - origin.y}`).join(' ');
};

type Props = {
  /** Where the finger is. The loupe shows while it's set. */
  readonly finger: FingerStore;
  readonly scene: Typesetter.SceneGraph.Scene;
  /** The SVG the editor draws the math in. */
  readonly svgRef: React.RefObject<SVGSVGElement | null>;
  /** The editor. The loupe goes above it. */
  readonly clipRef: React.RefObject<HTMLElement | null>;
  /** What scrolls the math sideways, which moves the math under the loupe. */
  readonly scrollerRef: React.RefObject<HTMLElement | null>;
  /** The editor's font size, which sets the loupe's zoom. */
  readonly fontSize: number;
  /** How the editor draws its empty rows. */
  readonly placeholders?: Exclude<EmptyRowPlaceholders, 'none'>;
  /**
   * The card's color. Left out, it's white behind dark math, and dark grey
   * behind light math.
   */
  readonly color?: string;
};

/**
 * Shows the math around the cursor, or the selection's moving end,
 * magnified on a card above the editor while the finger is set, as
 * `@math-blocks/react-native`'s loupe does. It draws the editor's scene a
 * second time, in a portal to the page's body, and is hidden from screen
 * readers.
 */
export const Loupe = (props: Props): React.ReactElement | null => {
  const { finger, scene, svgRef, clipRef, scrollerRef } = props;
  const fingerX = React.useSyncExternalStore(
    finger.subscribe,
    finger.get,
    () => null,
  );
  const shown = fingerX !== null;

  // The math scrolling under the loupe, or the page zooming or the keyboard
  // coming up, moves what it shows.
  const [, refresh] = React.useReducer((n: number) => n + 1, 0);
  React.useEffect(() => {
    if (!shown) {
      return;
    }
    const scroller = scrollerRef.current;
    const viewport = window.visualViewport;
    scroller?.addEventListener('scroll', refresh);
    viewport?.addEventListener('resize', refresh);
    viewport?.addEventListener('scroll', refresh);
    return () => {
      scroller?.removeEventListener('scroll', refresh);
      viewport?.removeEventListener('resize', refresh);
      viewport?.removeEventListener('scroll', refresh);
    };
  }, [shown, scrollerRef]);

  // The colors are read once a drag, when the loupe shows.
  const colors = React.useRef<Colors | null>(null);
  // Which side of the finger the card is on, when it's beside it, kept for
  // the whole drag. It's stored after each committed render, so that a
  // render React throws away or repeats doesn't change it.
  const side = React.useRef<LoupeSide | null>(null);

  const svg = svgRef.current;
  const clip = clipRef.current;
  const caret = scene.cursor;
  let layout: LoupeLayout | null = null;
  if (fingerX !== null && svg && clip && caret) {
    const view = svg.getBoundingClientRect();
    const clipBox = clip.getBoundingClientRect();
    const layer = {
      width: document.documentElement.clientWidth || window.innerWidth,
      height: window.innerHeight,
    };
    const offset = Typesetter.SceneGraph.getSceneOffset(scene);
    layout = layOutLoupe({
      layer,
      insets: getInsets(layer.width, layer.height),
      view: {
        x: view.left,
        y: view.top,
        width: view.width,
        height: view.height,
      },
      clip: {
        x: clipBox.left,
        y: clipBox.top,
        width: clipBox.width,
        height: clipBox.height,
      },
      drawing: Typesetter.SceneGraph.getSceneSize(scene),
      caret: {
        x: offset.x + caret.x,
        y: offset.y + caret.y,
        width: caret.width,
        height: caret.height,
      },
      firstX: offset.x,
      lastX: offset.x + scene.width,
      fingerX: fingerX - view.left,
      side: side.current,
      fontSize: props.fontSize,
    });
  }
  const nextSide = layout?.side ?? null;
  React.useLayoutEffect(() => {
    side.current = nextSide;
    if (!shown) {
      colors.current = null;
    }
  });

  if (!layout || !svg) {
    return null;
  }
  colors.current ??= readColors(svg, props.color);
  const { color, background, properties } = colors.current;
  const { bounds, card, tip, zoom } = layout;
  const cardX = card.x - bounds.x;
  const cardY = card.y - bounds.y;

  return createPortal(
    <div
      className={styles.loupe}
      aria-hidden={true}
      {...{ [LOUPE_ATTRIBUTE]: layout.placement }}
      style={{
        left: bounds.x,
        top: bounds.y,
        width: bounds.width,
        height: bounds.height,
        // It grows in from the pointer's tip.
        transformOrigin: `${tip.x - bounds.x}px ${tip.y - bounds.y}px`,
        color,
        ...properties,
      }}
    >
      <svg
        className={styles.outline}
        width={bounds.width}
        height={bounds.height}
      >
        <rect
          x={cardX}
          y={cardY}
          width={card.width}
          height={card.height}
          rx={LOUPE_RADIUS}
          fill={background}
        />
        <polygon points={getPointer(layout, bounds)} fill={background} />
      </svg>
      <div
        className={styles.card}
        style={{
          left: cardX,
          top: cardY,
          width: card.width,
          height: card.height,
          borderRadius: LOUPE_RADIUS,
        }}
      >
        {/* The math slides when it moves to another row, but follows the
            finger along a row at once. */}
        <div
          className={styles.slide}
          style={{ transform: `translateY(${layout.translateY}px)` }}
        >
          <div
            className={styles.zoom}
            style={{
              transform: `translateX(${layout.translateX}px) scale(${zoom})`,
            }}
          >
            <SceneView
              scene={scene}
              placeholders={props.placeholders}
              accessibilityHidden={true}
            />
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
};
