// Where a loupe goes, and how it magnifies the math, while a finger moves the
// cursor or a selection's end: plain geometry that MathEditor in
// @math-blocks/react and in @math-blocks/react-native share. Sizes are in
// CSS pixels on the web and points in React Native.

/** A box: its top-left corner and its size. */
export type LayoutRectangle = {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
};

/** The size of what the loupe is drawn over: the screen, or an overlay. */
export type LayerSize = { readonly width: number; readonly height: number };

/**
 * Space at each edge of the layer that the loupe keeps clear of, such as a
 * phone's safe area insets, or the part of a web page that the keyboard or
 * zooming hides.
 */
export type Insets = {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
};

// The card's size and corners, in points. It's a little bigger than a
// phone's loupe for text, and tall enough for a fraction or two at the
// loupe's zoom.
export const LOUPE_WIDTH = 240;
export const LOUPE_MAX_HEIGHT = 130;
export const LOUPE_RADIUS = 14;
// Space above and below the math inside the card.
const PADDING = 8;
// The pointer from the card to the cursor: how far it sticks out, and how
// wide it is where it meets the card.
export const POINTER_LENGTH = 10;
export const POINTER_WIDTH = 20;
// How far the card's bottom is above the editor.
const GAP_ABOVE_EDITOR = 12;
// How far the card stays inside the insets at each edge of the overlay.
const EDGE_MARGIN = 12;
// How far, beside the finger, the card is when there's no room above.
const SIDE_GAP = 28;
// How much less a card beside the finger has to run off the screen on the
// other side before it flips there, once it runs off on its own side, so
// that it doesn't flicker between them.
const FLIP_ROOM = 40;
// The font size the loupe shows the math at, which sets the zoom, and the
// zoom's limits. Math at MathEditor's default font size is already bigger,
// so it gets the least zoom.
const LOUPE_FONT_SIZE = 40;
const MIN_ZOOM = 1.25;
const MAX_ZOOM = 2.5;
// The least the card above the editor zooms out to, to fit the math in the
// room there, before it goes beside the finger instead. It doesn't go below
// the editor, where the finger would hide it.
const MIN_FIT_ZOOM = 1;
// Room left around the card and pointer in the loupe's canvas for the shadow.
export const SHADOW_MARGIN = 16;

const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), Math.max(min, max));

/** Which side of the finger the card is on when it doesn't fit above it. */
export type LoupeSide = 'left' | 'right';

export type LoupeInput = {
  readonly layer: LayerSize;
  readonly insets: Insets;
  /** The view the math is drawn in, in the overlay. */
  readonly view: LayoutRectangle;
  /** The editor, in the overlay. The card goes above it. */
  readonly clip: LayoutRectangle;
  /** The size of the drawing of the math. */
  readonly drawing: { readonly width: number; readonly height: number };
  /** The caret the loupe follows, in the drawing. */
  readonly caret: LayoutRectangle;
  /**
   * Where the math's first and last carets are, in the drawing. The loupe
   * doesn't follow the finger past them.
   */
  readonly firstX: number;
  readonly lastX: number;
  /** Where the finger is, in the drawing. */
  readonly fingerX: number;
  /**
   * The side the card was on in the last layout of this drag, if it was
   * beside the finger.
   */
  readonly side: LoupeSide | null;
  /** The editor's font size, which sets the zoom. */
  readonly fontSize: number;
};

/**
 * How much the loupe magnifies the math of an editor whose font size is
 * `fontSize`: enough to show it at LOUPE_FONT_SIZE, within the limits. It
 * stays the same for the whole editor, rather than changing with the size
 * of the caret, which jumps between a superscript and the row around it.
 *
 * @param fontSize The editor's font size.
 * @returns The zoom, as a scale factor.
 */
export const getLoupeZoom = (fontSize: number): number =>
  clamp(LOUPE_FONT_SIZE / fontSize, MIN_ZOOM, MAX_ZOOM);

export type LoupeLayout = {
  /**
   * Above the editor, or beside the finger when the math doesn't fit above
   * it, even zoomed out.
   */
  readonly placement: 'above' | LoupeSide;
  /** The card, in the overlay. */
  readonly card: LayoutRectangle;
  /** The tip of the pointer, in the overlay. */
  readonly tip: { readonly x: number; readonly y: number };
  /**
   * Where the pointer meets the card: its middle, along the card's bottom
   * when it's above the editor, or along the side facing the finger.
   */
  readonly base: { readonly x: number; readonly y: number };
  /**
   * How much the math is magnified: getLoupeZoom's zoom, or less when the
   * card above the editor zooms out to fit the room there.
   */
  readonly zoom: number;
  /**
   * Moves the drawing into the card, after scaling it by `zoom`: a point at
   * (x, y) in the drawing is at (x * zoom + translateX, y * zoom +
   * translateY) from the card's top-left corner.
   */
  readonly translateX: number;
  readonly translateY: number;
  /** What the canvas that draws the card and its shadow covers. */
  readonly bounds: LayoutRectangle;
  /** The side to pass in with the next layout of this drag. */
  readonly side: LoupeSide | null;
};

// Where the drawing goes, vertically, in a card `height` tall: the whole
// math, centred, when it fits, or else the caret's row, centred, without
// leaving a gap above or below the math.
const getTranslateY = (
  height: number,
  zoom: number,
  input: LoupeInput,
): number => {
  const mathHeight = input.drawing.height * zoom;
  if (mathHeight + 2 * PADDING <= height) {
    return (height - mathHeight) / 2;
  }
  const caretMiddle = (input.caret.y + input.caret.height / 2) * zoom;
  return clamp(
    height / 2 - caretMiddle,
    height - PADDING - mathHeight,
    PADDING,
  );
};

/**
 * Where the loupe goes, and how it draws the math, while a finger at
 * `fingerX` moves the cursor or drags a selection.
 */
export const layOutLoupe = (input: LoupeInput): LoupeLayout => {
  const { layer, insets, view, clip, caret } = input;
  const fullZoom = getLoupeZoom(input.fontSize);
  const fingerX = clamp(input.fingerX, input.firstX, input.lastX);
  // The finger and the caret in the overlay.
  const x = view.x + fingerX;
  const caretY = view.y + caret.y + caret.height / 2;

  const minLeft = insets.left + EDGE_MARGIN;
  const maxRight = layer.width - insets.right - EDGE_MARGIN;
  const minTop = insets.top + EDGE_MARGIN;
  // How tall the card is at a zoom: the whole math, or as much as fits.
  const heightAt = (zoom: number): number =>
    Math.min(input.drawing.height * zoom + 2 * PADDING, LOUPE_MAX_HEIGHT);
  const bottom = clip.y - GAP_ABOVE_EDITOR - POINTER_LENGTH;

  const finish = (
    placement: LoupeLayout['placement'],
    zoom: number,
    card: LayoutRectangle,
    base: { x: number; y: number },
  ): LoupeLayout => {
    const tip =
      placement === 'above'
        ? { x: base.x, y: base.y + POINTER_LENGTH }
        : placement === 'right'
          ? { x: base.x - POINTER_LENGTH, y: base.y }
          : { x: base.x + POINTER_LENGTH, y: base.y };
    const left = Math.min(card.x, tip.x) - SHADOW_MARGIN;
    const top = Math.min(card.y, tip.y) - SHADOW_MARGIN;
    const right = Math.max(card.x + card.width, tip.x) + SHADOW_MARGIN;
    const lower = Math.max(card.y + card.height, tip.y) + SHADOW_MARGIN;
    const translateY = getTranslateY(card.height, zoom, input);
    // The caret's column is drawn over the pointer when the card is above,
    // and in the card's middle when it's beside the finger.
    const column = placement === 'above' ? base.x - card.x : card.width / 2;
    return {
      placement,
      card,
      tip,
      base,
      zoom,
      translateX: column - fingerX * zoom,
      translateY,
      bounds: { x: left, y: top, width: right - left, height: lower - top },
      side: placement === 'above' ? input.side : placement,
    };
  };

  // Above the editor, at the full zoom if the card fits there, or else
  // zoomed out, down to MIN_FIT_ZOOM, until it does. Showing just the
  // caret's row in a shorter card would cut off a fraction, say, at the
  // top and bottom.
  const room = bottom - minTop;
  const fitZoom = Math.min(
    fullZoom,
    (room - 2 * PADDING) / input.drawing.height,
  );
  const zoom = heightAt(fullZoom) <= room ? fullZoom : fitZoom;
  if (zoom >= MIN_FIT_ZOOM) {
    const height = heightAt(zoom);
    const left = clamp(x - LOUPE_WIDTH / 2, minLeft, maxRight - LOUPE_WIDTH);
    const card = { x: left, y: bottom - height, width: LOUPE_WIDTH, height };
    const inset = LOUPE_RADIUS + POINTER_WIDTH / 2;
    const base = {
      x: clamp(x, left + inset, left + LOUPE_WIDTH - inset),
      y: bottom,
    };
    return finish('above', zoom, card, base);
  }

  // Beside the finger: on the side it was on, if any, or else the side with
  // more room. It flips once it runs off the screen there, if it runs off
  // less on the other side.
  const overflow = (side: LoupeSide): number =>
    side === 'right'
      ? x + SIDE_GAP + LOUPE_WIDTH - maxRight
      : minLeft - (x - SIDE_GAP - LOUPE_WIDTH);
  const other = (side: LoupeSide): LoupeSide =>
    side === 'right' ? 'left' : 'right';
  let side: LoupeSide =
    input.side ?? (overflow('right') <= overflow('left') ? 'right' : 'left');
  if (
    overflow(side) > 0 &&
    (overflow(other(side)) <= 0 ||
      overflow(other(side)) < overflow(side) - FLIP_ROOM)
  ) {
    side = other(side);
  }
  const height = heightAt(fullZoom);
  const top = clamp(
    caretY - height / 2,
    minTop,
    layer.height - EDGE_MARGIN - height,
  );
  // On a narrow screen it may not fit on either side; it then stays on the
  // screen, over the finger's side.
  const left = clamp(
    side === 'right'
      ? x + SIDE_GAP - POINTER_LENGTH
      : x - SIDE_GAP + POINTER_LENGTH - LOUPE_WIDTH,
    minLeft,
    maxRight - LOUPE_WIDTH,
  );
  const card = { x: left, y: top, width: LOUPE_WIDTH, height };
  const inset = LOUPE_RADIUS + POINTER_WIDTH / 2;
  const base = {
    x: side === 'right' ? left : left + LOUPE_WIDTH,
    y: clamp(caretY, top + inset, top + height - inset),
  };
  return finish(side, fullZoom, card, base);
};
