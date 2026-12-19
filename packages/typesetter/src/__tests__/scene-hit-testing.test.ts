// Hit-testing a drawn scene, without a DOM.
import fs from 'fs';
import path from 'path';
import { Blob } from 'buffer';

import * as Editor from '@math-blocks/editor';
import { getFontData, parse } from '@math-blocks/opentype';

import { typeset } from '../typeset';
import { findIntersections } from '../scene-graph';
import {
  hitTestScene,
  hitTestSceneForTouch,
  clampToScene,
} from '../scene-hit-testing';
import { MathStyle, RenderMode } from '../enums';

import type { FontData } from '@math-blocks/opentype';
import type { Context } from '../types';
import type { Group, Node, Scene } from '../scene-graph';

const b = Editor.builders;

let fontData: FontData;

beforeAll(async () => {
  const fontPath = path.join(__dirname, '../../../../assets/STIX2Math.otf');
  const font = await parse(new Blob([fs.readFileSync(fontPath)]));
  fontData = getFontData(font, 'STIX2');
});

const makeContext = (): Context => ({
  fontData,
  baseFontSize: 64,
  mathStyle: MathStyle.Display,
  cramped: false,
  renderMode: RenderMode.Dynamic,
  operators: [],
});

// "1+2"
const typesetRow = (): { row: Editor.types.CharRow; scene: Scene } => {
  const row = b.row([b.char('1'), b.char('+'), b.char('2')]);
  return { row, scene: typeset(row, makeContext()) };
};

// Moves the cursor to what's under `point`, as an editor does on a click.
const cursorAt = (
  row: Editor.types.CharRow,
  scene: Scene,
  point: { readonly x: number; readonly y: number },
): Editor.Selection => {
  const state: Editor.State = {
    row,
    selection: Editor.SelectionUtils.makeSelection([], 0),
    selecting: false,
  };
  return Editor.getReducer({})(state, {
    type: 'UpdateSelection',
    intersections: hitTestScene(scene, point),
    selecting: false,
  }).selection;
};

describe('hitTestScene', () => {
  test("finds the scene's hitboxes under the point", () => {
    const { scene } = typesetRow();
    const point = { x: scene.width / 2, y: scene.height / 2 };
    const intersections = hitTestScene(scene, point);
    expect(intersections.length).toBeGreaterThan(0);
    expect(intersections).toEqual(findIntersections(point, scene.hitboxes));
  });

  test('a point at the start or end puts the cursor there', () => {
    const { row, scene } = typesetRow();
    const middle = scene.height / 2;
    expect(cursorAt(row, scene, { x: 1, y: middle }).focus.offset).toBe(0);
    expect(
      cursorAt(row, scene, { x: scene.width - 1, y: middle }).focus.offset,
    ).toBe(3);
  });

  test("reaches an integral's limits, including the lower one tucked under it", () => {
    // The lower limit sits left of the box the limits are laid out in, under
    // the sign, so the box alone would never let a point reach it.
    const row = b.row([
      b.limits(b.char('\u222B'), [b.char('0')], [b.char('1')]),
      b.char('x'),
    ]);
    const scene = typeset(row, makeContext());
    const reached = new Set<string>();
    for (let x = 1; x < scene.width; x += 2) {
      for (let y = 1; y < scene.height; y += 2) {
        reached.add(cursorAt(row, scene, { x, y }).focus.path.join('.'));
      }
    }
    // [0, 0] is the lower limit's row, and [0, 1] the upper one's.
    expect(reached).toContain('0.0');
    expect(reached).toContain('0.1');
  });

  test('finds nothing outside the scene', () => {
    const { scene } = typesetRow();
    expect(hitTestScene(scene, { x: -10, y: -10 })).toEqual([]);
    expect(
      hitTestScene(scene, { x: scene.width + 10, y: scene.height + 10 }),
    ).toEqual([]);
  });
});

describe('clampToScene', () => {
  test('leaves a point inside the scene where it is', () => {
    const { scene } = typesetRow();
    const point = { x: scene.width / 2, y: scene.height / 2 };
    expect(clampToScene(scene, point)).toEqual(point);
  });

  test('moves a point outside the scene onto its nearest edge, just inside it', () => {
    const { scene } = typesetRow();
    expect(clampToScene(scene, { x: -50, y: -50 })).toEqual({ x: 1, y: 1 });
    expect(
      clampToScene(scene, { x: scene.width + 50, y: scene.height + 50 }),
    ).toEqual({ x: scene.width - 1, y: scene.height - 1 });
    expect(clampToScene(scene, { x: 10, y: scene.height + 50 })).toEqual({
      x: 10,
      y: scene.height - 1,
    });
  });

  test('a point clamped from past the end hits the end of the math', () => {
    const { row, scene } = typesetRow();
    const point = clampToScene(scene, { x: scene.width + 100, y: -100 });
    expect(hitTestScene(scene, point).length).toBeGreaterThan(0);
    expect(cursorAt(row, scene, point).focus.offset).toBe(3);
  });
});

describe('hitTestSceneForTouch', () => {
  // The demo's editors use 48px.
  const touchContext = (): Context => ({ ...makeContext(), baseFontSize: 48 });

  const tapAt = (
    row: Editor.types.CharRow,
    scene: Scene,
    point: { readonly x: number; readonly y: number },
  ): Editor.Selection => {
    const state: Editor.State = {
      row,
      selection: Editor.SelectionUtils.makeSelection([], 0),
      selecting: false,
    };
    return Editor.getReducer({})(state, {
      type: 'UpdateSelection',
      intersections: hitTestSceneForTouch(scene, point),
      selecting: false,
    }).selection;
  };

  type Box = {
    readonly left: number;
    readonly top: number;
    readonly right: number;
    readonly bottom: number;
  };

  // The hitbox of the node with `id`, in the drawing's coordinates.
  const boxOf = (scene: Scene, id: number): Box => {
    const visit = (
      group: Group,
      origin: { x: number; y: number },
    ): Box | undefined => {
      for (const child of group.children) {
        if (child.type !== 'group' && child.type !== 'rect') {
          continue;
        }
        const box: Box =
          child.type === 'group'
            ? {
                left: origin.x + child.x,
                top: origin.y + child.y - child.bounds.height,
                right: origin.x + child.x + child.bounds.width,
                bottom: origin.y + child.y + child.bounds.depth,
              }
            : {
                left: origin.x + child.x,
                top: origin.y + child.y,
                right: origin.x + child.x + child.width,
                bottom: origin.y + child.y + child.height,
              };
        if (child.id === id) {
          return box;
        }
        if (child.type === 'group') {
          const found = visit(child, {
            x: origin.x + child.x,
            y: origin.y + child.y,
          });
          if (found) {
            return found;
          }
        }
      }
      return undefined;
    };
    const { hitboxes } = scene;
    const box = visit(hitboxes, { x: hitboxes.x, y: hitboxes.y });
    if (!box) {
      throw new Error(`No hitbox for ${id}`);
    }
    return box;
  };

  const middle = (box: Box): number => (box.top + box.bottom) / 2;

  describe('x^2+1', () => {
    const two = b.char('2');
    const x = b.char('x');
    const row = b.row([
      x,
      b.subsup(undefined, [two]),
      b.char('+'),
      b.char('1'),
    ]);
    let scene: Scene;
    beforeAll(() => {
      scene = typeset(row, touchContext());
    });
    // The exponent's row is the second child of the subsup, at index 1.
    const EXPONENT = [1, 1];

    test('a tap a few pixels above the exponent goes into it', () => {
      const box = boxOf(scene, two.id);
      const point = { x: box.left + 2, y: box.top - 6 };
      expect(tapAt(row, scene, point).focus).toEqual({
        path: EXPONENT,
        offset: 0,
      });
      expect(
        tapAt(row, scene, { x: box.right - 2, y: box.top - 6 }).focus,
      ).toEqual({ path: EXPONENT, offset: 1 });
    });

    test('a tap level with the exponent, a little left of it, goes into it', () => {
      const box = boxOf(scene, two.id);
      const point = { x: box.left - 3, y: middle(box) };
      expect(tapAt(row, scene, point).focus).toEqual({
        path: EXPONENT,
        offset: 0,
      });
    });

    test('a tap on the baseline just after the base goes after the base', () => {
      const base = boxOf(scene, x.id);
      const point = { x: base.right + 1, y: base.bottom - 4 };
      expect(tapAt(row, scene, point).focus).toEqual({ path: [], offset: 1 });
    });

    test('a tap on the baseline just after the exponent goes after it', () => {
      const box = boxOf(scene, two.id);
      const base = boxOf(scene, x.id);
      const point = { x: box.right + 2, y: base.bottom - 4 };
      expect(tapAt(row, scene, point).focus).toEqual({ path: [], offset: 2 });
    });
  });

  describe('a fraction', () => {
    const one = b.char('1');
    const three = b.char('3');
    const row = b.row([
      b.char('y'),
      b.char('='),
      b.frac([one, b.char('2')], [three, b.char('4')]),
    ]);
    let scene: Scene;
    beforeAll(() => {
      scene = typeset(row, touchContext());
    });

    test('a tap just above the bar goes to the numerator', () => {
      const numerator = boxOf(scene, one.id);
      const denominator = boxOf(scene, three.id);
      const bar = (numerator.bottom + denominator.top) / 2;
      // Over the middle of the numerator's first character.
      const x = (numerator.left + numerator.right) / 2;
      expect(tapAt(row, scene, { x, y: bar - 3 }).focus.path).toEqual([2, 0]);
      expect(tapAt(row, scene, { x, y: bar + 3 }).focus.path).toEqual([2, 1]);
    });

    test('a tap a few pixels above the numerator goes into it', () => {
      const numerator = boxOf(scene, one.id);
      expect(
        tapAt(row, scene, { x: numerator.right - 2, y: numerator.top - 8 })
          .focus,
      ).toEqual({ path: [2, 0], offset: 1 });
    });
  });

  test('on a plain row, a tap goes where a click does', () => {
    const { row, scene } = typesetRow();
    const y = scene.height / 2;
    for (let x = 2; x < scene.width - 2; x += 3) {
      expect({ x, ...tapAt(row, scene, { x, y }) }).toEqual({
        x,
        ...cursorAt(row, scene, { x, y }),
      });
    }
  });

  test('a tap past the end of the math goes to its end', () => {
    const { row, scene } = typesetRow();
    const point = clampToScene(scene, { x: scene.width + 50, y: -50 });
    expect(tapAt(row, scene, point).focus).toEqual({ path: [], offset: 3 });
  });

  test('ignores lines and glyphs among the hitboxes', () => {
    const { row, scene } = typesetRow();
    // A line across the whole drawing, as a fraction bar is drawn.
    const line: Node = {
      type: 'line',
      x1: 0,
      y1: scene.height / 2,
      x2: scene.width,
      y2: scene.height / 2,
      thickness: 1,
      style: {},
    };
    const withGlyph: Scene = {
      ...scene,
      hitboxes: {
        ...scene.hitboxes,
        children: [...scene.hitboxes.children, line],
      },
    };
    const point = { x: scene.width / 2, y: scene.height / 2 };
    expect(tapAt(row, withGlyph, point)).toEqual(tapAt(row, scene, point));
  });

  test('without hitboxes, a tap goes where a click does', () => {
    const { scene } = typesetRow();
    const bare: Scene = {
      ...scene,
      hitboxes: { ...scene.hitboxes, children: [] },
    };
    const point = { x: scene.width / 2, y: scene.height / 2 };
    expect(hitTestSceneForTouch(bare, point)).toEqual(
      hitTestScene(bare, point),
    );
  });

  test('an empty numerator is easy to tap into', () => {
    const row = b.row([b.frac([], [b.char('2')])]);
    const scene = typeset(row, touchContext());
    // Above the top of the math, over the numerator.
    expect(tapAt(row, scene, { x: scene.width / 2, y: 1 }).focus).toEqual({
      path: [0, 0],
      offset: 0,
    });
  });
});
