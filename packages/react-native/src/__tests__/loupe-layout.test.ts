import {
  layOutLoupe,
  LOUPE_MAX_HEIGHT,
  LOUPE_ROW_HEIGHT,
  LOUPE_WIDTH,
} from '../loupe-layout';
import type { LoupeInput, LoupeLayout } from '../loupe-layout';

// A phone-sized overlay with an editor halfway down it, holding math 300 wide
// and 80 tall, whose caret is 40 tall, at a font size the loupe magnifies
// the least.
const input = (changes: Partial<LoupeInput> = {}): LoupeInput => ({
  layer: { width: 390, height: 800 },
  insets: { top: 0, right: 0, bottom: 0, left: 0 },
  view: { x: 20, y: 400, width: 300, height: 80 },
  clip: { x: 10, y: 390, width: 370, height: 100 },
  drawing: { width: 302, height: 80 },
  caret: { x: 150, y: 20, width: 2, height: 40 },
  firstX: 1,
  lastX: 301,
  fingerX: 150,
  side: null,
  fontSize: 64,
  ...changes,
});

// Where a point in the drawing ends up in the overlay.
const toOverlay = (
  layout: LoupeLayout,
  x: number,
  y: number,
): { x: number; y: number } => ({
  x: layout.card.x + x * layout.zoom + layout.translateX,
  y: layout.card.y + y * layout.zoom + layout.translateY,
});

describe('layOutLoupe', () => {
  test('zooms math to 40 pt, between 1.25x and 2.5x, whatever the caret', () => {
    const zoom = (fontSize: number, height = 40): number =>
      layOutLoupe(
        input({ fontSize, caret: { x: 150, y: 20, width: 2, height } }),
      ).zoom;
    expect(zoom(20)).toBe(2);
    expect(zoom(10)).toBe(2.5);
    expect(zoom(64)).toBe(1.25);
    // A smaller caret, as in a superscript, doesn't change it.
    expect(zoom(20, 14)).toBe(2);
  });

  test('sits above the editor, centred on the finger, pointing at it', () => {
    const layout = layOutLoupe(input());
    expect(layout.placement).toBe('above');
    expect(layout.tip).toEqual({ x: 170, y: 390 - 12 });
    expect(layout.card.x + layout.card.width / 2).toBe(170);
    expect(layout.card.width).toBe(LOUPE_WIDTH);
    // The finger's column is drawn right above the pointer.
    expect(toOverlay(layout, 150, 0).x).toBe(170);
  });

  test('shows the whole math when it fits, centred', () => {
    const layout = layOutLoupe(input());
    expect(layout.zoom).toBe(1.25);
    expect(layout.card.height).toBe(80 * 1.25 + 16);
    expect(toOverlay(layout, 0, 0).y).toBe(layout.card.y + 8);
  });

  test("centres on the caret's row when the math is too tall", () => {
    const layout = layOutLoupe(
      input({
        drawing: { width: 302, height: 300 },
        caret: { x: 150, y: 200, width: 2, height: 32 },
      }),
    );
    expect(layout.card.height).toBe(LOUPE_MAX_HEIGHT);
    const middle = toOverlay(layout, 150, 216).y;
    expect(middle).toBe(layout.card.y + LOUPE_MAX_HEIGHT / 2);
  });

  test("doesn't follow the finger past the math's first and last carets", () => {
    const past = layOutLoupe(input({ fingerX: 1000 }));
    const last = layOutLoupe(input({ fingerX: 301 }));
    expect(past.card).toEqual(last.card);
    expect(past.tip).toEqual(last.tip);
  });

  test('stops inside the edges, and the pointer slides along to the finger', () => {
    const layout = layOutLoupe(input({ fingerX: 1 }));
    expect(layout.card.x).toBe(12);
    // The pointer stays off the rounded corner.
    expect(layout.tip.x).toBe(12 + 14 + 10);
    // The caret is still drawn above the pointer.
    expect(toOverlay(layout, 1, 0).x).toBe(layout.tip.x);

    const right = layOutLoupe(
      input({ fingerX: 301, view: { x: 80, y: 400, width: 300, height: 80 } }),
    );
    expect(right.card.x + right.card.width).toBe(390 - 12);
  });

  test('keeps clear of the insets', () => {
    const layout = layOutLoupe(
      input({ fingerX: 1, insets: { top: 0, right: 44, bottom: 0, left: 44 } }),
    );
    expect(layout.card.x).toBe(44 + 12);
  });

  test("shrinks to the caret's row near the top", () => {
    const layout = layOutLoupe(
      input({
        insets: { top: 50, right: 0, bottom: 0, left: 0 },
        clip: { x: 10, y: 150, width: 370, height: 100 },
        view: { x: 20, y: 160, width: 300, height: 80 },
      }),
    );
    expect(layout.placement).toBe('above');
    expect(layout.card.height).toBe(LOUPE_ROW_HEIGHT);
    expect(layout.card.y).toBeGreaterThanOrEqual(50 + 12);
    // The caret's middle is in the card's middle.
    expect(toOverlay(layout, 150, 40).y).toBe(
      layout.card.y + LOUPE_ROW_HEIGHT / 2,
    );
  });

  describe('with no room above the editor', () => {
    const atTop = (
      fingerX: number,
      side: LoupeInput['side'] = null,
    ): LoupeLayout =>
      layOutLoupe(
        input({
          fingerX,
          side,
          clip: { x: 10, y: 20, width: 370, height: 100 },
          view: { x: 20, y: 30, width: 300, height: 80 },
        }),
      );

    test('goes beside the finger, on the side with more room', () => {
      const right = atTop(50);
      expect(right.placement).toBe('right');
      expect(right.tip.x).toBeGreaterThan(70);
      expect(right.card.x).toBeGreaterThan(right.tip.x);
      const left = atTop(280);
      expect(left.placement).toBe('left');
      expect(left.tip.x).toBeLessThan(300);
      expect(left.card.x + left.card.width).toBeLessThan(left.tip.x);
      // It's level with the caret, never below the finger.
      expect(left.tip.y).toBe(30 + 20 + 20);
    });

    test("flips once it runs off the screen, and doesn't flicker back", () => {
      let layout = atTop(50);
      expect(layout.placement).toBe('right');
      // Moving right, it starts to run off the right edge, but it would
      // run off the left more.
      layout = atTop(150, layout.side);
      expect(layout.placement).toBe('right');
      expect(layout.card.x + layout.card.width).toBe(390 - 12);
      layout = atTop(200, layout.side);
      expect(layout.placement).toBe('left');
      // Moving back a little doesn't flip it back...
      layout = atTop(180, layout.side);
      expect(layout.placement).toBe('left');
      // ...until it's well past the point where it flipped.
      layout = atTop(140, layout.side);
      expect(layout.placement).toBe('right');
    });
  });
});
