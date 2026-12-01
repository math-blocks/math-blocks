import * as React from 'react';
import { Link } from 'react-router-dom';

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

import { examples } from './examples';
import VariationAxes from './variation-axes';
import type { Location } from './variation-axes';
import styles from './editor-page.module.css';

// The name of each example in `examples`, in the same order.
const EXAMPLE_NAMES = [
  'Simple Equation',
  'Quadratic Equation',
  'Adding Fractions',
  'All Node Types',
  'Tall Delimiters',
  'Nested Fractions',
  'Matrix',
  'Superscripts & Subscripts',
  'Integral',
  'Accents',
  'Glyph Assemblies',
];

const initialExample = 1;

// Theme

type Theme = 'system' | 'light' | 'dark';

const THEME_KEY = 'math-blocks-editor-demo-theme';

const readTheme = (): Theme => {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'light' || saved === 'dark' || saved === 'system') {
      return saved;
    }
  } catch {
    // Storage can be unavailable, e.g. in a private window.
  }
  return 'system';
};

// Whether the system asks for dark mode, kept up to date as it changes.
const useSystemDark = (): boolean => {
  const query = '(prefers-color-scheme: dark)';
  const [dark, setDark] = React.useState(
    () => typeof window !== 'undefined' && window.matchMedia?.(query).matches,
  );
  React.useEffect(() => {
    const media = window.matchMedia?.(query);
    if (!media) {
      return;
    }
    const onChange = (e: MediaQueryListEvent): void => setDark(e.matches);
    setDark(media.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);
  return dark;
};

const ThemeControl: React.FunctionComponent<{
  readonly theme: Theme;
  readonly systemDark: boolean;
  readonly onChange: (theme: Theme) => void;
}> = ({ theme, systemDark, onChange }) => {
  const systemLabel = `Match system (currently ${systemDark ? 'dark' : 'light'})`;
  return (
    <div
      role="group"
      aria-label="Theme"
      className={`${styles.segmented} ${styles.themeControl}`}
    >
      <button
        type="button"
        aria-label={systemLabel}
        title={systemLabel}
        aria-pressed={theme === 'system'}
        onClick={() => onChange('system')}
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect x="3" y="4" width="18" height="12" rx="2" />
          <path d="M8 20h8M12 16v4" />
        </svg>
      </button>
      <button
        type="button"
        aria-label="Light"
        title="Light"
        aria-pressed={theme === 'light'}
        onClick={() => onChange('light')}
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />
        </svg>
      </button>
      <button
        type="button"
        aria-label="Dark"
        title="Dark"
        aria-pressed={theme === 'dark'}
        onClick={() => onChange('dark')}
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" />
        </svg>
      </button>
    </div>
  );
};

// Controls

const Chevron: React.FunctionComponent<{
  readonly direction: 'left' | 'right';
}> = ({ direction }) => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d={direction === 'left' ? 'M15 6l-6 6 6 6' : 'M9 6l6 6-6 6'} />
  </svg>
);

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
      <div role="group" aria-labelledby={id} className={styles.segmented}>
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
    examples[initialExample],
  );
  const showExample = (index: number): void => {
    setExampleIndex(index);
    setMath(examples[index]);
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

  // The theme: the system's setting unless Light or Dark is picked, which is
  // remembered for next time.
  const [theme, setTheme] = React.useState<Theme>(readTheme);
  const systemDark = useSystemDark();
  const dark = theme === 'dark' || (theme === 'system' && systemDark);
  const changeTheme = (next: Theme): void => {
    setTheme(next);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      // Then it's only kept until the page reloads.
    }
  };
  // Lets the page's CSS reach <body>, and sets the color scheme of the whole
  // document, e.g. for scrollbars.
  React.useEffect(() => {
    const html = document.documentElement;
    html.setAttribute('data-editor-demo', '');
    html.style.colorScheme = dark ? 'dark' : 'light';
    document.body.style.background = dark ? '#141413' : '#f5f5f2';
    return () => {
      html.removeAttribute('data-editor-demo');
      html.style.colorScheme = '';
      document.body.style.background = '';
    };
  }, [dark]);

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
      <div className={styles.page} data-theme={dark ? 'dark' : 'light'}>
        <header className={styles.header}>
          <Link to="/" className={styles.back}>
            <Chevron direction="left" />
            All demos
          </Link>
          <div className={styles.headerRule} />
          <h1 className={styles.title}>Editor</h1>
          <div className={styles.spacer} />
          <ThemeControl
            theme={theme}
            systemDark={systemDark}
            onChange={changeTheme}
          />
        </header>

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
                  {EXAMPLE_NAMES.map((name, index) => (
                    <option key={name} value={index}>
                      {name}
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
                  {EXAMPLE_NAMES[exampleIndex]}
                </span>
                <span className={styles.spacer} />
                <span>
                  {FONTS[fontIndex].name}
                  {font.variationAxes.length > 0 &&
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
      </div>
    </FontDataContext.Provider>
  );
};

export default EditorPage;
