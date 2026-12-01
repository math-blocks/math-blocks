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

import { FONTS, useFont } from '../shared/fonts';
import DemoPage, { Chevron } from '../shared/demo-page';
import pageStyles from '../shared/demo-page.module.css';

import { examples } from './examples';
import VariationAxes from './variation-axes';
import type { Location } from './variation-axes';
import styles from './editor-page.module.css';

const initialExample = 1;

// Controls

// Two or three options, one of them chosen, as a row of buttons.
function Segmented<T extends string | number>(props: {
  readonly label: string;
  readonly options: readonly { readonly value: T; readonly label: string }[];
  readonly value: T;
  readonly onChange: (value: T) => void;
}): React.ReactElement {
  const id = React.useId();
  return (
    <div className={styles.field}>
      <span id={id} className={styles.label}>
        {props.label}
      </span>
      <div role="group" aria-labelledby={id} className={pageStyles.segmented}>
        {props.options.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={option.value === props.value}
            onClick={() => props.onChange(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

const Slider: React.FunctionComponent<{
  readonly id: string;
  readonly label: string;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly value: number;
  readonly valueLabel: string;
  readonly ends: readonly string[];
  readonly onChange: (value: number) => void;
}> = (props) => (
  <div className={styles.field}>
    <div className={styles.fieldHeader}>
      <label htmlFor={props.id} className={styles.label}>
        {props.label}
      </label>
      <output htmlFor={props.id} className={styles.value}>
        {props.valueLabel}
      </output>
    </div>
    <input
      id={props.id}
      type="range"
      className={styles.range}
      min={props.min}
      max={props.max}
      step={props.step}
      value={props.value}
      onChange={(e) => props.onChange(Number(e.target.value))}
    />
    <div className={styles.rangeEnds}>
      {props.ends.map((end) => (
        <span key={end}>{end}</span>
      ))}
    </div>
  </div>
);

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
      <DemoPage
        title="Editor"
        links={[
          { to: '/math-fields', label: 'Math fields' },
          { to: '/math-renderer', label: 'Math renderer' },
        ]}
      >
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
                  row={math}
                  radicalDegreeAlgorithm={radicalDegreeAlgorithm}
                  showHitboxes={showHitboxes}
                  inline={inline}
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
                <div className={styles.field}>
                  <label htmlFor="typeface" className={styles.label}>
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
                    <span id="hitboxes-label" className={styles.label}>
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
