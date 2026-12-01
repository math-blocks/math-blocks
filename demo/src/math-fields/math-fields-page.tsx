import * as React from 'react';

import { FontDataContext, MathKeypad, MathRenderer } from '@math-blocks/react';
import * as Editor from '@math-blocks/editor';
import { MathStyle } from '@math-blocks/typesetter';
import { print } from '@math-blocks/tex';

import { FONTS, useFont } from '../shared/fonts';
import DemoPage from '../components/demo-page';
import pageStyles from '../components/demo-page.module.css';
import {
  chars,
  linearEquation,
  longPolynomial,
  quadraticFormula,
  roots,
  unclosed,
} from '../shared/sample-math';

import MathField from './math-field';
import styles from './math-fields-page.module.css';

// The math in `row` as TeX without spaces, for comparing answers.
const tex = (row: Editor.types.CharRow): string =>
  print(row).replace(/\s+/g, '');

// The question's answers, as TeX without spaces.
const FORMULA = tex(quadraticFormula());
const ROOTS = ['x=2,3', 'x=3,2'];

type Result = 'correct' | 'incorrect' | undefined;

// A worksheet question with two answer fields and a Check button.
const FormExample: React.FunctionComponent = () => {
  // Bumped by Clear, to start the fields again with nothing in them.
  const [attempt, setAttempt] = React.useState(0);
  const formula = React.useRef<Editor.types.CharRow | null>(null);
  const answer = React.useRef<Editor.types.CharRow | null>(null);
  const [results, setResults] = React.useState<{
    readonly formula: Result;
    readonly roots: Result;
  }>({ formula: undefined, roots: undefined });

  const check = (): void => {
    const result = (
      row: Editor.types.CharRow | null,
      accepted: readonly string[],
    ): Result => (row && accepted.includes(tex(row)) ? 'correct' : 'incorrect');
    setResults({
      formula: result(formula.current, [FORMULA]),
      roots: result(answer.current, ROOTS),
    });
  };

  return (
    <section
      className={`${pageStyles.card} ${styles.example}`}
      aria-labelledby="form-title"
    >
      <div className={styles.exampleHeader}>
        <span className={styles.kicker}>In a form</span>
        <h3 id="form-title" className={styles.exampleTitle}>
          Solve with the quadratic formula
        </h3>
        <p className={styles.prompt}>
          Find both roots of{' '}
          <MathRenderer
            row={Editor.builders.row([
              Editor.builders.char('x'),
              Editor.builders.subsup(undefined, chars('2')),
              ...chars('−5x+6=0'),
            ])}
            fontSize={17}
            mathStyle={MathStyle.Text}
          />
          . Write the general formula first, then the values.
        </p>
      </div>
      <div key={attempt} className={styles.fields}>
        <MathField
          label="Formula"
          validate
          placeholder="x = …"
          result={results.formula}
          help="The field grows taller to fit fractions and roots."
          width="fill"
          onChange={(state) => {
            // onChange also fires when only the cursor moves, which leaves the
            // row as it was. Only an edit clears the field's mark.
            if (state.row !== formula.current) {
              formula.current = state.row;
              setResults((r) => ({ ...r, formula: undefined }));
            }
          }}
        />
        <MathField
          label="Roots"
          validate
          placeholder="x = …, …"
          result={results.roots}
          help="Separate the two values with a comma."
          width="fill"
          onChange={(state) => {
            if (state.row !== answer.current) {
              answer.current = state.row;
              setResults((r) => ({ ...r, roots: undefined }));
            }
          }}
        />
      </div>
      <div className={styles.actions}>
        <button type="button" className={styles.primary} onClick={check}>
          Check answers
        </button>
        <button
          type="button"
          className={styles.secondary}
          onClick={() => {
            formula.current = null;
            answer.current = null;
            setResults({ formula: undefined, roots: undefined });
            setAttempt(attempt + 1);
          }}
        >
          Clear
        </button>
      </div>
    </section>
  );
};

// A sentence with blanks to fill in, each one a small field.
const SentenceExample: React.FunctionComponent = () => (
  <section
    className={`${pageStyles.card} ${styles.example}`}
    aria-labelledby="sentence-title"
  >
    <div className={styles.exampleHeader}>
      <span className={styles.kicker}>In a sentence</span>
      <h3 id="sentence-title" className={styles.exampleTitle}>
        Fill in the blanks
      </h3>
    </div>
    {/* A div, not a p: each blank is an editor, which is drawn in divs. */}
    <div className={styles.sentence}>
      The quadratic formula gives the roots of{' '}
      <MathRenderer
        row={Editor.builders.row([
          ...chars('ax'),
          Editor.builders.subsup(undefined, chars('2')),
          ...chars('+bx+c=0'),
        ])}
        fontSize={18}
        mathStyle={MathStyle.Text}
      />{' '}
      as <MathField inline aria-label="The quadratic formula" placeholder="?" />
      , so for{' '}
      <MathRenderer
        row={Editor.builders.row(chars('2x+4=0'))}
        fontSize={18}
        mathStyle={MathStyle.Text}
      />{' '}
      the root is <MathField inline aria-label="The root" placeholder="?" />.
    </div>
    <p className={styles.note}>
      Each blank is its own small editor. It sits on the line of text, grows
      with what’s typed, and the keypad types into whichever blank has focus.
    </p>
  </section>
);

// A reference cell: a heading, a field and a caption.
const Specimen: React.FunctionComponent<{
  readonly title: string;
  readonly caption?: string;
  readonly children: React.ReactNode;
}> = ({ title, caption, children }) => (
  <div className={styles.specimen}>
    <span className={styles.specimenTitle}>{title}</span>
    {children}
    {caption && <span className={styles.caption}>{caption}</span>}
  </div>
);

const Reference: React.FunctionComponent = () => (
  <section className={styles.reference} aria-labelledby="reference-title">
    <div className={styles.intro}>
      <h2 id="reference-title" className={styles.referenceTitle}>
        Field reference
      </h2>
      <p className={styles.lede}>
        States, sizes, sizing and styles. Click any field to see its focus ring;
        the keypad types into it.
      </p>
    </div>

    <h3 className={styles.groupTitle}>States</h3>
    <div className={styles.grid}>
      <Specimen title="Empty" caption="A placeholder, in the page’s font.">
        <MathField placeholder="Enter an expression" width="fill" />
      </Specimen>
      <Specimen title="Filled">
        <MathField row={roots()} width="fill" />
      </Specimen>
      <Specimen
        title="Invalid"
        caption="Checked with the editor’s parser once focus leaves."
      >
        <MathField row={unclosed()} validate width="fill" />
      </Specimen>
      <Specimen title="Disabled">
        <MathField row={linearEquation()} disabled width="fill" />
      </Specimen>
      <Specimen
        title="Read-only"
        caption="Can be selected and copied, not changed."
      >
        <MathField row={roots()} readonly width="fill" />
      </Specimen>
      <Specimen title="Correct">
        <MathField row={roots()} result="correct" width="fill" />
      </Specimen>
    </div>

    <h3 className={styles.groupTitle}>Sizes</h3>
    <div className={styles.grid}>
      <Specimen title="Small" caption="16 px math, 36 px tall.">
        <MathField row={linearEquation()} size="small" />
      </Specimen>
      <Specimen title="Medium" caption="22 px math, 48 px tall.">
        <MathField row={linearEquation()} size="medium" />
      </Specimen>
      <Specimen title="Large" caption="30 px math, 60 px tall.">
        <MathField row={linearEquation()} size="large" />
      </Specimen>
    </div>

    <h3 className={styles.groupTitle}>Height and width</h3>
    <div className={styles.grid}>
      <Specimen
        title="Grows taller for tall math"
        caption="A fraction or a root makes the box taller, never clipped."
      >
        <MathField row={quadraticFormula()} />
      </Specimen>
      <Specimen
        title="Fixed width scrolls"
        caption="300 px wide; the math scrolls to keep the cursor in view."
      >
        <MathField row={longPolynomial()} width={300} />
      </Specimen>
      <Specimen title="Fills its container">
        <MathField row={roots()} width="fill" />
      </Specimen>
    </div>

    <h3 className={styles.groupTitle}>Styles</h3>
    <div className={styles.grid}>
      <Specimen title="Outlined" caption="The default.">
        <MathField row={linearEquation()} variant="outlined" width="fill" />
      </Specimen>
      <Specimen title="Filled" caption="For dense forms.">
        <MathField row={linearEquation()} variant="filled" width="fill" />
      </Specimen>
      <Specimen title="Underlined" caption="Like a blank on paper.">
        <MathField row={linearEquation()} variant="underlined" width="fill" />
      </Specimen>
    </div>
  </section>
);

const MathFieldsPage: React.FunctionComponent = () => {
  const fontData = useFont(FONTS[0].folder);
  if (!fontData) {
    return null;
  }

  return (
    <FontDataContext.Provider value={fontData}>
      <DemoPage
        title="Math fields"
        links={[
          { to: '/editor', label: 'Editor' },
          { to: '/math-renderer', label: 'Math renderer' },
          { to: '/fonts', label: 'Fonts' },
        ]}
      >
        <div className={styles.body}>
          <main className={styles.main}>
            <div className={styles.intro}>
              <h2 className={styles.heading}>The editor as an input field</h2>
              <p className={styles.lede}>
                A <code>MathEditor</code> sized and styled like a form input,
                for answers, quizzes and worksheets. The editor demo keeps the
                large canvas for trying out fonts and rendering; this page shows
                how the same editor fits into a form and into running text.
              </p>
            </div>
            <div className={styles.examples}>
              <FormExample />
              <SentenceExample />
            </div>
            <Reference />
          </main>
          <aside className={styles.keypad} aria-label="Keypad">
            <MathKeypad />
            <p className={styles.note}>Types into whichever field has focus.</p>
          </aside>
        </div>
      </DemoPage>
    </FontDataContext.Provider>
  );
};

export default MathFieldsPage;
