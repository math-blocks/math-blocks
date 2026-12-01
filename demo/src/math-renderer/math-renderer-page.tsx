import * as React from 'react';

import { FontDataContext, MathRenderer } from '@math-blocks/react';
import { builders as b } from '@math-blocks/editor';
import type { types } from '@math-blocks/editor';
import { MathStyle } from '@math-blocks/typesetter';

import { useFont } from '../shared/fonts';
import DemoPage from '../components/demo-page';
import pageStyles from '../components/demo-page.module.css';
import {
  baselSum,
  chars,
  eulersIdentity,
  parabolaArea,
  quadraticFormula,
  styled,
} from '../shared/sample-math';

import styles from './math-renderer-page.module.css';

// Inline math: text style, at the paragraph's size.
const Inline: React.FunctionComponent<{
  readonly row: types.CharRow;
  readonly fontSize?: number;
}> = ({ row, fontSize = 19 }) => (
  <MathRenderer row={row} fontSize={fontSize} mathStyle={MathStyle.Text} />
);

// A display equation, centered, with its number at the right.
const Equation: React.FunctionComponent<{
  readonly row: types.CharRow;
  readonly number: number;
}> = ({ row, number }) => (
  <div className={styles.equation}>
    <MathRenderer row={row} fontSize={28} mathStyle={MathStyle.Display} />
    <span className={styles.equationNumber}>({number})</span>
  </div>
);

// The steps of solving 2x + 6 = 10, with the operation on each step in color
// and the cancelled factor struck out.
// Bright enough to read on the light and the dark theme.
const BLUE = '#3b72e0';
const step1 = (): types.CharRow =>
  b.row([
    ...chars('2x+6'),
    ...chars('−6').map((n) => styled(n, { color: BLUE })),
    b.char('='),
    ...chars('10'),
    ...chars('−6').map((n) => styled(n, { color: BLUE })),
  ]);
const step2 = (): types.CharRow => b.row(chars('2x=4'));
const step3 = (): types.CharRow =>
  b.row([
    b.frac(
      [styled(b.char('2'), { cancel: 1 }), b.char('x')],
      [styled(b.char('2'), { cancel: 2, color: BLUE })],
    ),
    b.char('='),
    b.frac(chars('4'), [styled(b.char('2'), { color: BLUE })]),
  ]);
const step4 = (): types.CharRow => b.row(chars('x=2'));

// The steps' math, made once.
const STEPS = [
  { text: 'Subtract 6 from both sides:', row: step1() },
  { text: 'Simplify:', row: step2() },
  {
    text: 'Divide both sides by 2, cancelling the common factor of 2:',
    row: step3(),
  },
  { text: 'So the solution is', row: step4() },
];

const Examples: React.FunctionComponent = () => (
  <div className={styles.examples}>
    <section
      className={`${pageStyles.card} ${styles.example}`}
      aria-labelledby="inline-title"
    >
      <span className={styles.kicker}>In running text</span>
      <h3 id="inline-title" className={styles.exampleTitle}>
        Inline math
      </h3>
      <p className={styles.prose}>
        Euler’s identity, <Inline row={eulersIdentity()} />, links five
        constants. The Basel problem asks for the value of{' '}
        <Inline row={baselSum()} />, which Euler found in 1734. In a line of
        text, math uses text style: the limits move beside the sum and the
        fractions get smaller, so the lines stay evenly spaced.
      </p>
      <p className={styles.note}>
        Sits on the text’s baseline, at the text’s size.
      </p>
    </section>

    <section
      className={`${pageStyles.card} ${styles.example}`}
      aria-labelledby="display-title"
    >
      <span className={styles.kicker}>Display</span>
      <h3 id="display-title" className={styles.exampleTitle}>
        Numbered equations
      </h3>
      <p className={styles.prose}>
        Summing the reciprocals of the squares gives
      </p>
      <Equation row={baselSum()} number={1} />
      <p className={styles.prose}>and the area under the parabola is</p>
      <Equation row={parabolaArea()} number={2} />
    </section>

    <section
      className={`${pageStyles.card} ${styles.example}`}
      aria-labelledby="copy-title"
    >
      <span className={styles.kicker}>Select and copy</span>
      <h3 id="copy-title" className={styles.exampleTitle}>
        Works like text
      </h3>
      <div className={styles.copyTarget}>
        <MathRenderer
          row={quadraticFormula()}
          fontSize={30}
          mathStyle={MathStyle.Display}
        />
      </div>
      <ul className={styles.list}>
        <li>Drag across the formula to select part of it.</li>
        <li>Double-click to select a whole fraction or root.</li>
        <li>Copy, then paste into a document or into the editor.</li>
      </ul>
    </section>

    <section
      className={`${pageStyles.card} ${styles.example}`}
      aria-labelledby="steps-title"
    >
      <span className={styles.kicker}>Styled</span>
      <h3 id="steps-title" className={styles.exampleTitle}>
        Solve{' '}
        <MathRenderer
          row={b.row(chars('2x+6=10'))}
          fontSize={19}
          mathStyle={MathStyle.Text}
        />
      </h3>
      <ol className={styles.steps}>
        {STEPS.map((step) => (
          <li key={step.text}>
            <span className={styles.prose}>{step.text}</span>
            <div className={styles.stepMath}>
              <MathRenderer
                row={step.row}
                fontSize={26}
                mathStyle={MathStyle.Display}
              />
            </div>
          </li>
        ))}
      </ol>
      <p className={styles.note}>
        Colors and cancel marks are the same styles the editor’s Style tab
        applies.
      </p>
    </section>
  </div>
);

// A reference cell: math in a box, with a caption.
const Specimen: React.FunctionComponent<{
  readonly caption: React.ReactNode;
  readonly children: React.ReactNode;
}> = ({ caption, children }) => (
  <figure className={styles.specimen}>
    <div className={styles.specimenBox}>{children}</div>
    <figcaption className={styles.caption}>{caption}</figcaption>
  </figure>
);

// Pennstander Math, loaded only for its specimen.
const PennstanderSpecimen: React.FunctionComponent = () => {
  const fontData = useFont('pennstander-math');
  return (
    <Specimen caption="Pennstander Math, from its own FontDataContext.">
      {fontData && (
        <FontDataContext.Provider value={fontData}>
          <MathRenderer
            row={parabolaArea()}
            fontSize={24}
            mathStyle={MathStyle.Display}
          />
        </FontDataContext.Provider>
      )}
    </Specimen>
  );
};

// The renderer reports characters its font can't draw.
const MissingGlyphSpecimen: React.FunctionComponent = () => {
  const [missing, setMissing] = React.useState<string[]>([]);
  return (
    <Specimen
      caption={
        <>
          A character the font can’t draw shows as a placeholder, and{' '}
          <code>onMissingGlyph</code> reports it
          {missing.length > 0 && <>: {missing.join(', ')}</>}.
        </>
      }
    >
      <MathRenderer
        row={b.row(chars('x∈\u{1F642}'))}
        fontSize={26}
        mathStyle={MathStyle.Display}
        onMissingGlyph={(char) =>
          setMissing((list) => (list.includes(char) ? list : [...list, char]))
        }
      />
    </Specimen>
  );
};

const Reference: React.FunctionComponent = () => (
  <section className={styles.reference} aria-labelledby="reference-title">
    <div className={styles.intro}>
      <h2 id="reference-title" className={styles.referenceTitle}>
        Renderer reference
      </h2>
      <p className={styles.lede}>
        The props that change how <code>MathRenderer</code> draws, side by side.
      </p>
    </div>

    <h3 className={styles.groupTitle}>Math style</h3>
    <div className={styles.grid}>
      <Specimen
        caption={
          <>
            <code>mathStyle=&#123;Display&#125;</code>: big operators, with
            their limits above and below, for equations on their own line.
          </>
        }
      >
        <MathRenderer
          row={baselSum()}
          fontSize={26}
          mathStyle={MathStyle.Display}
        />
      </Specimen>
      <Specimen
        caption={
          <>
            <code>mathStyle=&#123;Text&#125;</code>: limits beside the operator,
            so the math fits in a line of text.
          </>
        }
      >
        <MathRenderer
          row={baselSum()}
          fontSize={26}
          mathStyle={MathStyle.Text}
        />
      </Specimen>
    </div>

    <h3 className={styles.groupTitle}>Sizes and fonts</h3>
    <div className={styles.grid}>
      {[16, 24, 34].map((size) => (
        <Specimen key={size} caption={<code>fontSize=&#123;{size}&#125;</code>}>
          <MathRenderer
            row={parabolaArea()}
            fontSize={size}
            mathStyle={MathStyle.Display}
          />
        </Specimen>
      ))}
      <PennstanderSpecimen />
    </div>

    <h3 className={styles.groupTitle}>Accessibility and debugging</h3>
    <div className={styles.grid}>
      <Specimen
        caption={
          <>
            Screen readers read this math from MathML that’s rendered next to
            the SVG and hidden visually. (For decorative math, passing{' '}
            <code>aria-hidden</code> leaves both out; it isn’t set here.)
          </>
        }
      >
        <MathRenderer
          row={eulersIdentity()}
          fontSize={26}
          mathStyle={MathStyle.Display}
        />
      </Specimen>
      <MissingGlyphSpecimen />
      <Specimen
        caption={
          <>
            <code>showHitboxes</code> outlines each glyph and group, for
            checking layout.
          </>
        }
      >
        <MathRenderer
          row={quadraticFormula()}
          fontSize={22}
          mathStyle={MathStyle.Display}
          showHitboxes
        />
      </Specimen>
    </div>
  </section>
);

const MathRendererPage: React.FunctionComponent = () => {
  const fontData = useFont('stix-two-math');
  if (!fontData) {
    return null;
  }

  return (
    <FontDataContext.Provider value={fontData}>
      <DemoPage
        title="Math renderer"
        links={[
          { to: '/editor', label: 'Editor' },
          { to: '/math-fields', label: 'Math fields' },
          { to: '/fonts', label: 'Fonts' },
        ]}
      >
        <main className={styles.main}>
          <div className={styles.intro}>
            <h2 className={styles.heading}>Math for reading, not editing</h2>
            <p className={styles.lede}>
              <code>MathRenderer</code> draws math with the same fonts and
              typesetting as the editor, for content people read: running text,
              display equations, cards and worked solutions. It can be selected
              and copied, and screen readers get its MathML.
            </p>
          </div>
          <Examples />
          <Reference />
        </main>
      </DemoPage>
    </FontDataContext.Provider>
  );
};

export default MathRendererPage;
