import * as React from 'react';

import {
  MathEditor,
  MathKeypad,
  FontDataContext,
  getShortcuts,
} from '@math-blocks/react';
import * as Editor from '@math-blocks/editor';
import { RadicalDegreeAlgorithm, RenderMode } from '@math-blocks/typesetter';
import type { Font } from '@math-blocks/opentype';
import type { EmptyRowPlaceholders } from '@math-blocks/react';

import { FONTS, useFont } from '../shared/fonts';
import Chevron from '../components/chevron';
import DemoPage from '../components/demo-page';
import pageStyles from '../components/demo-page.module.css';
import Segmented from '../components/segmented';
import Slider from '../components/slider';
import controls from '../components/controls.module.css';

import { examples } from './examples';
import VariationAxes from './variation-axes';
import type { Location } from './variation-axes';
import styles from './editor-page.module.css';

const initialExample = 1;

// Lists the editor's keyboard shortcuts, as an app's help screen could.
const ShortcutList: React.FunctionComponent = () => (
  <details className={`${styles.card} ${styles.shortcuts}`}>
    <summary>Keyboard shortcuts</summary>
    <dl className={styles.shortcutList}>
      {getShortcuts().map((shortcut) => (
        <React.Fragment key={shortcut.command}>
          <dt>{shortcut.description}</dt>
          <dd>
            {shortcut.labels.map((label, index) => (
              <React.Fragment key={label}>
                {index > 0 && ' or '}
                <kbd>{label}</kbd>
              </React.Fragment>
            ))}
          </dd>
        </React.Fragment>
      ))}
    </dl>
  </details>
);

// The glyph stroke, as a fraction of the em, as the settings show it.
const strokeLabel = (stroke: number): string =>
  stroke === 0 ? 'Off' : `${Number(stroke.toFixed(4))} em`;

const EditorPage: React.FunctionComponent = () => {
  const [fontIndex, setFontIndex] = React.useState<number>(0);
  // Only the selected font is loaded.
  const fontData = useFont(FONTS[fontIndex].folder);

  const [exampleIndex, setExampleIndex] =
    React.useState<number>(initialExample);
  const [math, setMath] = React.useState<Editor.types.CharRow>(
    examples[initialExample].row,
  );
  const showExample = (index: number): void => {
    setExampleIndex(index);
    setMath(examples[index].row);
  };

  const [radicalDegreeAlgorithm, setRadicalDegreeAlgorithm] =
    React.useState<RadicalDegreeAlgorithm>(RadicalDegreeAlgorithm.OpenType);
  const [showHitboxes, setShowHitboxes] = React.useState<boolean>(false);
  const [inline, setInline] = React.useState<boolean>(false);
  const [renderMode, setRenderMode] = React.useState<RenderMode>(
    RenderMode.Dynamic,
  );
  // How MathEditor draws empty rows. It starts on 'solid', MathEditor's
  // default.
  const [emptyRowPlaceholders, setEmptyRowPlaceholders] =
    React.useState<EmptyRowPlaceholders>('solid');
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

  const font = fontData.font;
  const fontVariations = axes?.font === font ? axes.location : undefined;
  const location = fontVariations ?? font.location;
  const instance = font.namedInstances.find((named) =>
    font.variationAxes.every(
      (axis) => named.location[axis.tag] === location[axis.tag],
    ),
  );

  return (
    <FontDataContext.Provider value={fontData}>
      <DemoPage title="Editor playground">
        <div className={styles.body}>
          <div className={styles.left}>
            <div className={`${styles.card} ${styles.exampleCard}`}>
              <label htmlFor="example" className={styles.cardLabel}>
                Example
              </label>
              <div className={styles.exampleRow}>
                <button
                  type="button"
                  className={styles.iconButton}
                  aria-label="Previous example"
                  disabled={exampleIndex === 0}
                  onClick={() => showExample(exampleIndex - 1)}
                >
                  <Chevron direction="left" />
                </button>
                <select
                  id="example"
                  className={styles.select}
                  value={exampleIndex}
                  onChange={(e) => showExample(parseInt(e.target.value))}
                >
                  {examples.map((example, index) => (
                    <option key={example.name} value={index}>
                      {example.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className={styles.iconButton}
                  aria-label="Next example"
                  disabled={exampleIndex === examples.length - 1}
                  onClick={() => showExample(exampleIndex + 1)}
                >
                  <Chevron direction="right" />
                </button>
              </div>
            </div>
            <MathKeypad />
            <ShortcutList />
          </div>

          <main className={styles.stage}>
            <div className={styles.stageCard}>
              <div className={styles.status}>
                <span className={styles.statusTitle}>
                  {examples[exampleIndex].name}
                </span>
                <span className={pageStyles.spacer} />
                <span>
                  {FONTS[fontIndex].name}
                  {/* A font with no named instances has no name to show. */}
                  {font.namedInstances.length > 0 &&
                    ` ${instance?.name ?? 'Custom'}`}
                </span>
                <span aria-hidden="true">·</span>
                <span>{fontSize} px</span>
                {renderMode === RenderMode.Static && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>static</span>
                  </>
                )}
                {glyphStrokeWidth > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>stroke {strokeLabel(glyphStrokeWidth)}</span>
                  </>
                )}
              </div>
              <div className={styles.editorArea}>
                <MathEditor
                  className={styles.editor}
                  fontSize={fontSize}
                  readonly={false}
                  math={math}
                  radicalDegreeAlgorithm={radicalDegreeAlgorithm}
                  showHitboxes={showHitboxes}
                  inline={inline}
                  renderMode={renderMode}
                  emptyRowPlaceholders={emptyRowPlaceholders}
                  glyphStrokeWidth={glyphStrokeWidth}
                  fontVariations={fontVariations}
                  // So that CSS font-variation-settings can be tried out
                  // here, e.g. from the browser's devtools, for axes the
                  // sliders haven't set.
                  cssFontSettings="observe"
                />
              </div>
            </div>
          </main>

          <aside className={styles.settings} aria-labelledby="settings-title">
            <div className={styles.settingsHeader}>
              <h2 id="settings-title" className={styles.settingsTitle}>
                Settings
              </h2>
            </div>
            <div className={styles.settingsBody}>
              <section className={styles.section}>
                <h3 className={styles.sectionTitle}>Font</h3>
                <div className={controls.field}>
                  <label htmlFor="typeface" className={controls.label}>
                    Typeface
                  </label>
                  <select
                    id="typeface"
                    className={styles.select}
                    value={fontIndex}
                    onChange={(e) => setFontIndex(parseInt(e.target.value))}
                  >
                    {FONTS.map((option, index) => (
                      <option key={option.folder} value={index}>
                        {option.name}
                      </option>
                    ))}
                  </select>
                </div>
                <Slider
                  id="font-size"
                  label="Size"
                  min={12}
                  max={128}
                  step={1}
                  value={fontSize}
                  valueLabel={`${fontSize} px`}
                  ends={['12', '128']}
                  onChange={setFontSize}
                />
                <VariationAxes
                  font={font}
                  location={location}
                  onChange={(next) => setAxes({ font, location: next })}
                  onReset={() => setAxes(null)}
                />
              </section>

              <section className={styles.section}>
                <h3 className={styles.sectionTitle}>Rendering</h3>
                <Slider
                  id="glyph-stroke"
                  label="Glyph stroke"
                  min={0}
                  max={0.1}
                  step={0.0025}
                  value={glyphStrokeWidth}
                  valueLabel={strokeLabel(glyphStrokeWidth)}
                  ends={['Off', '0.05 em', '0.1 em']}
                  onChange={setGlyphStrokeWidth}
                />
                <Segmented
                  label="Radical degree"
                  value={radicalDegreeAlgorithm}
                  onChange={setRadicalDegreeAlgorithm}
                  options={[
                    {
                      value: RadicalDegreeAlgorithm.OpenType,
                      label: 'OpenType',
                    },
                    {
                      value: RadicalDegreeAlgorithm.MathML,
                      label: 'MathML / Word',
                    },
                  ]}
                />
                <Segmented
                  label="Render mode"
                  value={renderMode}
                  onChange={setRenderMode}
                  options={[
                    { value: RenderMode.Dynamic, label: 'Dynamic' },
                    { value: RenderMode.Static, label: 'Static' },
                  ]}
                />
                <Segmented
                  label="Empty rows"
                  value={emptyRowPlaceholders}
                  onChange={setEmptyRowPlaceholders}
                  options={[
                    { value: 'solid', label: 'Solid' },
                    { value: 'dashed', label: 'Dashed' },
                    { value: 'none', label: 'None' },
                  ]}
                />
                <Segmented
                  label="Layout"
                  value={inline ? 'inline' : 'display'}
                  onChange={(value) => setInline(value === 'inline')}
                  options={[
                    { value: 'display', label: 'Display' },
                    { value: 'inline', label: 'Inline' },
                  ]}
                />
              </section>

              <section className={styles.section}>
                <h3 className={styles.sectionTitle}>Debug</h3>
                <div className={styles.switchRow}>
                  <div className={styles.switchText}>
                    <span id="hitboxes-label" className={controls.label}>
                      Show hitboxes
                    </span>
                    <span className={styles.description}>
                      Outline each glyph and group
                    </span>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={showHitboxes}
                    aria-labelledby="hitboxes-label"
                    className={styles.switch}
                    onClick={() => setShowHitboxes(!showHitboxes)}
                  >
                    <span />
                  </button>
                </div>
              </section>
            </div>
          </aside>
        </div>
      </DemoPage>
    </FontDataContext.Provider>
  );
};

export default EditorPage;
