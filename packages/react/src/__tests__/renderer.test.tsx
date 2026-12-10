import fs from 'fs';
import path from 'path';
import React from 'react';
import ReactDOMServer from 'react-dom/server';
import format from 'xml-formatter';
import { diffChars } from 'diff';

import * as Core from '@math-blocks/core';
import * as Typesetter from '@math-blocks/typesetter';
import * as Editor from '@math-blocks/editor';
import { fonts } from '@math-blocks/fonts';
import {
  getFontData,
  glyphGroups,
  loadFontSubsets,
} from '@math-blocks/opentype';
import type { FontData } from '@math-blocks/opentype';
import * as Tex from '@math-blocks/tex';
import { macros } from '@math-blocks/tex';

import MathRenderer from '../math-renderer';
import * as fixtures from './renderer-fixtures';
import { FontDataContext } from '@math-blocks/react-common';
import * as TestUtil from '../test-util';

const { char: glyph, row, subsup } = Editor.builders;

const reducer = Editor.getReducer(macros);
const operators = Object.keys(macros).filter((key) => key === macros[key]);

// The tests render with the font subsets in @math-blocks/fonts, all groups
// combined, which must render exactly like the original fonts. They're read
// from disk since there's no bundler to load them as URLs here.
const readSubset =
  (subset: string) =>
  async (group: string): Promise<ArrayBuffer> => {
    const file = fs.readFileSync(
      path.join(__dirname, '../../../fonts/subsets', subset, `${group}.woff`),
    );
    const buffer = new ArrayBuffer(file.byteLength);
    new Uint8Array(buffer).set(file);
    return buffer;
  };

const allGroups = glyphGroups.map((group) => group.name);

let stixFontData: FontData | null = null;
let lmFontData: FontData | null = null;

const stixFontLoader = async (): Promise<FontData> => {
  if (!stixFontData) {
    const font = await loadFontSubsets(allGroups, readSubset('stix-two-math'));
    stixFontData = getFontData(font, 'STIX2');
  }
  return stixFontData;
};

const lmFontLoader = async (): Promise<FontData> => {
  if (!lmFontData) {
    const font = await loadFontSubsets(
      allGroups,
      readSubset('latin-modern-math'),
    );
    lmFontData = getFontData(font, 'LM-Math');
  }
  return lmFontData;
};

const fixtureToComponent = async (
  Fixture: (props: { readonly fontData: FontData }) => React.ReactElement,
  loader = stixFontLoader,
): Promise<() => React.ReactElement> => {
  const fontData = await loader();

  const WithFontData = (): React.ReactElement => (
    <Fixture fontData={fontData} />
  );
  return WithFontData;
};

declare module 'vitest' {
  /* oxlint-disable */
  interface Matchers<T = any> {
    toMatchSVGSnapshot(): void;
  }
}

// The render modes that Typesetter.typeset has been called with since the last
// snapshot, so that each snapshot can be filed under the mode it shows.
const renderModesSinceLastSnapshot = new Set<Typesetter.RenderMode>();
const typeset = Typesetter.typeset;
vi.spyOn(Typesetter, 'typeset').mockImplementation((...args) => {
  renderModesSinceLastSnapshot.add(args[1].renderMode);
  return typeset(...args);
});
beforeEach(() => {
  renderModesSinceLastSnapshot.clear();
});

// The folder under __snapshots__ for a snapshot rendered with `modes`, so the
// path says whether it shows static mode, dynamic mode or both.
const snapshotFolder = (modes: ReadonlySet<Typesetter.RenderMode>): string => {
  const isStatic = modes.has(Typesetter.RenderMode.Static);
  const isDynamic = modes.has(Typesetter.RenderMode.Dynamic);
  if (isStatic && isDynamic) {
    return 'static-and-dynamic';
  }
  if (isStatic) {
    return 'static';
  }
  if (isDynamic) {
    return 'dynamic';
  }
  throw new Error('Nothing was typeset for this snapshot');
};

// The snapshot's file name, from the names of the test and the describe blocks
// around it. The folder already says which render mode it shows, so a mode in
// a name, as in "with degree (dynamic)" or a describe block named "dynamic",
// is left out. A name that gives a different mode from the one the snapshot
// was typeset in is a mistake, so it throws. So does a name that gives no mode,
// so that every snapshot test says which mode it renders in.
const snapshotName = (testName: string, folder: string): string => {
  let hasMode = false;
  const check = (mode: string): void => {
    hasMode = true;
    if (mode.replace(/ /g, '-') !== folder) {
      throw new Error(
        `"${testName}" says ${mode} mode, but it was typeset in ${folder.replace(/-/g, ' ')} mode`,
      );
    }
  };
  // Vitest joins the names of the describe blocks and the test with " > ".
  const names = testName.split(' > ').flatMap((name) => {
    const whole = /^(static and dynamic|static|dynamic)$/.exec(name);
    if (whole) {
      check(whole[1]);
      return [];
    }
    const suffix = / \((static|dynamic)\)$/.exec(name);
    if (suffix) {
      check(suffix[1]);
      return [name.slice(0, suffix.index)];
    }
    const prefix = /^static and dynamic /.exec(name);
    if (prefix) {
      check('static and dynamic');
      return [name.slice(prefix[0].length)];
    }
    return [name];
  });
  if (!hasMode) {
    const mode = folder.replace(/-/g, ' ');
    throw new Error(
      `"${testName}" doesn't say which render mode it uses. Add "(${mode})" to its name.`,
    );
  }
  return names.join(' ').replace(/\s+/g, '-').replace(/\//g, '-').toLowerCase();
};

// Based on code from https://github.com/jest-community/jest-snapshots-svg/blob/master/src/index.ts
expect.extend({
  toMatchSVGSnapshot(element: React.ReactElement) {
    const state = expect.getState() as any;
    const currentTest = state.testPath as string;
    const currentTestName = state.currentTestName as string;

    // TODO: format the output
    // MathRenderer renders hidden MathML for screen readers after its SVG.
    // The snapshots are SVG images, so they only hold the SVG; the MathML is
    // checked in editor-mathml.test.tsx and accessibility.test.tsx.
    const output = ReactDOMServer.renderToStaticMarkup(element).replace(
      /<span [^>]*><math [\s\S]*<\/math><\/span>$/,
      '',
    );

    // Some snapshots, like the comparisons of static and dynamic mode, are
    // put together from math typeset before this matcher is called, so this
    // counts every render since the last snapshot.
    const folder = snapshotFolder(renderModesSinceLastSnapshot);
    renderModesSinceLastSnapshot.clear();
    const testFile = snapshotName(currentTestName, folder);

    //  Figure out the paths
    const snapshotsDir = path.join(currentTest, '..', '__snapshots__', folder);
    const expectedSnapshot = path.join(
      snapshotsDir,
      path.basename(currentTest) + '-' + testFile + '.svg',
    );

    // Make our folder if it's needed
    if (!fs.existsSync(snapshotsDir)) {
      fs.mkdirSync(snapshotsDir, { recursive: true });
    }

    // We will need to do something smarter in the future, these snapshots need to be 1 file per test
    // whereas jest-snapshots can be multi-test per file.

    // Throws if a <use> references a missing glyph definition or if a
    // definition is never used.
    TestUtil.expandGlyphUses(output);
    const svgText = format(
      '<?xml version="1.0" encoding="UTF-8" standalone="no"?>\n' + output,
    ).replace(/\r\n/g, '\n');

    // TODO: Determine if Jest is in `-u`?
    // can be done via the private API
    // state.snapshotState._updateSnapshot === "all"
    const mode = state.snapshotState._updateSnapshot;

    // Are we in write mode?
    if (!fs.existsSync(expectedSnapshot)) {
      fs.writeFileSync(expectedSnapshot, svgText);
      return {
        message: () => 'Created a new Snapshot',
        pass: true,
      };
    } else {
      const contents = fs.readFileSync(expectedSnapshot, 'utf8');
      if (contents !== svgText) {
        if (mode === 'all') {
          fs.writeFileSync(expectedSnapshot, svgText);
          return {
            message: () => `Updated snapshot`,
            pass: true,
          };
        }

        const diff = diffChars(contents, svgText);

        // TODO: include the diff in the message
        return {
          message: () => `SVG Snapshot failed, diff - ${JSON.stringify(diff)}`,
          pass: false,
        };
      } else {
        return { message: () => 'All good', pass: true };
      }
    }
  },
} as any);

describe('renderer', () => {
  beforeEach(() => {
    // Mock getId() so that we can have stable ids between tests.
    let i = 0;
    vi.spyOn(Core, 'getId').mockImplementation(() => {
      return i++;
    });
  });

  test('equation (static)', async () => {
    const Equation = await fixtureToComponent(fixtures.Equation);
    expect(<Equation />).toMatchSVGSnapshot();
  });

  describe('latin modern', () => {
    test('equation (static)', async () => {
      const Equation = await fixtureToComponent(
        fixtures.Equation,
        lmFontLoader,
      );
      expect(<Equation />).toMatchSVGSnapshot();
    });

    test('tall delimiters, root, and fraction (static)', async () => {
      const TallDelimiters = await fixtureToComponent(
        fixtures.TallDelimiters,
        lmFontLoader,
      );
      expect(<TallDelimiters />).toMatchSVGSnapshot();
    });
  });

  describe('radicals', () => {
    // Vitest quotes strings interpolated with $name, so use %s to keep the
    // names (and the snapshot file names) the same as with Jest.
    describe.each([
      ['stix', stixFontLoader],
      ['latin modern', lmFontLoader],
    ])('%s', (_fontname, fontloader) => {
      test('with degree (dynamic)', async () => {
        const RadicalWithDegreeDynamic = await fixtureToComponent(
          fixtures.RadicalWithDegreeDynamic,
          fontloader,
        );
        expect(<RadicalWithDegreeDynamic />).toMatchSVGSnapshot();
      });

      test('with large degree (dynamic)', async () => {
        const RadicalWithLargeDegreeDynamic = await fixtureToComponent(
          fixtures.RadicalWithLargeDegreeDynamic,
          fontloader,
        );
        expect(<RadicalWithLargeDegreeDynamic />).toMatchSVGSnapshot();
      });

      // The surd is chosen and placed in font units, so it sits in the same
      // place relative to the text at every font size.
      test.each([16, 32, 64])(
        'nested at font size %s (static)',
        async (fontSize) => {
          const fontData = await fontloader();
          expect(
            <fixtures.NestedRadicals
              fontData={fontData}
              fontSize={fontSize}
              renderMode={Typesetter.RenderMode.Static}
            />,
          ).toMatchSVGSnapshot();
        },
      );

      // In dynamic mode, the bottom of each surd lines up with the bottom of
      // the cursor, about as deep as the descenders.
      test.each([16, 64])(
        'nested at font size %s (dynamic)',
        async (fontSize) => {
          const fontData = await fontloader();
          expect(
            <fixtures.NestedRadicals
              fontData={fontData}
              fontSize={fontSize}
              renderMode={Typesetter.RenderMode.Dynamic}
            />,
          ).toMatchSVGSnapshot();
        },
      );
    });
  });

  describe('glyph assemblies', () => {
    describe.each([
      ['stix', stixFontLoader],
      ['latin modern', lmFontLoader],
    ])('%s', (_fontname, fontloader) => {
      test('tall root and parentheses (static)', async () => {
        const GlyphAssemblies = await fixtureToComponent(
          fixtures.GlyphAssemblies,
          fontloader,
        );
        expect(<GlyphAssemblies />).toMatchSVGSnapshot();
      });
    });

    test('dims a pending assembly as a whole, not part by part', async () => {
      const fontData = await stixFontLoader();
      const continuedFraction = (depth: number): Editor.types.CharNode[] =>
        depth === 0
          ? [Editor.builders.char('x')]
          : [
              Editor.builders.frac(
                [Editor.builders.char('1')],
                [
                  Editor.builders.char('1'),
                  Editor.builders.char('+'),
                  ...continuedFraction(depth - 1),
                ],
              ),
            ];
      const row = Editor.builders.row([
        Editor.builders.delimited(
          continuedFraction(5),
          Editor.builders.char('('),
          Editor.builders.char(')', true),
        ),
      ]);

      const markup = ReactDOMServer.renderToStaticMarkup(
        <FontDataContext.Provider value={fontData}>
          <MathRenderer
            row={row}
            fontSize={60}
            mathStyle={Typesetter.MathStyle.Display}
            renderMode={Typesetter.RenderMode.Static}
          />
        </FontDataContext.Provider>,
      );

      // Only the pending parenthesis's group is dimmed: overlapping parts
      // dimmed one by one would look darker where they overlap.
      expect(markup.match(/opacity:0\.5/g)).toHaveLength(1);
      expect(markup).toMatch(/<g [^>]*style="opacity:0\.5"/);
    });
  });

  describe('subscript and superscripts', () => {
    // Vitest quotes strings interpolated with $name, so use %s to keep the
    // names (and the snapshot file names) the same as with Jest.
    describe.each([
      ['stix', stixFontLoader],
      ['latin modern', lmFontLoader],
    ])('%s', (_fontname, fontloader) => {
      test('stress test (dynamic)', async () => {
        const SubscriptSuperscriptStressTest = await fixtureToComponent(
          fixtures.SubscriptSuperscriptStressTest,
          fontloader,
        );
        expect(<SubscriptSuperscriptStressTest />).toMatchSVGSnapshot();
      });

      test('on tall delimiters (dynamic)', async () => {
        const ScriptsOnTallDelimiters = await fixtureToComponent(
          fixtures.ScriptsOnTallDelimiters,
          fontloader,
        );
        expect(<ScriptsOnTallDelimiters />).toMatchSVGSnapshot();
      });
    });

    describe('cursor with tall delimiters', () => {
      let state: Editor.State;
      let editNode: Editor.types.CharRow;
      let fontData: FontData;
      const fontSize = 60;

      beforeEach(async () => {
        fontData = await stixFontLoader();
        editNode = Editor.builders.row([
          Editor.builders.delimited(
            [
              Editor.builders.frac(
                [glyph('y'), glyph('\u2212'), glyph('1')],
                [glyph('x')],
              ),
            ],
            glyph('('),
            glyph(')'),
          ),
          subsup([glyph('n')], [glyph('2')]),
        ]);

        state = {
          row: editNode,
          selecting: false,
          selection: {
            anchor: { path: [], offset: 2 },
            focus: { path: [], offset: 2 },
          },
        };
      });

      test('1 cursor at the end (dynamic)', () => {
        expect(
          <FontDataContext.Provider value={fontData}>
            <MathRenderer
              fontSize={fontSize}
              row={state.row}
              selection={state.selection}
              showCursor={true}
              renderMode={Typesetter.RenderMode.Dynamic}
            />
          </FontDataContext.Provider>,
        ).toMatchSVGSnapshot();
      });

      test('2 cursor in superscript (dynamic)', () => {
        const moveLeft = () => {
          state = reducer(state, { type: 'ArrowLeft' });
        };
        moveLeft();

        expect(
          <FontDataContext.Provider value={fontData}>
            <MathRenderer
              fontSize={fontSize}
              row={state.row}
              selection={state.selection}
              showCursor={true}
              renderMode={Typesetter.RenderMode.Dynamic}
            />
          </FontDataContext.Provider>,
        ).toMatchSVGSnapshot();
      });

      test('3 cursor in subscript (dynamic)', () => {
        const moveLeft = () => {
          state = reducer(state, { type: 'ArrowLeft' });
        };
        moveLeft();
        moveLeft();
        moveLeft();

        expect(
          <FontDataContext.Provider value={fontData}>
            <MathRenderer
              fontSize={fontSize}
              row={state.row}
              selection={state.selection}
              showCursor={true}
              renderMode={Typesetter.RenderMode.Dynamic}
            />
          </FontDataContext.Provider>,
        ).toMatchSVGSnapshot();
      });

      test('4 cursor inside delimited (dynamic)', () => {
        const moveLeft = () => {
          state = reducer(state, { type: 'ArrowLeft' });
        };
        moveLeft();
        moveLeft();
        moveLeft();
        moveLeft();
        moveLeft();

        expect(
          <FontDataContext.Provider value={fontData}>
            <MathRenderer
              fontSize={fontSize}
              row={state.row}
              selection={state.selection}
              showCursor={true}
              renderMode={Typesetter.RenderMode.Dynamic}
            />
          </FontDataContext.Provider>,
        ).toMatchSVGSnapshot();
      });
    });

    describe('selection with tall delimiters', () => {
      let state: Editor.State;
      let context: Typesetter.Context;
      let options: Typesetter.Options;
      let fontData: FontData;
      const fontSize = 60;

      beforeEach(async () => {
        fontData = await stixFontLoader();
        const editNode = Editor.builders.row([
          Editor.builders.delimited(
            [
              Editor.builders.frac(
                [glyph('y'), glyph('\u2212'), glyph('1')],
                [glyph('x')],
              ),
            ],
            glyph('('),
            glyph(')'),
          ),
          subsup([glyph('n')], [glyph('2')]),
        ]);

        context = {
          fontData: fontData,
          baseFontSize: fontSize,
          mathStyle: Typesetter.MathStyle.Display,
          renderMode: Typesetter.RenderMode.Dynamic,
          cramped: false,
          operators: operators,
        };
        options = {
          showCursor: true,
        };
        state = {
          row: editNode,
          selecting: false,
          selection: {
            anchor: { path: [], offset: 2 },
            focus: { path: [], offset: 2 },
          },
        };

        const moveLeft = () => {
          state = reducer(state, {
            type: 'ArrowLeft',
          });
        };
        moveLeft(); // into subscript
        moveLeft();
        moveLeft(); // into superscript
        moveLeft();
        moveLeft(); // outside delimited
        moveLeft(); // inside delimited
        moveLeft(); // into denominator
        moveLeft();
      });

      test('1 selection in denominator (dynamic)', () => {
        state = { ...state, selecting: true };
        const selectRight = () => {
          state = reducer(state, { type: 'ArrowRight' });
        };
        selectRight();

        expect(
          <FontDataContext.Provider value={fontData}>
            <MathRenderer
              fontSize={fontSize}
              row={state.row}
              selection={state.selection}
              renderMode={Typesetter.RenderMode.Dynamic}
            />
          </FontDataContext.Provider>,
        ).toMatchSVGSnapshot();
      });

      test('2 fraction selected (dynamic)', () => {
        state = { ...state, selecting: true };
        const selectRight = () => {
          state = reducer(state, { type: 'ArrowRight' });
        };
        selectRight();
        selectRight();

        expect(
          <FontDataContext.Provider value={fontData}>
            <MathRenderer
              fontSize={fontSize}
              row={state.row}
              selection={state.selection}
              renderMode={Typesetter.RenderMode.Dynamic}
            />
          </FontDataContext.Provider>,
        ).toMatchSVGSnapshot();
      });

      test('3 delimited selected (dynamic)', () => {
        state = { ...state, selecting: true };
        const selectRight = () => {
          state = reducer(state, { type: 'ArrowRight' });
        };
        selectRight();
        selectRight();
        selectRight();

        expect(
          <FontDataContext.Provider value={fontData}>
            <MathRenderer
              fontSize={fontSize}
              row={state.row}
              selection={state.selection}
              renderMode={Typesetter.RenderMode.Dynamic}
            />
          </FontDataContext.Provider>,
        ).toMatchSVGSnapshot();
      });

      test('4 subsup selected (dynamic)', () => {
        state = { ...state, selecting: true };
        const selectRight = () => {
          state = reducer(state, { type: 'ArrowRight' });
        };
        selectRight();
        selectRight();
        selectRight();
        selectRight();

        expect(
          <FontDataContext.Provider value={fontData}>
            <MathRenderer
              fontSize={fontSize}
              row={state.row}
              selection={state.selection}
              renderMode={Typesetter.RenderMode.Dynamic}
            />
          </FontDataContext.Provider>,
        ).toMatchSVGSnapshot();
      });
    });

    test('subsup consistency (dynamic)', async () => {
      const { char, subsup, row } = Editor.builders;
      const subsups = row([
        char('x'),
        subsup([char('n')], undefined),
        char('x'),
        subsup(undefined, [char('2')]),
        char('x'),
        subsup([char('n'), char('t')], [char('2'), char('j')]),
      ]);
      const fontData = await stixFontLoader();
      const fontSize = 60;

      expect(
        <FontDataContext.Provider value={fontData}>
          <MathRenderer
            fontSize={fontSize}
            row={subsups}
            renderMode={Typesetter.RenderMode.Dynamic}
          />
        </FontDataContext.Provider>,
      ).toMatchSVGSnapshot();
    });
  });

  describe('fractions', () => {
    test('colorized (static)', async () => {
      const ColorizedFraction = await fixtureToComponent(
        fixtures.ColorizedFraction,
      );
      expect(<ColorizedFraction />).toMatchSVGSnapshot();
    });

    test('quadratic (static)', async () => {
      const QuadraticEquation = await fixtureToComponent(
        fixtures.QuadraticEquation,
      );
      expect(<QuadraticEquation />).toMatchSVGSnapshot();
    });
  });

  // In dynamic render mode, which the editor uses, a row's height and depth
  // don't depend on whether its glyphs have ascenders or descenders, so typing
  // a letter doesn't change the size of the math. Only structures such as
  // scripts, fractions and roots can. In static render mode a row is only as
  // tall and deep as its glyphs: an ascender makes it taller and a descender
  // deeper, but a descender doesn't raise it and an ascender doesn't deepen
  // it.
  describe('ascenders and descenders', () => {
    // ac, then dc with an ascender and gc with a descender.
    const letters = (letter: string): Editor.types.CharNode[] => [
      glyph(letter),
      glyph('c'),
    ];

    const examples = {
      // A row of glyphs, with nothing taller or deeper than its letters.
      row: (letter: string) => row(letters(letter)),
      root: (letter: string) =>
        row([Editor.builders.root(null, letters(letter))]),
      // √(b²−4ac), as in the quadratic formula. The script sets the
      // radicand's height, but a descender can call for a bigger surd.
      'quadratic root': (letter: string) =>
        row([
          Editor.builders.root(null, [
            glyph('b'),
            Editor.util.sup('2'),
            glyph('\u2212'),
            glyph('4'),
            ...letters(letter),
          ]),
        ]),
    };
    type Example = keyof typeof examples;
    const exampleNames = Object.keys(examples) as Example[];

    // The height and depth of a rendered SVG, from its height and its
    // vertical-align, which is minus its depth. There's no vertical-align
    // when the depth rounds to 0.
    //
    // The SVG rounds its whole height up and its depth to a whole pixel, each
    // by up to a pixel, so the height above the baseline measured from them
    // can be up to two pixels off.
    const TOLERANCE = 2;
    const measure = (
      element: React.ReactElement,
    ): { readonly height: number; readonly depth: number } => {
      const markup = ReactDOMServer.renderToStaticMarkup(element);
      const total = Number(/<svg [^>]*height="([\d.]+)"/.exec(markup)?.[1]);
      const depth = -Number(
        /vertical-align:(-?[\d.]+)px/.exec(markup)?.[1] ?? 0,
      );
      return { height: total - depth, depth };
    };

    describe.each([
      ['stix', stixFontLoader],
      ['latin modern', lmFontLoader],
    ])('%s', (_fontname, fontloader) => {
      // One image of each root, plain and with an ascender and a descender,
      // in static mode (top) and dynamic mode (bottom). Each box is outlined,
      // and a line marks the baseline. The row's sizes are checked below.
      test.each(exampleNames.filter((example) => example !== 'row'))(
        'static and dynamic %s',
        async (example) => {
          const fontData = await fontloader();
          const modes = [
            Typesetter.RenderMode.Static,
            Typesetter.RenderMode.Dynamic,
          ];
          const letters = ['a', 'd', 'g'];
          const gap = 20;

          let index = 0;
          const grid = modes.map((renderMode) =>
            letters.map((letter) => {
              const element = (
                <FontDataContext.Provider value={fontData}>
                  <MathRenderer
                    fontSize={60}
                    row={examples[example](letter)}
                    renderMode={renderMode}
                  />
                </FontDataContext.Provider>
              );
              // Drop the hidden MathML, and give each image's glyph
              // definitions their own ids.
              const markup = ReactDOMServer.renderToStaticMarkup(element)
                .replace(/<span [^>]*><math [\s\S]*<\/math><\/span>$/, '')
                .replace(/mbR\d+-/g, `mbC${index++}-`);
              const width = Number(
                /<svg [^>]*width="([\d.]+)"/.exec(markup)?.[1],
              );
              return { markup, width, ...measure(element) };
            }),
          );

          const width =
            Math.max(
              ...grid.map((cells) =>
                cells.reduce((sum, cell) => sum + cell.width + gap, 0),
              ),
            ) + gap;

          let top = gap;
          const rows = grid.map((cells) => {
            const height = Math.max(...cells.map((cell) => cell.height));
            const depth = Math.max(...cells.map((cell) => cell.depth));
            const baseline = top + height;
            let x = gap;
            const images = cells.map((cell) => {
              const y = baseline - cell.height;
              const image = (
                <g key={x}>
                  <rect
                    x={x}
                    y={y}
                    width={cell.width}
                    height={cell.height + cell.depth}
                    fill="none"
                    stroke="#4a90d9"
                  />
                  <g
                    transform={`translate(${x},${y})`}
                    dangerouslySetInnerHTML={{ __html: cell.markup }}
                  />
                </g>
              );
              x += cell.width + gap;
              return image;
            });
            const row = (
              <g key={top}>
                <line
                  x1={0}
                  y1={baseline}
                  x2={width}
                  y2={baseline}
                  stroke="#d94a4a"
                />
                {images}
              </g>
            );
            top = baseline + depth + gap;
            return row;
          });

          expect(
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox={`0 0 ${width} ${top}`}
              width={width}
              height={top}
              style={{ background: 'white' }}
            >
              {rows}
            </svg>,
          ).toMatchSVGSnapshot();
        },
      );

      describe.each([
        ['static', Typesetter.RenderMode.Static],
        ['dynamic', Typesetter.RenderMode.Dynamic],
      ])('%s', (_modeName, renderMode) => {
        let fontData: FontData;

        beforeAll(async () => {
          fontData = await fontloader();
        });

        const render = (math: Editor.types.CharRow): React.ReactElement => (
          <FontDataContext.Provider value={fontData}>
            <MathRenderer fontSize={60} row={math} renderMode={renderMode} />
          </FontDataContext.Provider>
        );

        const isDynamic = renderMode === Typesetter.RenderMode.Dynamic;

        describe.each(exampleNames)('%s', (example) => {
          const measureWith = (letter: string) =>
            measure(render(examples[example](letter)));

          // The quadratic root as the editor draws it. The images above
          // cover the other cases.
          if (isDynamic && example === 'quadratic root') {
            test('plain', () => {
              expect(render(examples[example]('a'))).toMatchSVGSnapshot();
            });

            test('with an ascender', () => {
              expect(render(examples[example]('d'))).toMatchSVGSnapshot();
            });

            test('with a descender', () => {
              expect(render(examples[example]('g'))).toMatchSVGSnapshot();
            });
          }

          if (isDynamic) {
            // The boxes are the same size, so their SVGs are too.
            test('an ascender or a descender keeps the height and depth', () => {
              const plain = measureWith('a');
              expect(measureWith('d')).toEqual(plain);
              expect(measureWith('g')).toEqual(plain);
            });
          } else {
            // A root's surd is often bigger than its radicand needs. In
            // static mode the root splits the excess evenly above and below
            // the radicand, as TeX does, so a taller or deeper radicand uses
            // up some of it. An ascender raises the rule by half its height
            // and the bottom of the surd with it, so √(dc) is shallower than
            // √(ac). The script in the quadratic root is taller than an
            // ascender, so an ascender doesn't change that root.
            if (example !== 'root') {
              test('an ascender keeps the depth', () => {
                const plain = measureWith('a');
                const ascender = measureWith('d');
                expect(
                  Math.abs(ascender.depth - plain.depth),
                ).toBeLessThanOrEqual(TOLERANCE);
              });
            }

            if (example === 'row') {
              test('a descender keeps the height', () => {
                const plain = measureWith('a');
                const descender = measureWith('g');
                expect(
                  Math.abs(descender.height - plain.height),
                ).toBeLessThanOrEqual(TOLERANCE);
              });
            } else {
              // A descender uses up some of the excess, which lowers the
              // rule, but it never raises it.
              test("a descender doesn't make it taller", () => {
                const plain = measureWith('a');
                const descender = measureWith('g');
                expect(descender.height - plain.height).toBeLessThanOrEqual(
                  TOLERANCE,
                );
              });
            }

            // The script in the quadratic root is taller than an ascender.
            if (example !== 'quadratic root') {
              test('an ascender makes it taller', () => {
                const plain = measureWith('a');
                const ascender = measureWith('d');
                expect(ascender.height - plain.height).toBeGreaterThan(
                  TOLERANCE,
                );
              });
            }

            // A surd reaches below the baseline further than a descender.
            if (example === 'row') {
              test('a descender makes it deeper', () => {
                const plain = measureWith('a');
                const descender = measureWith('g');
                expect(descender.depth - plain.depth).toBeGreaterThan(
                  TOLERANCE,
                );
              });
            }
          }
        });
      });
    });
  });

  describe('subsup', () => {
    test('pythagoras (static)', async () => {
      const Pythagoras = await fixtureToComponent(fixtures.Pythagoras);
      expect(<Pythagoras />).toMatchSVGSnapshot();
    });

    test('subscripts (static)', async () => {
      const node = row([
        glyph('a'),
        Editor.util.sup('n'),
        glyph('='),
        glyph('a'),
        subsup([glyph('n'), glyph('\u2212'), glyph('1')]),
        glyph('+'),
        glyph('a'),
        subsup([glyph('n'), glyph('\u2212'), glyph('2')]),
      ]);

      const fontData = await stixFontLoader();
      const fontSize = 60;

      expect(
        <FontDataContext.Provider value={fontData}>
          <MathRenderer
            row={node}
            fontSize={fontSize}
            style={{ background: 'white' }}
          />
        </FontDataContext.Provider>,
      ).toMatchSVGSnapshot();
    });
  });

  describe('limits', () => {
    test('lim (display) (dynamic)', async () => {
      const Limit = await fixtureToComponent(fixtures.Limit);
      expect(<Limit />).toMatchSVGSnapshot();
    });

    test('lim (inline) (dynamic)', async () => {
      const InlineLimit = await fixtureToComponent(fixtures.InlineLimit);
      expect(<InlineLimit />).toMatchSVGSnapshot();
    });

    test('sum (display) (static)', async () => {
      const Summation = await fixtureToComponent(fixtures.Summation);
      expect(<Summation />).toMatchSVGSnapshot();
    });

    test('sum (inline) (static)', async () => {
      const InlineSummation = await fixtureToComponent(
        fixtures.InlineSummation,
      );
      expect(<InlineSummation />).toMatchSVGSnapshot();
    });

    test('integral (display) (static)', async () => {
      const Integral = await fixtureToComponent(fixtures.Integral);
      expect(<Integral />).toMatchSVGSnapshot();
    });

    test('integral (inline) (static)', async () => {
      const InlineIntegral = await fixtureToComponent(fixtures.InlineIntegral);
      expect(<InlineIntegral />).toMatchSVGSnapshot();
    });
  });

  describe('empty row placeholders', () => {
    test('solid (static)', async () => {
      const SolidEmptyRows = await fixtureToComponent(fixtures.SolidEmptyRows);
      expect(<SolidEmptyRows />).toMatchSVGSnapshot();
    });

    test('dashed (static)', async () => {
      const DashedEmptyRows = await fixtureToComponent(
        fixtures.DashedEmptyRows,
      );
      expect(<DashedEmptyRows />).toMatchSVGSnapshot();
    });

    test('solid, inline (static)', async () => {
      const InlineSolidEmptyRows = await fixtureToComponent(
        fixtures.InlineSolidEmptyRows,
      );
      expect(<InlineSolidEmptyRows />).toMatchSVGSnapshot();
    });

    test('solid, latin modern (static)', async () => {
      const SolidEmptyRows = await fixtureToComponent(
        fixtures.SolidEmptyRows,
        lmFontLoader,
      );
      expect(<SolidEmptyRows />).toMatchSVGSnapshot();
    });

    test('solid, with the cursor in the numerator (dynamic)', async () => {
      const ActiveSolidEmptyRows = await fixtureToComponent(
        fixtures.ActiveSolidEmptyRows,
      );
      expect(<ActiveSolidEmptyRows />).toMatchSVGSnapshot();
    });

    test('dashed, with the cursor in the numerator (dynamic)', async () => {
      const ActiveDashedEmptyRows = await fixtureToComponent(
        fixtures.ActiveDashedEmptyRows,
      );
      expect(<ActiveDashedEmptyRows />).toMatchSVGSnapshot();
    });
  });

  describe('tall delimiters', () => {
    test('no cursor, no selection (static)', async () => {
      const TallDelimiters = await fixtureToComponent(fixtures.TallDelimiters);
      expect(<TallDelimiters />).toMatchSVGSnapshot();
    });

    test('with cursor (dynamic)', async () => {
      const TallDelimitersWithCursor = await fixtureToComponent(
        fixtures.TallDelimitersWithCursor,
      );
      expect(<TallDelimitersWithCursor />).toMatchSVGSnapshot();
    });

    test('with selection (dynamic)', async () => {
      const TallDelimitersWithSelection = await fixtureToComponent(
        fixtures.TallDelimitersWithSelection,
      );
      expect(<TallDelimitersWithSelection />).toMatchSVGSnapshot();
    });
  });

  describe('accents', () => {
    it('should render accents (dynamic)', async () => {
      const row = Editor.builders.row([
        Editor.builders.accent(
          [
            Editor.builders.char('a'),
            Editor.builders.char('b'),
            Editor.builders.char('c'),
          ],
          Editor.AccentType.Hat,
        ),
        Editor.builders.char('='),
        Editor.builders.accent(
          [Editor.builders.char('i')],
          Editor.AccentType.Vec,
        ),
        Editor.builders.char('+'),
        Editor.builders.accent(
          [Editor.builders.char('j')],
          Editor.AccentType.Vec,
        ),
        Editor.builders.char('+'),
        Editor.builders.accent(
          [Editor.builders.char('k')],
          Editor.AccentType.Vec,
        ),
      ]);

      const fontData = await stixFontLoader();
      const fontSize = 60;

      expect(
        <FontDataContext.Provider value={fontData}>
          <MathRenderer
            row={row}
            showCursor={true}
            fontSize={fontSize}
            renderMode={Typesetter.RenderMode.Dynamic}
          />
        </FontDataContext.Provider>,
      ).toMatchSVGSnapshot();
    });

    it('should render empty accents (dynamic)', async () => {
      const row = Editor.builders.row([
        Editor.builders.accent(
          [Editor.builders.char('i')],
          Editor.AccentType.Vec,
        ),
        Editor.builders.char('+'),
        Editor.builders.accent([], Editor.AccentType.Vec),
        Editor.builders.char('+'),
        Editor.builders.accent(
          [Editor.builders.char('k')],
          Editor.AccentType.Vec,
        ),
      ]);

      const fontData = await stixFontLoader();
      const fontSize = 60;

      expect(
        <FontDataContext.Provider value={fontData}>
          <MathRenderer
            row={row}
            showCursor={true}
            fontSize={fontSize}
            renderMode={Typesetter.RenderMode.Dynamic}
          />
        </FontDataContext.Provider>,
      ).toMatchSVGSnapshot();
    });
  });

  describe('pending characters', () => {
    // Typing "(" in the editor inserts a delimited node whose ")" is pending
    // until the user types it, and pending glyphs are drawn dimmed.
    test('pending right paren (dynamic)', async () => {
      const fontData = await stixFontLoader();
      const node = row([
        Editor.builders.delimited(
          [glyph('x'), glyph('+'), glyph('1')],
          glyph('('),
          glyph(')', true),
        ),
      ]);
      expect(
        <FontDataContext.Provider value={fontData}>
          <MathRenderer
            row={node}
            fontSize={60}
            renderMode={Typesetter.RenderMode.Dynamic}
          />
        </FontDataContext.Provider>,
      ).toMatchSVGSnapshot();
    });
  });

  describe('cursor', () => {
    test('cursor in the middle (dynamic)', async () => {
      const Cursor = await fixtureToComponent(fixtures.Cursor);
      expect(<Cursor />).toMatchSVGSnapshot();
    });

    test('cursor in front of operator (dynamic)', async () => {
      const row = Editor.builders.row([glyph('2'), glyph('+'), glyph('a')]);
      const selection: Editor.Selection = {
        anchor: { path: [], offset: 1 },
        focus: { path: [], offset: 1 },
      };
      const fontData = await stixFontLoader();
      const fontSize = 60;

      expect(
        <FontDataContext.Provider value={fontData}>
          <MathRenderer
            row={row}
            selection={selection}
            showCursor={true}
            fontSize={fontSize}
            renderMode={Typesetter.RenderMode.Dynamic}
          />
        </FontDataContext.Provider>,
      ).toMatchSVGSnapshot();
    });
  });

  describe('selection', () => {
    test('selection in the middle (dynamic)', async () => {
      const Selection = await fixtureToComponent(fixtures.Selection);
      expect(<Selection />).toMatchSVGSnapshot();
    });

    const renderSelection = async (
      math: Editor.types.CharRow,
      selection: Editor.Selection,
    ): Promise<React.ReactElement> => {
      const fontData = await stixFontLoader();
      return (
        <FontDataContext.Provider value={fontData}>
          <MathRenderer
            row={math}
            selection={selection}
            showCursor={true}
            fontSize={60}
            renderMode={Typesetter.RenderMode.Dynamic}
          />
        </FontDataContext.Provider>
      );
    };

    // https://github.com/math-blocks/math-blocks/issues/399
    test('selection across a subscript (dynamic)', async () => {
      // x_1 + y, all selected
      const math = Editor.builders.row([
        glyph('x'),
        Editor.util.sub('1'),
        glyph('+'),
        glyph('y'),
      ]);
      const selection = Editor.SelectionUtils.makeRangeSelection([], 0, [], 4);
      expect(await renderSelection(math, selection)).toMatchSVGSnapshot();
    });

    test('selection across a superscript (dynamic)', async () => {
      // a^2 + 1, all selected
      const math = Editor.builders.row([
        glyph('a'),
        Editor.util.sup('2'),
        glyph('+'),
        glyph('1'),
      ]);
      const selection = Editor.SelectionUtils.makeRangeSelection([], 0, [], 4);
      expect(await renderSelection(math, selection)).toMatchSVGSnapshot();
    });

    test('selection inside a subscript (dynamic)', async () => {
      // x_{123}, with '23' selected
      const math = Editor.builders.row([glyph('x'), Editor.util.sub('123')]);
      const selection = Editor.SelectionUtils.makeRangeSelection(
        [1, 0],
        1,
        [1, 0],
        3,
      );
      expect(await renderSelection(math, selection)).toMatchSVGSnapshot();
    });
  });

  describe('cancelling', () => {
    test('multiple selections side-by-side, frac, radicand (dynamic)', async () => {
      const Cancelling = await fixtureToComponent(fixtures.Cancelling);
      expect(<Cancelling />).toMatchSVGSnapshot();
    });
  });

  describe('tables', () => {
    test('3x3 bracket matrix (dynamic)', async () => {
      const Matrix = await fixtureToComponent(fixtures.Matrix);
      expect(<Matrix />).toMatchSVGSnapshot();
    });
  });

  describe('macro', () => {
    test('in progress macro (dynamic)', async () => {
      const InProgressMacro = await fixtureToComponent(
        fixtures.InProgressMacro,
      );
      expect(<InProgressMacro />).toMatchSVGSnapshot();
    });
  });

  describe('named operators', () => {
    it('should render the operator with space before after it (dynamic)', async () => {
      const row = Editor.builders.row([
        Editor.builders.char('5'),
        Editor.builders.char('l'),
        Editor.builders.char('o'),
        Editor.builders.char('g'),
        Editor.builders.char('x'),
      ]);

      const fontData = await stixFontLoader();
      const fontSize = 60;

      expect(
        <FontDataContext.Provider value={fontData}>
          <MathRenderer
            row={row}
            showCursor={true}
            fontSize={fontSize}
            renderMode={Typesetter.RenderMode.Dynamic}
          />
        </FontDataContext.Provider>,
      ).toMatchSVGSnapshot();
    });

    it('should not include trailing padding with subscript (dynamic)', async () => {
      const row = Editor.builders.row([
        Editor.builders.char('5'),
        Editor.builders.char('l'),
        Editor.builders.char('o'),
        Editor.builders.char('g'),
        Editor.builders.subsup([Editor.builders.char('2')]),
        Editor.builders.char('x'),
      ]);

      const fontData = await stixFontLoader();
      const fontSize = 60;

      expect(
        <FontDataContext.Provider value={fontData}>
          <MathRenderer
            row={row}
            showCursor={true}
            fontSize={fontSize}
            renderMode={Typesetter.RenderMode.Dynamic}
          />
        </FontDataContext.Provider>,
      ).toMatchSVGSnapshot();
    });

    it('should not include trailing padding with superscript (dynamic)', async () => {
      const row = Editor.builders.row([
        Editor.builders.char('5'),
        Editor.builders.char('s'),
        Editor.builders.char('i'),
        Editor.builders.char('n'),
        Editor.builders.subsup([Editor.builders.char('2')]),
        Editor.builders.char('x'),
      ]);

      const fontData = await stixFontLoader();
      const fontSize = 60;

      expect(
        <FontDataContext.Provider value={fontData}>
          <MathRenderer
            row={row}
            showCursor={true}
            fontSize={fontSize}
            renderMode={Typesetter.RenderMode.Dynamic}
          />
        </FontDataContext.Provider>,
      ).toMatchSVGSnapshot();
    });
  });

  describe('color from semantic tree', () => {
    test('color term in sum (dynamic)', async () => {
      const node = TestUtil.parse('1+2x+3');
      if (node.type === 'Add') {
        node.args[1].style = { color: 'orange' };
      }

      const row = Editor.print(node);

      const fontData = await stixFontLoader();
      const fontSize = 60;

      expect(
        <FontDataContext.Provider value={fontData}>
          <MathRenderer
            row={row}
            showCursor={true}
            fontSize={fontSize}
            renderMode={Typesetter.RenderMode.Dynamic}
          />
        </FontDataContext.Provider>,
      ).toMatchSVGSnapshot();
    });

    test('color subtracted term in sum (dynamic)', async () => {
      const node = TestUtil.parse('1-2x+3');
      if (node.type === 'Add') {
        node.args[1].style = { color: 'orange' };
      }

      const row = Editor.print(node);

      const fontData = await stixFontLoader();
      const fontSize = 60;

      expect(
        <FontDataContext.Provider value={fontData}>
          <MathRenderer
            row={row}
            showCursor={true}
            fontSize={fontSize}
            renderMode={Typesetter.RenderMode.Dynamic}
          />
        </FontDataContext.Provider>,
      ).toMatchSVGSnapshot();
    });

    test('color numerator and denominator in fraction (dynamic)', async () => {
      const node = TestUtil.parse('\\frac{a}{b}');
      if (node.type === 'Div') {
        node.args[0].style = { color: 'pink' };
        node.args[1].style = { color: 'orange' };
      }
      node.style = { color: 'cyan' };

      const row = Editor.print(node);

      const fontData = await stixFontLoader();
      const fontSize = 60;

      expect(
        <FontDataContext.Provider value={fontData}>
          <MathRenderer
            row={row}
            showCursor={true}
            fontSize={fontSize}
            renderMode={Typesetter.RenderMode.Dynamic}
          />
        </FontDataContext.Provider>,
      ).toMatchSVGSnapshot();
    });
  });
});

describe("placeholders for characters the font can't draw", () => {
  // Only the base subset of STIX, so characters in other groups render as
  // placeholders.
  const loadBaseOnly = async (): Promise<FontData> => {
    const font = await loadFontSubsets([], readSubset('stix-two-math'));
    return getFontData(font, 'STIX2');
  };

  test.each([
    ['greek', 'θ+1'],
    ['integral (display)', '∫_0^1x'],
    ['delimiters', '\\left⟨\\frac{a}{b}\\right⟩'],
  ])('%s (static)', async (_name, tex) => {
    const fontData = await loadBaseOnly();
    expect(
      <FontDataContext.Provider value={fontData}>
        <MathRenderer row={Tex.parse(tex)} fontSize={60} />
      </FontDataContext.Provider>,
    ).toMatchSVGSnapshot();
  });

  // A pending character the font can't draw: the placeholder is dimmed the
  // same way a pending glyph is.
  test('pending (static)', async () => {
    const fontData = await loadBaseOnly();
    const node = row([glyph('x'), glyph('+'), glyph('\u03B8', true)]);
    expect(
      <FontDataContext.Provider value={fontData}>
        <MathRenderer row={node} fontSize={60} />
      </FontDataContext.Provider>,
    ).toMatchSVGSnapshot();
  });
});

// The glyphStrokeWidth prop strokes each glyph's outline to make thin fonts
// look bolder. See https://github.com/math-blocks/math-blocks/issues/1009.
describe('glyph stroke', () => {
  beforeEach(() => {
    // Mock getId() so that we can have stable ids between tests.
    let i = 0;
    vi.spyOn(Core, 'getId').mockImplementation(() => {
      return i++;
    });
  });

  const GLYPH_STROKE_WIDTH = 0.015;

  test('latin modern equation with a fraction and a root (static)', async () => {
    const fontData = await lmFontLoader();
    expect(
      <FontDataContext.Provider value={fontData}>
        <MathRenderer
          row={Tex.parse('x^2+2xy+y^2=\\frac{a+b}{\\sqrt{c}}')}
          fontSize={60}
          glyphStrokeWidth={GLYPH_STROKE_WIDTH}
        />
      </FontDataContext.Provider>,
    ).toMatchSVGSnapshot();
  });

  // Pending glyphs are dimmed as a whole, with their opacity on the element
  // that draws both the fill and the stroke.
  test('latin modern pending glyph and pending tall delimiter (dynamic)', async () => {
    const fontData = await lmFontLoader();
    const node = row([
      glyph('x'),
      glyph('+'),
      glyph('2', true),
      glyph('+'),
      Editor.builders.delimited(
        [Editor.builders.frac([glyph('1')], [glyph('y')])],
        glyph('('),
        glyph(')', true),
      ),
    ]);
    expect(
      <FontDataContext.Provider value={fontData}>
        <MathRenderer
          row={node}
          fontSize={60}
          renderMode={Typesetter.RenderMode.Dynamic}
          glyphStrokeWidth={GLYPH_STROKE_WIDTH}
        />
      </FontDataContext.Provider>,
    ).toMatchSVGSnapshot();
  });

  test('latin modern pending placeholder (static)', async () => {
    // Only the base subset, so θ renders as a placeholder.
    const font = await loadFontSubsets([], readSubset('latin-modern-math'));
    const fontData = getFontData(font, 'LM-Math');
    const node = row([glyph('x'), glyph('+'), glyph('θ', true)]);
    expect(
      <FontDataContext.Provider value={fontData}>
        <MathRenderer
          row={node}
          fontSize={60}
          glyphStrokeWidth={GLYPH_STROKE_WIDTH}
        />
      </FontDataContext.Provider>,
    ).toMatchSVGSnapshot();
  });
});

// The same formulas in every font in @math-blocks/fonts, so that a change to
// the typesetter, the MATH parser or the font subsets that changes how any
// shipped font renders shows up in a pull request's diff. The fonts come
// from packages/fonts/src/fonts.json, so adding a font there adds its
// specimens: one file per font and formula, rendered in static mode and named
// static/renderer.test.tsx-formula-specimens-<folder>-<formula>.svg.
describe('formula specimens', () => {
  beforeEach(() => {
    // Mock getId() so that we can have stable ids between tests.
    let i = 0;
    vi.spyOn(Core, 'getId').mockImplementation(() => {
      return i++;
    });
  });

  // Returns a copy of a char node with the cancel notation `id`.
  const cancel = (node: Editor.types.CharNode, id: number) =>
    ({ ...node, style: { ...node.style, cancel: id } }) as typeof node;

  // \frac{2x}{4x} with both x's struck out. TeX can't write cancel notation.
  const cancelledFraction = (): Editor.types.CharRow =>
    row([
      Editor.builders.frac(
        [glyph('2'), cancel(glyph('x'), 1)],
        [glyph('4'), cancel(glyph('x'), 2)],
      ),
      glyph('='),
      Editor.builders.frac([glyph('1')], [glyph('2')]),
    ]);

  // Tex.parse makes subscripts and superscripts of _ and ^, so operators
  // with limits are built by hand.
  const integral = (): Editor.types.CharRow =>
    row([
      Editor.builders.limits(glyph('\u222B'), [glyph('0')], [glyph('1')]),
      ...Tex.parse('x^2dx=\\frac{1}{3}').children,
    ]);

  const sum = (): Editor.types.CharRow =>
    row([
      Editor.builders.limits(glyph('\u2211'), Tex.parse('i=1').children, [
        glyph('n'),
      ]),
      ...Tex.parse('i^2').children,
    ]);

  const formulas: readonly {
    readonly name: string;
    readonly row: () => Editor.types.CharRow;
    readonly mathStyle?: Typesetter.MathStyle;
  }[] = [
    {
      name: 'quadratic formula',
      row: () => Tex.parse('x=\\frac{-b\\pm\\sqrt{b^2-4ac}}{2a}'),
    },
    { name: 'integral (display)', row: integral },
    {
      name: 'integral (inline)',
      row: integral,
      mathStyle: Typesetter.MathStyle.Text,
    },
    { name: 'sum', row: sum },
    {
      name: 'matrix',
      row: () =>
        Tex.parse(
          '\\begin{pmatrix}\\frac{1}{2}&b\\\\c&\\frac{d}{3}\\end{pmatrix}',
        ),
    },
    {
      name: 'radicals',
      row: () => Tex.parse('\\sqrt{1+\\sqrt{1+\\sqrt{x}}}+\\sqrt[3]{y}'),
    },
    {
      name: 'scripts on tall delimiters',
      row: () =>
        Tex.parse(
          '\\left(\\frac{a}{b}\\right)^2+\\left[\\frac{x}{y}\\right]_i^n',
        ),
    },
    {
      name: 'accents',
      row: () =>
        Tex.parse('\\hat{x}+\\vec{v}+\\bar{y}+\\tilde{a}+\\dot{z}+\\ddot{u}'),
    },
    { name: 'cancelled fraction', row: cancelledFraction },
  ];

  const fontData = new Map<string, FontData>();
  const loadFont = async (
    folder: string,
    family: string,
  ): Promise<FontData> => {
    let data = fontData.get(folder);
    if (!data) {
      const font = await loadFontSubsets(allGroups, readSubset(folder));
      data = getFontData(font, family);
      fontData.set(folder, data);
    }
    return data;
  };

  // Vitest quotes strings interpolated with $name, so use %s to keep the
  // folder unquoted in the snapshot file names.
  describe.each(fonts.map((font) => [font.folder, font.family]))(
    '%s',
    (folder, family) => {
      test.each(formulas.map((formula) => [formula.name, formula]))(
        '%s (static)',
        async (_name, formula) => {
          const data = await loadFont(folder, family);
          expect(
            <FontDataContext.Provider value={data}>
              <MathRenderer
                row={formula.row()}
                style={{ background: 'white' }}
                fontSize={60}
                mathStyle={formula.mathStyle}
              />
            </FontDataContext.Provider>,
          ).toMatchSVGSnapshot();
        },
      );
    },
  );
});

// TeX as MathJax, KaTeX and Wikipedia write it, which Tex.parse reads into the
// nearest nodes the editor has.  These show how the result is laid out, e.g.
// that `\begin{cases}` becomes a brace before a matrix.
describe('TeX from other tools', () => {
  beforeEach(() => {
    // Mock getId() so that we can have stable ids between tests.
    let i = 0;
    vi.spyOn(Core, 'getId').mockImplementation(() => {
      return i++;
    });
  });

  test.each([
    ['cases', 'f(x)=\\begin{cases}1&x>0\\\\0&x\\le0\\end{cases}'],
    ['aligned', '\\begin{aligned}x+y&=1\\\\x-y&=3\\end{aligned}'],
    ['binomial', '\\binom{n}{k}+{n \\choose k}'],
    ['fraction variants', '\\dfrac{1}{2}+\\tfrac{a}{b}+{x \\over y}'],
    [
      'named delimiters',
      '\\left\\langle u,v\\right\\rangle+\\lfloor x\\rfloor',
    ],
    ['empty left delimiter', '\\left.\\frac{dy}{dx}\\right|_{x=0}'],
    ['text and fonts', 'x\\text{ if }\\mathbf{v}\\cdot\\mathrm{d}x>0'],
    ['overline and pmod', '\\overline{z}\\equiv a\\pmod{n}'],
    ['coloured runs', '\\textcolor{red}{x+1}=\\textcolor{blue}{y}'],
    ['colour on a fraction', '\\textcolor{#0a0}{\\frac{1}{2}}+x'],
    ['colour switch', 'a+\\color{red}b+c'],
    ['cancel strikes', '\\frac{\\cancel{2}x}{\\bcancel{2}}=\\xcancel{y}'],
    ['coloured cancel', '\\textcolor{red}{\\cancel{x}}+x'],
  ])('%s (static)', async (_name, tex) => {
    const fontData = await stixFontLoader();
    expect(
      <FontDataContext.Provider value={fontData}>
        <MathRenderer row={Tex.parse(tex)} fontSize={60} />
      </FontDataContext.Provider>,
    ).toMatchSVGSnapshot();
  });
});

// max and min as the editor inserts them: their letters, which the typesetter
// sets upright with space around them, followed by their arguments in parens,
// on their own, or after a subscript holding a condition.
describe('max and min', () => {
  beforeEach(() => {
    // Mock getId() so that we can have stable ids between tests.
    let i = 0;
    vi.spyOn(Core, 'getId').mockImplementation(() => {
      return i++;
    });
  });

  const letters = (text: string): Editor.types.CharNode[] =>
    [...text].map((c) => glyph(c));
  const parens = (text: string): Editor.types.CharNode =>
    Editor.builders.delimited(letters(text), glyph('('), glyph(')'));

  test.each([
    ['list of arguments', () => row([...letters('max'), parens('a,b,c')])],
    [
      'single argument',
      () => row([...letters('min'), glyph('S'), glyph('+'), glyph('1')]),
    ],
    [
      'difference with a power',
      () =>
        row([
          ...letters('max'),
          parens('a,x'),
          subsup(undefined, [glyph('2')]),
          glyph('−'),
          ...letters('min'),
          parens('a,x'),
        ]),
    ],
    [
      'condition in a subscript',
      () =>
        row([
          Editor.builders.limits(row(letters('max')), letters('x∈S')),
          glyph('x'),
          subsup(undefined, [glyph('2')]),
        ]),
    ],
    [
      'nested',
      () =>
        row([
          glyph('2'),
          ...letters('max'),
          Editor.builders.delimited(
            [...letters('min'), parens('a,x'), glyph(','), glyph('y')],
            glyph('('),
            glyph(')'),
          ),
        ]),
    ],
  ])('%s (static)', async (_name, node) => {
    const fontData = await stixFontLoader();
    expect(
      <FontDataContext.Provider value={fontData}>
        <MathRenderer row={node()} fontSize={60} />
      </FontDataContext.Provider>,
    ).toMatchSVGSnapshot();
  });
});

// Function names, which `Tex.parse` and the editor's macros make operator
// names. They're drawn upright as one word, with a thin space around them.
describe('operator names', () => {
  beforeEach(() => {
    // Mock getId() so that we can have stable ids between tests.
    let i = 0;
    vi.spyOn(Core, 'getId').mockImplementation(() => {
      return i++;
    });
  });

  test.each([
    ['function of a letter', '\\sin x'],
    ['powers of functions', '\\sin^2x+\\cos^2x=1'],
    ['function with parens', '2\\ln(x+1)'],
    ['name without a command', '\\operatorname{rank}A'],
    ['after a sum', '\\sum_{i=1}^{n}\\sin x_i'],
    ['after punctuation', 'a,\\sin x'],
    ['two names in a row', '\\sin\\cos x'],
  ])('%s (static)', async (_name, tex) => {
    const fontData = await stixFontLoader();
    expect(
      <FontDataContext.Provider value={fontData}>
        <MathRenderer row={Tex.parse(tex)} fontSize={60} />
      </FontDataContext.Provider>,
    ).toMatchSVGSnapshot();
  });

  test('a name stored as one char, as older trees have it, is drawn whole (static)', async () => {
    const fontData = await stixFontLoader();
    expect(
      <FontDataContext.Provider value={fontData}>
        <MathRenderer
          row={row([glyph('sin'), glyph('cos'), glyph('x')])}
          fontSize={60}
        />
      </FontDataContext.Provider>,
    ).toMatchSVGSnapshot();
  });
});

// Unicode spacing code points, such as U+2009 thin space, which are drawn as
// empty space of a fixed width, not as glyphs from the font.
describe('spacing', () => {
  beforeEach(() => {
    // Mock getId() so that we can have stable ids between tests.
    let i = 0;
    vi.spyOn(Core, 'getId').mockImplementation(() => {
      return i++;
    });
  });

  test('thin space before dx and an em space before a condition (static)', async () => {
    const fontData = await stixFontLoader();
    // ∫f(x)\,dx\quad x>0
    const math = row([
      glyph('∫'),
      glyph('f'),
      glyph('('),
      glyph('x'),
      glyph(')'),
      glyph('\u2009'), // thin space
      glyph('d'),
      glyph('x'),
      glyph('\u2003'), // em space
      glyph('x'),
      glyph('>'),
      glyph('0'),
    ]);
    expect(
      <FontDataContext.Provider value={fontData}>
        <MathRenderer row={math} fontSize={60} />
      </FontDataContext.Provider>,
    ).toMatchSVGSnapshot();
  });

  test('a selected em space is highlighted (dynamic)', async () => {
    const fontData = await stixFontLoader();
    // U+2003 em space
    const math = row([glyph('a'), glyph('\u2003'), glyph('b')]);
    const selection = Editor.SelectionUtils.makeRangeSelection([], 1, [], 2);
    expect(
      <FontDataContext.Provider value={fontData}>
        <MathRenderer
          row={math}
          selection={selection}
          showCursor={true}
          fontSize={60}
          renderMode={Typesetter.RenderMode.Dynamic}
        />
      </FontDataContext.Provider>,
    ).toMatchSVGSnapshot();
  });
});
