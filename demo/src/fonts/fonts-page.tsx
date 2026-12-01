import * as React from 'react';

import { FontDataContext, MathRenderer } from '@math-blocks/react';
import { builders as b } from '@math-blocks/editor';
import type { types } from '@math-blocks/editor';
import { glyphGroups } from '@math-blocks/opentype';
import {
  MathStyle,
  RadicalDegreeAlgorithm,
  RenderMode,
} from '@math-blocks/typesetter';

import DemoPage from '../components/demo-page';
import Segmented from '../components/segmented';
import Slider from '../components/slider';
import pageStyles from '../components/demo-page.module.css';
import { FONTS, useFont } from '../shared/fonts';
import type { FontFolder } from '../shared/fonts';
import {
  baselSum,
  chars,
  eulersIdentity,
  quadraticFormula,
} from '../shared/sample-math';

import styles from './fonts-page.module.css';

// What the gallery says about each font, beyond its name and licence.
const ABOUT: Record<
  FontFolder,
  { readonly note: string; readonly style: string }
> = {
  'stix-two-math': {
    note: 'The default. Broad coverage, Times-like.',
    style: 'Transitional serif',
  },
  'latin-modern-math': {
    note: 'The look of TeX’s Computer Modern.',
    style: 'Modern serif, light',
  },
  'tex-gyre-bonum-math': {
    note: 'Based on URW Bookman.',
    style: 'Bookman, sturdy',
  },
  'tex-gyre-pagella-math': {
    note: 'Based on URW Palladio.',
    style: 'Palatino-like',
  },
  'tex-gyre-schola-math': {
    note: 'Based on URW Century Schoolbook.',
    style: 'Schoolbook, wide',
  },
  'tex-gyre-termes-math': {
    note: 'Based on URW Nimbus Roman.',
    style: 'Times-like',
  },
  'pennstander-math': {
    note: 'A rounded sans with three axes.',
    style: 'Sans, variable',
  },
};

type Specimen = 'formula' | 'glyphs' | 'sentence';

// Renders its children with the font in `folder`, once it has loaded.
const WithFont: React.FunctionComponent<{
  readonly folder: FontFolder;
  readonly children: (variable: boolean) => React.ReactNode;
}> = ({ folder, children }) => {
  const fontData = useFont(folder);
  if (!fontData) {
    return <span className={styles.loading}>Loading…</span>;
  }
  return (
    <FontDataContext.Provider value={fontData}>
      {children(fontData.font.variationAxes.length > 0)}
    </FontDataContext.Provider>
  );
};

const GLYPHS = b.row(chars('abcxyzαβγθπω∑∫∂∇∞≤≠∈'));

const epsilon = (): types.CharRow => b.row(chars('ε>0'));
const limit = (): types.CharRow =>
  b.row([
    b.delimited(chars('f(x)−L'), b.char('|'), b.char('|')),
    ...chars('<ε'),
  ]);

const Text: React.FunctionComponent<{ readonly row: types.CharRow }> = ({
  row,
}) => <MathRenderer row={row} fontSize={17} mathStyle={MathStyle.Text} />;

const Gallery: React.FunctionComponent = () => {
  const [specimen, setSpecimen] = React.useState<Specimen>('formula');
  return (
    <section className={styles.section} aria-labelledby="gallery-title">
      <div className={styles.galleryHeader}>
        <h3 id="gallery-title" className={styles.galleryTitle}>
          The fonts
        </h3>
        <Segmented
          label="Specimen"
          value={specimen}
          onChange={setSpecimen}
          options={[
            { value: 'formula', label: 'Formula' },
            { value: 'glyphs', label: 'Glyphs' },
            { value: 'sentence', label: 'Sentence' },
          ]}
        />
      </div>
      <div className={styles.gallery}>
        {FONTS.map((font) => (
          <article
            key={font.folder}
            className={`${pageStyles.card} ${styles.fontCard}`}
          >
            <WithFont folder={font.folder}>
              {(variable) => (
                <>
                  <div className={styles.fontHeader}>
                    <div className={styles.fontName}>
                      <h4>{font.name}</h4>
                      <span>{ABOUT[font.folder].note}</span>
                    </div>
                    {variable && <span className={styles.badge}>Variable</span>}
                  </div>
                  <div className={styles.specimen}>
                    {specimen === 'formula' && (
                      <MathRenderer
                        row={quadraticFormula()}
                        fontSize={26}
                        mathStyle={MathStyle.Display}
                      />
                    )}
                    {specimen === 'glyphs' && (
                      <MathRenderer
                        row={GLYPHS}
                        fontSize={20}
                        mathStyle={MathStyle.Display}
                      />
                    )}
                    {specimen === 'sentence' && (
                      <p className={styles.sentence}>
                        For every <Text row={epsilon()} /> there is a δ with{' '}
                        <Text row={limit()} /> near{' '}
                        <Text row={b.row(chars('a'))} />.
                      </p>
                    )}
                  </div>
                  <div className={styles.tags}>
                    <span>{font.license}</span>
                    <span>{ABOUT[font.folder].style}</span>
                  </div>
                </>
              )}
            </WithFont>
          </article>
        ))}
        <article
          className={`${pageStyles.card} ${styles.fontCard} ${styles.compare}`}
        >
          <div className={styles.fontName}>
            <h4>Side by side</h4>
            <span>
              The same math at the same size: x-heights, weights and widths
              differ.
            </span>
          </div>
          <div className={styles.compareRows}>
            {FONTS.map((font) => (
              <div key={font.folder} className={styles.compareRow}>
                <span>{font.name.replace(' Math', '')}</span>
                <WithFont folder={font.folder}>
                  {() => (
                    <MathRenderer
                      row={eulersIdentity()}
                      fontSize={18}
                      mathStyle={MathStyle.Text}
                    />
                  )}
                </WithFont>
              </div>
            ))}
          </div>
        </article>
      </div>
    </section>
  );
};

// A feature: its explanation on the left, its examples on the right.
const Feature: React.FunctionComponent<{
  readonly id: string;
  readonly kicker: string;
  readonly title: string;
  readonly code?: string;
  readonly children: React.ReactNode;
  readonly description: React.ReactNode;
}> = ({ id, kicker, title, code, description, children }) => (
  <section className={styles.feature} aria-labelledby={id}>
    <div className={styles.featureText}>
      <span className={styles.kicker}>{kicker}</span>
      <h3 id={id} className={styles.featureTitle}>
        {title}
      </h3>
      <p>{description}</p>
      {code && <code className={styles.code}>{code}</code>}
    </div>
    <div className={`${pageStyles.card} ${styles.featureCard}`}>{children}</div>
  </section>
);

// A rendered example with a caption under it.
const Example: React.FunctionComponent<{
  readonly caption: React.ReactNode;
  readonly children: React.ReactNode;
}> = ({ caption, children }) => (
  <figure className={styles.example}>
    <div className={styles.exampleMath}>{children}</div>
    <figcaption>{caption}</figcaption>
  </figure>
);

const parens = (inner: types.CharNode[]): types.CharRow =>
  b.row([b.delimited(inner, b.char('('), b.char(')'))]);
const brackets = (inner: types.CharNode[]): types.CharRow =>
  b.row([b.delimited(inner, b.char('['), b.char(']'))]);

// Fractions nested `depth` deep: 1/2, (1/2)/3, ((1/2)/3)/4, …
const nested = (depth: number): types.CharNode[] => {
  let node: types.CharNode[] = chars('1');
  for (let i = 2; i < depth + 2; i++) {
    node = [b.frac(node, chars(String(i)))];
  }
  return node;
};

// A column of `rows` cells, tall enough to need an assembled delimiter.
const column = (rows: number): types.CharNode[] => [
  b.matrix(
    Array.from({ length: rows }, (_, i) =>
      b.row(chars(String.fromCharCode(97 + i))),
    ),
    1,
    rows,
  ),
];

const radical = (inner: types.CharNode[]): types.CharRow =>
  b.row([b.root(null, inner)]);

const Display = (props: {
  readonly row: types.CharRow;
  readonly fontSize?: number;
}): React.ReactElement => (
  <MathRenderer
    row={props.row}
    fontSize={props.fontSize ?? 30}
    mathStyle={MathStyle.Display}
  />
);

// Pennstander Math's instances to compare, and its axes' Regular values.
const WEIGHTS: readonly {
  readonly label: string;
  readonly location: Readonly<Record<string, number>>;
}[] = [
  { label: 'Thin · wght 100', location: { wght: 100 } },
  { label: 'Regular · wght 400', location: { wght: 400 } },
  { label: 'Bold · wght 700', location: { wght: 700 } },
  { label: 'Black · wght 900, MWGT 100', location: { wght: 900, MWGT: 100 } },
];

const VariableFont: React.FunctionComponent = () => {
  const [slant, setSlant] = React.useState(-7.5);
  const fraction = b.row([...chars('x='), b.frac(chars('a+b'), chars('2'))]);
  const quadratic = b.row([
    ...chars('f(x)=ax'),
    b.subsup(undefined, chars('2')),
    ...chars('+bx+c'),
  ]);
  return (
    <WithFont folder="pennstander-math">
      {() => (
        <div className={styles.stack}>
          <div className={styles.examples}>
            {WEIGHTS.map((weight) => (
              <Example key={weight.label} caption={weight.label}>
                <MathRenderer
                  row={fraction}
                  fontSize={28}
                  mathStyle={MathStyle.Display}
                  fontVariations={weight.location}
                />
              </Example>
            ))}
          </div>
          <div className={styles.divider} />
          <Slider
            id="math-slant"
            label="Math slant (MLNT)"
            min={-15}
            max={0}
            step={0.5}
            value={slant}
            valueLabel={String(slant)}
            ends={['-15', '0']}
            onChange={setSlant}
          />
          <div className={styles.centered}>
            <MathRenderer
              row={quadratic}
              fontSize={34}
              mathStyle={MathStyle.Display}
              fontVariations={{ wght: 400, MLNT: slant }}
            />
          </div>
        </div>
      )}
    </WithFont>
  );
};

// The renderer reports characters its font can't draw.
const MissingGlyph: React.FunctionComponent = () => {
  const [missing, setMissing] = React.useState<readonly string[]>([]);
  return (
    <Example
      caption={
        <>
          A character no group has draws as a placeholder on the math axis;{' '}
          <code>onMissingGlyph</code> reported{' '}
          {missing.length > 0 ? missing.join(', ') : 'nothing yet'}.
        </>
      }
    >
      <MathRenderer
        row={b.row(chars('x∈\u{1F642}'))}
        fontSize={30}
        mathStyle={MathStyle.Display}
        onMissingGlyph={(char) =>
          setMissing((list) => (list.includes(char) ? list : [...list, char]))
        }
      />
    </Example>
  );
};

const Features: React.FunctionComponent = () => (
  <WithFont folder="stix-two-math">
    {() => (
      <>
        <Feature
          id="feature-style"
          kicker="Math style"
          title="Display and text"
          code="mathStyle={Display} · mathStyle={Text}"
          description="Display style is for math on its own line: big operators use their larger variant, limits sit above and below, and fractions use the display gaps. Text style keeps math within a line of prose: limits move beside the operator and fractions shrink."
        >
          <div className={styles.examples}>
            <Example caption="Display">
              <Display row={baselSum()} />
            </Example>
            <Example caption="Text, inside a sentence">
              <p className={styles.prose}>
                The Basel sum{' '}
                <MathRenderer
                  row={baselSum()}
                  fontSize={18}
                  mathStyle={MathStyle.Text}
                />{' '}
                sits in the line without pushing the lines apart.
              </p>
            </Example>
          </div>
        </Feature>

        <Feature
          id="feature-stretchy"
          kicker="Stretchy glyphs"
          title="Size variants and assemblies"
          description="Brackets and radical signs grow with their contents. The font offers a few pre-drawn size variants; past the largest, the glyph is built from the parts in the font's glyph assembly: hooks at each end and an extender repeated between them, overlapping at each joint as the font asks."
        >
          <div className={styles.examples}>
            <Example caption="Base glyph">
              <Display row={parens(chars('x'))} />
            </Example>
            <Example caption="A size variant">
              <Display row={parens(nested(1))} />
            </Example>
            <Example caption="A larger variant">
              <Display row={parens(nested(2))} />
            </Example>
            <Example caption="Taller than any variant: assembled from parts">
              <Display row={parens(column(7))} />
            </Example>
          </div>
        </Feature>

        <Feature
          id="feature-interpolation"
          kicker="Delimiter and surd interpolation"
          title="Any height, not just the variants'"
          description="Between two size variants, a bracket or surd is blended from both, so that it fits its contents instead of jumping to the next taller variant. Variants are only blended when their outlines correspond point for point. When they don't, as with Latin Modern Math's surds, the next variant tall enough is used, tall enough to cover the radical's gap and rule too."
        >
          <div className={styles.stack}>
            <div className={styles.examples}>
              {[0, 1, 2, 3].map((depth) => (
                <Example key={depth} caption={`${depth} nested`}>
                  <Display
                    row={brackets(depth === 0 ? chars('x') : nested(depth))}
                    fontSize={26}
                  />
                </Example>
              ))}
            </div>
            <div className={styles.divider} />
            <div className={styles.examples}>
              <Example caption="STIX Two Math: blended to fit">
                <Display row={radical(nested(1))} fontSize={26} />
              </Example>
              <Example caption="Latin Modern Math: the next variant up">
                <WithFont folder="latin-modern-math">
                  {() => <Display row={radical(nested(1))} fontSize={26} />}
                </WithFont>
              </Example>
            </div>
          </div>
        </Feature>

        <Feature
          id="feature-rows"
          kicker="Editing"
          title="Constant-height rows"
          code="renderMode={Dynamic}"
          description="While editing, every row is at least as tall and as deep as the cursor, so typing a letter with an ascender or a descender doesn't make the math, or the page around it, jump. Rendered math, in static mode, keeps its tight bounds. The dashed boxes are each letter's bounds, on a shared baseline."
        >
          <div className={styles.rows}>
            {[RenderMode.Static, RenderMode.Dynamic].map((mode) => (
              <div key={mode} className={styles.rowsRow}>
                <span className={styles.rowsLabel}>
                  {mode === RenderMode.Static ? 'Static' : 'Editing'}
                </span>
                {/* On one line, so the three share a baseline. */}
                <div className={styles.line}>
                  {['a', 'b', 'g'].map((letter) => (
                    <span key={letter} className={styles.bounds}>
                      <MathRenderer
                        row={b.row(chars(letter))}
                        fontSize={56}
                        renderMode={mode}
                      />
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </Feature>

        <Feature
          id="feature-variable"
          kicker="Variable fonts"
          title="Weight, math weight and slant"
          code="fontVariations · CSS font-variation-settings"
          description="Pennstander Math has three axes: weight (wght), math weight (MWGT) and math slant (MLNT). At any location, the typesetter varies the MATH table too, such as rule thickness, gaps and script shifts, and measures glyphs as they're drawn there, so bars and stretched delimiters keep up with the weight."
        >
          <VariableFont />
        </Feature>

        <Feature
          id="feature-tuning"
          kicker="Fine tuning"
          title="Glyph stroke and root degrees"
          code="glyphStrokeWidth · radicalDegreeAlgorithm"
          description="A glyph stroke thickens thin fonts such as Latin Modern Math for screens and projectors; the layout makes room for it, and bars and rules thicken to match. A root's degree follows TeX's placement by default, or MathML Core's, and is always kept clear of the surd."
        >
          <div className={styles.stack}>
            <WithFont folder="latin-modern-math">
              {() => (
                <div className={styles.examples}>
                  {[0, 0.02, 0.05].map((stroke) => (
                    <Example
                      key={stroke}
                      caption={stroke === 0 ? 'No stroke' : `${stroke} em`}
                    >
                      <MathRenderer
                        row={b.row([b.frac(chars('∂u'), chars('∂x'))])}
                        fontSize={34}
                        mathStyle={MathStyle.Display}
                        glyphStrokeWidth={stroke}
                      />
                    </Example>
                  ))}
                </div>
              )}
            </WithFont>
            <div className={styles.divider} />
            <div className={styles.examples}>
              {[
                {
                  algorithm: RadicalDegreeAlgorithm.OpenType,
                  label: 'OpenType (TeX)',
                },
                {
                  algorithm: RadicalDegreeAlgorithm.MathML,
                  label: 'MathML Core',
                },
              ].map(({ algorithm, label }) => (
                <Example key={label} caption={label}>
                  <MathRenderer
                    row={b.row([b.root(chars('3'), chars('x'))])}
                    fontSize={34}
                    mathStyle={MathStyle.Display}
                    radicalDegreeAlgorithm={algorithm}
                  />
                </Example>
              ))}
            </div>
          </div>
        </Feature>

        <Feature
          id="feature-loading"
          kicker="Loading"
          title="Subsets, loaded on demand"
          code="loadFontSubsets · onMissingGlyph"
          description="Each font is split into glyph groups, so a page can load the base group first and the rest only when its math needs them. Until a group arrives, its characters draw as a placeholder centred on the math axis, and onMissingGlyph says which group to load."
        >
          <div className={styles.stack}>
            <div className={styles.chips}>
              {glyphGroups.map((group) => (
                <span key={group.name} className={styles.chip}>
                  {group.name}
                </span>
              ))}
            </div>
            <MissingGlyph />
          </div>
        </Feature>

        <Feature
          id="feature-quadratic"
          kicker="Putting it together"
          title="One formula, every feature"
          description="The quadratic formula in display style: a fraction, a radical blended to its radicand, a superscript and the font's spacing for each operator."
        >
          <div className={styles.centered}>
            <Display row={quadraticFormula()} fontSize={40} />
          </div>
        </Feature>
      </>
    )}
  </WithFont>
);

const FontsPage: React.FunctionComponent = () => (
  <DemoPage
    title="Fonts"
    links={[
      { to: '/editor', label: 'Editor' },
      { to: '/math-fields', label: 'Math fields' },
      { to: '/math-renderer', label: 'Math renderer' },
    ]}
  >
    <main className={styles.main}>
      <div className={styles.intro}>
        <h2 className={styles.heading}>Fonts and typography</h2>
        <p className={styles.lede}>
          Seven OpenType math fonts ship with <code>@math-blocks/fonts</code>.
          Each is split into glyph-group subsets that load only when the math
          needs them. The typesetter reads each font’s <code>MATH</code> table
          for its spacing, script sizes, size variants and glyph assemblies, so
          the same math is laid out the way each font’s designers intended.
        </p>
      </div>
      <Gallery />
      <Features />
    </main>
  </DemoPage>
);

export default FontsPage;
