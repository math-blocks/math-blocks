/**
 * @vitest-environment jsdom
 */
// The placeholders drawn in empty rows, such as an empty numerator, and the
// emptyRowPlaceholders prop that picks how they look.
import fs from 'fs';
import path from 'path';
import React from 'react';
import { act, render } from '@testing-library/react';
// In the jsdom environment, Vitest resolves 'buffer' to the npm polyfill, which
// has no Blob, so ask for Node's module.
import { Blob } from 'node:buffer';

import * as Editor from '@math-blocks/editor';
import { getFontData, parse } from '@math-blocks/opentype';
import { SceneGraph } from '@math-blocks/typesetter';
import type { FontData } from '@math-blocks/opentype';
import { FontDataContext } from '@math-blocks/react-common';

import MathEditor from '../math-editor';
import MathInput from '../math-input';
import MathRenderer from '../math-renderer';
import type { EmptyRowPlaceholders } from '../scene-renderer';

const { row, char, frac } = Editor.builders;

let fontData: FontData;

beforeAll(async () => {
  const font = await parse(
    new Blob([
      fs.readFileSync(path.join(__dirname, '../../../../assets/STIX2Math.otf')),
    ]),
  );
  fontData = getFontData(font, 'STIX2');
});

// 1 + an empty fraction
const math = (): Editor.types.CharRow =>
  row([char('1'), char('+'), frac([], [])]);

const withFont = (element: React.ReactElement): React.ReactElement => (
  <FontDataContext.Provider value={fontData}>
    {element}
  </FontDataContext.Provider>
);

const placeholdersIn = (container: HTMLElement): SVGRectElement[] => [
  ...container.querySelectorAll<SVGRectElement>('rect[data-placeholder]'),
];

const statesIn = (container: HTMLElement): (string | null)[] =>
  placeholdersIn(container).map((rect) =>
    rect.getAttribute('data-placeholder'),
  );

type EditorProps = {
  readonly emptyRowPlaceholders?: EmptyRowPlaceholders;
  readonly readonly?: boolean;
  readonly row?: Editor.types.CharRow;
};

// Renders an editor, without focus, with the cursor at the start of its row.
const setupEditor = (
  props: EditorProps = {},
): { container: HTMLElement; input: HTMLInputElement } => {
  const { container } = render(
    withFont(
      <MathEditor
        row={props.row ?? math()}
        readonly={props.readonly ?? false}
        emptyRowPlaceholders={props.emptyRowPlaceholders}
      />,
    ),
  );
  const input = container.querySelector('input');
  if (!input) {
    throw new Error('No <input>');
  }
  return { container, input };
};

const focus = (input: HTMLInputElement): void => {
  act(() => input.focus());
};

describe('MathEditor', () => {
  test('draws solid placeholders by default, in each empty row', () => {
    const { container } = setupEditor();
    const placeholders = placeholdersIn(container);
    expect(placeholders).toHaveLength(2);
    // A filled box with no outline.
    expect(placeholders[0].style.fill).toContain(
      '--math-placeholder-solid-background',
    );
    expect(placeholders[0].style.stroke).toBe('none');
    // They're not part of the math.
    expect(placeholders[0].getAttribute('aria-hidden')).toBe('true');
  });

  test('draws outlined boxes with "dashed"', () => {
    const { container } = setupEditor({ emptyRowPlaceholders: 'dashed' });
    const [placeholder] = placeholdersIn(container);
    // A dashed outline with no fill.
    expect(placeholder.style.strokeDasharray).not.toBe('');
    expect(placeholder.style.fill).toContain('--math-placeholder-background');
    expect(placeholder.style.stroke).toContain(
      '--math-placeholder-border-color',
    );
  });

  test('draws none with "none", laying out empty rows as before', () => {
    const { container } = setupEditor({ emptyRowPlaceholders: 'none' });
    expect(placeholdersIn(container)).toEqual([]);
    expect(container.querySelector('svg')?.getAttribute('class')).toBeNull();
  });

  test("the placeholder in the cursor's row is active only while focused", () => {
    // The cursor starts at the start of the row, so put it in the numerator
    // with a row whose only node is the fraction.
    const { container, input } = setupEditor({ row: row([frac([], [])]) });
    expect(statesIn(container)).toEqual(['idle', 'idle']);

    focus(input);
    act(() => {
      input.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }),
      );
    });
    expect(statesIn(container)).toEqual(['active', 'idle']);
    // The cursor is drawn after the placeholder, in front of its fill.
    const active = placeholdersIn(container)[0];
    expect(active.nextElementSibling?.getAttribute('class')).toBe('blink');

    act(() => input.blur());
    expect(statesIn(container)).toEqual(['idle', 'idle']);
  });

  test('a read-only editor never shows a placeholder as active', () => {
    const { container, input } = setupEditor({
      row: row([frac([], [])]),
      readonly: true,
    });
    focus(input);
    act(() => {
      input.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }),
      );
    });
    expect(statesIn(container)).toEqual(['idle', 'idle']);
  });

  test("the editor's top-level row doesn't get one", () => {
    const { container } = setupEditor({ row: row([]) });
    expect(placeholdersIn(container)).toEqual([]);
  });
});

describe('MathInput', () => {
  test('passes emptyRowPlaceholders through to the editor', () => {
    const { container, rerender } = render(
      withFont(<MathInput row={math()} />),
    );
    expect(placeholdersIn(container)).toHaveLength(2);
    rerender(withFont(<MathInput row={math()} emptyRowPlaceholders="none" />));
    expect(placeholdersIn(container)).toEqual([]);
  });
});

describe('MathRenderer', () => {
  test("doesn't draw placeholders by default", () => {
    const { container } = render(withFont(<MathRenderer row={math()} />));
    expect(placeholdersIn(container)).toEqual([]);
  });

  test('draws idle placeholders when asked to', () => {
    const { container } = render(
      withFont(
        <MathRenderer
          row={math()}
          emptyRowPlaceholders="dashed"
          showCursor={true}
          selection={Editor.SelectionUtils.makeSelection([2, 0], 0)}
        />,
      ),
    );
    expect(statesIn(container)).toEqual(['idle', 'idle']);
  });

  test("placeholders add nothing to the hidden MathML that's read aloud", () => {
    const mathml = (placeholders: EmptyRowPlaceholders): string => {
      const { container, unmount } = render(
        withFont(
          <MathRenderer row={math()} emptyRowPlaceholders={placeholders} />,
        ),
      );
      const html = container.querySelector('math')?.outerHTML ?? '';
      unmount();
      return html;
    };
    expect(mathml('dashed')).not.toBe('');
    expect(mathml('dashed')).toBe(mathml('none'));
  });
});

describe('default placeholder colors', () => {
  // The custom properties that hold each color in scene-renderer.module.css.
  const PROPERTIES: Record<keyof SceneGraph.PlaceholderColors, string> = {
    borderColor: '--_math-placeholder-border-color',
    activeBorderColor: '--_math-placeholder-active-border-color',
    activeBackground: '--_math-placeholder-active-background',
    solidBackground: '--_math-placeholder-solid-background',
  };

  // The values each rule in the stylesheet gives the custom properties, in
  // the order the rules are written.
  const rules = (): Record<string, string>[] => {
    const css = fs.readFileSync(
      path.join(__dirname, '../scene-renderer.module.css'),
      'utf8',
    );
    return [...css.matchAll(/\{([^{}]*)\}/g)].map(([, body]) =>
      Object.fromEntries(
        [...body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(
          ([, name, value]) => [name, value.trim()],
        ),
      ),
    );
  };

  const colorsIn = (rule: Record<string, string>): Record<string, string> =>
    Object.fromEntries(
      Object.entries(PROPERTIES).map(([key, name]) => [key, rule[name]]),
    );

  test("the stylesheet's colors are the typesetter's PLACEHOLDER_COLORS", () => {
    // The light rule, then the dark color scheme's rule, then the dark theme's.
    const [light, darkScheme, darkTheme] = rules();
    expect(colorsIn(light)).toEqual(SceneGraph.PLACEHOLDER_COLORS.light);
    expect(colorsIn(darkScheme)).toEqual(SceneGraph.PLACEHOLDER_COLORS.dark);
    expect(colorsIn(darkTheme)).toEqual(SceneGraph.PLACEHOLDER_COLORS.dark);
  });
});
