import * as React from 'react';

import {
  MathEditor,
  MathKeypad,
  FontDataContext,
  getShortcuts,
} from '@math-blocks/react';
import * as Editor from '@math-blocks/editor';
import { RadicalDegreeAlgorithm } from '@math-blocks/typesetter';
import type { Font } from '@math-blocks/opentype';

import { HStack, VStack } from '../shared/layout';
import { FONTS, useFont } from '../shared/fonts';
import FontAxes from '../shared/font-axes';
import type { Location } from '../shared/font-axes';

import FormattingPalette from '../shared/formatting-palette';
import { examples } from './examples';

const initialExample = 1;

// Lists the editor's keyboard shortcuts, as an app's help screen could.
const ShortcutList: React.FunctionComponent = () => (
  <details style={{ fontFamily: 'sans-serif' }}>
    <summary>Keyboard shortcuts</summary>
    <table>
      <tbody>
        {getShortcuts().map((shortcut) => (
          <tr key={shortcut.command}>
            <td style={{ paddingRight: 16 }}>{shortcut.description}</td>
            <td>
              {shortcut.labels.map((label, index) => (
                <React.Fragment key={label}>
                  {index > 0 && ' or '}
                  <kbd>{label}</kbd>
                </React.Fragment>
              ))}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  </details>
);

const EditorPage: React.FunctionComponent = () => {
  const [fontIndex, setFontIndex] = React.useState<number>(0);
  // Only the selected font is loaded.
  const fontData = useFont(FONTS[fontIndex].folder);

  const [math, setMath] = React.useState<Editor.types.CharRow>(
    examples[initialExample],
  );

  const [radicalDegreeAlgorithm, setRadicalDegreeAlgorithm] =
    React.useState<RadicalDegreeAlgorithm>(RadicalDegreeAlgorithm.OpenType);

  const [showHitboxes, setShowHitboxes] = React.useState<boolean>(false);
  const [inline, setInline] = React.useState<boolean>(false);
  // The width of the stroke around each glyph's outline, as a fraction of the
  // em. 0 turns it off.
  const [glyphStrokeWidth, setGlyphStrokeWidth] = React.useState<number>(0);
  const [fontSize, setFontSize] = React.useState<number>(64);
  // Where the selected variable font is drawn, once the axis sliders have
  // moved. It's kept with the font it's for, so that picking another font
  // starts that one at its Regular instance. Until then, and after Reset, the
  // editor gets no fontVariations and draws the font where it's drawn by
  // default.
  const [axes, setAxes] = React.useState<{
    readonly font: Font;
    readonly location: Location;
  } | null>(null);

  if (!fontData) {
    return null;
  }

  const fontVariations =
    axes?.font === fontData.font ? axes.location : undefined;

  // TODO:
  // - render glyphs using <path> and <text> side by side to compare their size
  // - fix radical and index positioning

  return (
    <FontDataContext.Provider value={fontData}>
      <HStack>
        <VStack>
          <FormattingPalette />
          {/* <EditingPanel /> */}
          <div style={{ height: 8 }} />
          <MathKeypad />
        </VStack>
        <VStack>
          <MathEditor
            fontSize={fontSize}
            readonly={false}
            row={math}
            radicalDegreeAlgorithm={radicalDegreeAlgorithm}
            showHitboxes={showHitboxes}
            inline={inline}
            glyphStrokeWidth={glyphStrokeWidth}
            fontVariations={fontVariations}
            // So that CSS font-variation-settings can be tried out here,
            // e.g. from the browser's devtools, for axes the sliders haven't
            // set.
            cssFontSettings="observe"
            style={{ marginTop: 8 }}
          />
          <br />
          <br />
          <VStack style={{ gap: 4 }}>
            <HStack>
              <span style={{ fontFamily: 'sans-serif', paddingRight: 8 }}>
                Example:{' '}
              </span>
              <select
                onChange={(e) => {
                  const index = parseInt(e.target.value);
                  setMath(examples[index]);
                }}
                defaultValue={initialExample}
              >
                <option value={0}>Simple Equation</option>
                <option value={1}>Quadratic Equation</option>
                <option value={2}>Adding Fractions</option>
                <option value={3}>All Node Types</option>
                <option value={4}>Tall Delimiters</option>
                <option value={5}>Nested Fractions</option>
                <option value={6}>Matrix</option>
                <option value={7}>Superscripts & Subscripts</option>
                <option value={8}>Integral</option>
                <option value={9}>Accents</option>
                <option value={10}>Glyph Assemblies</option>
              </select>
            </HStack>
            <HStack>
              <span
                style={{
                  fontFamily: 'sans-serif',
                  paddingRight: 8,
                }}
              >
                Font:{' '}
              </span>
              <select
                onChange={(e) => setFontIndex(parseInt(e.target.value))}
                defaultValue={fontIndex}
              >
                {FONTS.map((font, index) => (
                  <option key={font.folder} value={index}>
                    {font.name}
                  </option>
                ))}
              </select>
            </HStack>
            <FontAxes
              font={fontData.font}
              location={fontVariations ?? fontData.font.location}
              onChange={(location) =>
                setAxes({ font: fontData.font, location })
              }
              onReset={() => setAxes(null)}
            />
            <HStack>
              <span
                style={{
                  fontFamily: 'sans-serif',
                  paddingRight: 8,
                }}
              >
                Radical Degree Algorithm:{' '}
              </span>
              <select
                onChange={(e) =>
                  setRadicalDegreeAlgorithm(parseInt(e.target.value))
                }
                defaultValue={RadicalDegreeAlgorithm.OpenType}
              >
                <option value={RadicalDegreeAlgorithm.OpenType}>
                  OpenType
                </option>
                <option value={RadicalDegreeAlgorithm.MathML}>
                  MathML/Word
                </option>
              </select>
            </HStack>
            <HStack>
              <span
                style={{
                  fontFamily: 'sans-serif',
                  paddingRight: 8,
                }}
              >
                Font Size:{' '}
              </span>
              <select
                onChange={(e) => setFontSize(parseInt(e.target.value))}
                value={fontSize}
              >
                {[16, 21, 24, 32, 48, 64].map((size) => (
                  <option key={size} value={size}>
                    {size}px
                  </option>
                ))}
              </select>
            </HStack>
            <HStack>
              <span
                style={{
                  fontFamily: 'sans-serif',
                  paddingRight: 8,
                }}
              >
                Glyph Stroke:{' '}
              </span>
              <select
                onChange={(e) =>
                  setGlyphStrokeWidth(parseFloat(e.target.value))
                }
                value={glyphStrokeWidth}
              >
                <option value={0}>Off</option>
                <option value={0.01}>0.01 em</option>
                <option value={0.015}>0.015 em</option>
                <option value={0.02}>0.02 em</option>
                <option value={0.03}>0.03 em</option>
              </select>
            </HStack>
            <HStack>
              <span
                style={{
                  fontFamily: 'sans-serif',
                  paddingRight: 8,
                }}
              >
                Show Hitboxes
              </span>
              <input
                type="checkbox"
                onChange={(e) => setShowHitboxes(e.target.checked)}
              ></input>
            </HStack>
            <HStack>
              <span
                style={{
                  fontFamily: 'sans-serif',
                  paddingRight: 8,
                }}
              >
                Inline
              </span>
              <input
                type="checkbox"
                checked={inline}
                onChange={(e) => setInline(e.target.checked)}
              ></input>
            </HStack>
            <ShortcutList />
          </VStack>
        </VStack>
      </HStack>
    </FontDataContext.Provider>
  );
};

export default EditorPage;
