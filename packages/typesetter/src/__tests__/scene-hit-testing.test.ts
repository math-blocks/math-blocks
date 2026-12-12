// Hit-testing a drawn scene, without a DOM.
import fs from 'fs';
import path from 'path';
import { Blob } from 'buffer';

import * as Editor from '@math-blocks/editor';
import { getFontData, parse } from '@math-blocks/opentype';

import { typeset } from '../typeset';
import { findIntersections } from '../scene-graph';
import { hitTestScene, clampToScene } from '../scene-hit-testing';
import { MathStyle, RenderMode } from '../enums';

import type { FontData } from '@math-blocks/opentype';
import type { Context } from '../types';
import type { Scene } from '../scene-graph';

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
