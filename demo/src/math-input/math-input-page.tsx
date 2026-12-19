import * as React from 'react';

import {
  ALGEBRA_KEYPAD_PALETTE,
  DEFAULT_KEYPAD_PALETTES,
  FontDataContext,
  MathInput,
  MathKeypad,
  MathView,
} from '@math-blocks/react';
import type { MathEditorHandle, MathInputProps } from '@math-blocks/react';
import * as Editor from '@math-blocks/editor';
import { MathStyle } from '@math-blocks/typesetter';
import { print } from '@math-blocks/tex';

import { FONTS, useFont } from '../shared/fonts';
import DemoPage from '../components/demo-page';
import pageStyles from '../components/demo-page.module.css';
import {
  chars,
  emptyTemplates,
  linearEquation,
  longPolynomial,
  quadraticFormula,
  roots,
  unclosed,
} from '../shared/sample-math';

import styles from './math-input-page.module.css';

// The math in `row` as TeX without spaces, for comparing answers.
const tex = (row: Editor.types.CharRow): string =>
  print(row).replace(/\s+/g, '');

// The question's answers, as TeX without spaces.
const FORMULA = tex(quadraticFormula());

// The algebra palette first, for the answers on this page, then the rest.
const PALETTES = [ALGEBRA_KEYPAD_PALETTE, ...DEFAULT_KEYPAD_PALETTES];
const ROOTS = ['x=2,3', 'x=3,2'];

type Result = 'correct' | 'incorrect' | undefined;

// Whether the editor's parser can read `row` as math.
const parses = (row: Editor.types.CharRow): boolean => {
  try {
    Editor.parse(row);
    return true;
  } catch {
    return false;
  }
};

// Shown inside a field that's been checked and is right.
const CorrectBadge: React.FunctionComponent = () => (
  <span className={styles.badge}>
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
    Correct
  </span>
);

type AnswerFieldProps = Omit<MathInputProps, 'invalid' | 'suffix'> & {
  // Shown above the field, and names its textbox.
  readonly label?: string;
  // Checks that the math reads as a complete expression, and says so below
  // the field once focus leaves it.
  readonly validate?: boolean;
  // Marks the field as checked: correct or not.
  readonly result?: Result;
  readonly help?: React.ReactNode;
};

// A MathInput with the page's own label above it and help or error text
// below it. MathInput leaves labels and messages to the app, and takes the
// aria-* props that point at them.
const AnswerField: React.FunctionComponent<AnswerFieldProps> = ({
  label,
  validate = false,
  result,
  help,
  math,
  className,
  onChange,
  onFocus,
  onBlur,
  ...props
}) => {
  const initial = React.useMemo(() => math ?? Editor.builders.row([]), [math]);
  const [current, setCurrent] = React.useState(initial);
  const [focused, setFocused] = React.useState(false);
  const input = React.useRef<MathEditorHandle>(null);
  const labelId = React.useId();
  const messageId = React.useId();

  const empty = current.children.length === 0;
  // An error shows once focus has left the field, not while the user is
  // still typing.
  const invalid = validate && !focused && !empty && !parses(current);
  const message = invalid
    ? 'This isn’t a complete expression yet.'
    : result === 'incorrect'
      ? 'Not quite. Check your working and try again.'
      : help;
  const wrong = invalid || result === 'incorrect';

  return (
    <div className={styles.field}>
      {label && (
        <span
          id={labelId}
          className={styles.label}
          // A click on the label focuses the field, as it would a text input.
          onMouseDown={(e) => {
            e.preventDefault();
            input.current?.focus();
          }}
        >
          {label}
        </span>
      )}
      <MathInput
        {...props}
        ref={input}
        math={initial}
        className={[className, result === 'correct' && styles.correct]
          .filter(Boolean)
          .join(' ')}
        aria-labelledby={label ? labelId : undefined}
        aria-describedby={message ? messageId : undefined}
        invalid={wrong}
        suffix={result === 'correct' && <CorrectBadge />}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        onChange={(state) => {
          setCurrent(state.row);
          onChange?.(state);
        }}
      />
      {message && (
        <span id={messageId} className={wrong ? styles.error : styles.help}>
          {message}
        </span>
      )}
    </div>
  );
};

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
          <MathView
            math={Editor.builders.row([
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
        <AnswerField
          label="Formula"
          validate
          placeholder="x = …"
          result={results.formula}
          help="The field grows taller to fit fractions and roots."
          className={styles.fill}
          onChange={(state) => {
            // onChange also fires when only the cursor moves, which leaves the
            // row as it was. Only an edit clears the field's mark.
            if (state.row !== formula.current) {
              formula.current = state.row;
              setResults((r) => ({ ...r, formula: undefined }));
            }
          }}
        />
        <AnswerField
          label="Roots"
          validate
          placeholder="x = …, …"
          result={results.roots}
          help="Separate the two values with a comma."
          className={styles.fill}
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
      <MathView
        math={Editor.builders.row([
          ...chars('ax'),
          Editor.builders.subsup(undefined, chars('2')),
          ...chars('+bx+c=0'),
        ])}
        fontSize={18}
        mathStyle={MathStyle.Text}
      />{' '}
      as <MathInput inline aria-label="The quadratic formula" placeholder="?" />
      , so for{' '}
      <MathView
        math={Editor.builders.row(chars('2x+4=0'))}
        fontSize={18}
        mathStyle={MathStyle.Text}
      />{' '}
      the root is <MathInput inline aria-label="The root" placeholder="?" />.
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
        States, sizes, sizing, styles and empty rows. Click any field to see its
        focus ring; the keypad types into it.
      </p>
    </div>

    <h3 className={styles.groupTitle}>States</h3>
    <div className={styles.grid}>
      <Specimen title="Empty" caption="A placeholder, in the page’s font.">
        <MathInput
          aria-label="Empty"
          placeholder="Enter an expression"
          className={styles.fill}
        />
      </Specimen>
      <Specimen title="Filled">
        <MathInput aria-label="Filled" math={roots()} className={styles.fill} />
      </Specimen>
      <Specimen
        title="Invalid"
        caption="Checked with the editor’s parser once focus leaves."
      >
        <AnswerField
          aria-label="Invalid"
          math={unclosed()}
          validate
          className={styles.fill}
        />
      </Specimen>
      <Specimen title="Disabled">
        <MathInput
          aria-label="Disabled"
          math={linearEquation()}
          disabled
          className={styles.fill}
        />
      </Specimen>
      <Specimen
        title="Read-only"
        caption="Can be selected and copied, not changed."
      >
        <MathInput
          aria-label="Read-only"
          math={roots()}
          readonly
          className={styles.fill}
        />
      </Specimen>
      <Specimen title="Correct">
        <AnswerField
          aria-label="Correct"
          math={roots()}
          result="correct"
          className={styles.fill}
        />
      </Specimen>
    </div>

    <h3 className={styles.groupTitle}>Sizes</h3>
    <div className={styles.grid}>
      <Specimen title="Small" caption="16 px math, 36 px tall.">
        <MathInput aria-label="Small" math={linearEquation()} size="small" />
      </Specimen>
      <Specimen title="Medium" caption="22 px math, 48 px tall.">
        <MathInput aria-label="Medium" math={linearEquation()} size="medium" />
      </Specimen>
      <Specimen title="Large" caption="30 px math, 60 px tall.">
        <MathInput aria-label="Large" math={linearEquation()} size="large" />
      </Specimen>
    </div>

    <h3 className={styles.groupTitle}>Height and width</h3>
    <div className={styles.grid}>
      <Specimen
        title="Grows taller for tall math"
        caption="A fraction or a root makes the box taller, never clipped."
      >
        <MathInput aria-label="Tall math" math={quadraticFormula()} />
      </Specimen>
      <Specimen
        title="Fixed width scrolls"
        caption="300 px wide; the math scrolls to keep the cursor in view."
      >
        <MathInput
          aria-label="Fixed width"
          math={longPolynomial()}
          style={{ width: 300 }}
        />
      </Specimen>
      <Specimen title="Fills its container">
        <MathInput
          aria-label="Fills its container"
          math={roots()}
          className={styles.fill}
        />
      </Specimen>
    </div>

    <h3 className={styles.groupTitle}>Styles</h3>
    <div className={styles.grid}>
      <Specimen title="Outlined" caption="The default.">
        <MathInput
          aria-label="Outlined style"
          math={linearEquation()}
          variant="outlined"
          className={styles.fill}
        />
      </Specimen>
      <Specimen title="Filled" caption="For dense forms.">
        <MathInput
          aria-label="Filled style"
          math={linearEquation()}
          variant="filled"
          className={styles.fill}
        />
      </Specimen>
      <Specimen title="Underlined" caption="Like a blank on paper.">
        <MathInput
          aria-label="Underlined style"
          math={linearEquation()}
          variant="underlined"
          className={styles.fill}
        />
      </Specimen>
    </div>
    <h3 className={styles.groupTitle}>Empty rows</h3>
    <div className={styles.grid}>
      <Specimen
        title="Solid"
        caption="The default. A gray box, hidden in the row the cursor is in."
      >
        <MathInput
          aria-label="Solid empty rows"
          math={emptyTemplates()}
          emptyRowPlaceholders="solid"
          className={styles.fill}
        />
      </Specimen>
      <Specimen
        title="Dashed"
        caption="An outline, blue in the row the cursor is in."
      >
        <MathInput
          aria-label="Dashed empty rows"
          math={emptyTemplates()}
          emptyRowPlaceholders="dashed"
          className={styles.fill}
        />
      </Specimen>
      <Specimen title="None" caption="Blank, with room left for the cursor.">
        <MathInput
          aria-label="No empty row placeholders"
          math={emptyTemplates()}
          emptyRowPlaceholders="none"
          className={styles.fill}
        />
      </Specimen>
    </div>

    <h3 className={styles.groupTitle}>Restyling</h3>
    <div className={styles.grid}>
      <Specimen
        title="With CSS variables"
        caption="Only --math-input-* variables, set on an element around the fields. No selectors."
      >
        <div className={styles.pill}>
          <MathInput
            aria-label="Restyled with CSS variables, empty"
            placeholder="Enter an expression"
            className={styles.fill}
          />
          <MathInput
            aria-label="Restyled with CSS variables"
            math={linearEquation()}
            className={styles.fill}
          />
        </div>
      </Specimen>
      <Specimen
        title="Unstyled, with the page’s classes"
        caption="The unstyled prop, then the page’s own classes on the parts, with data-focused and data-invalid for the states."
      >
        <div className={styles.restyled}>
          <MathInput
            unstyled
            aria-label="Unstyled with the page’s classes, empty"
            placeholder="Type your answer"
            className={styles.notebook}
            classNames={{
              math: styles.notebookMath,
              placeholder: styles.notebookPlaceholder,
            }}
          />
          <MathInput
            unstyled
            invalid
            aria-label="Unstyled with the page’s classes, invalid"
            math={unclosed()}
            className={styles.notebook}
            classNames={{
              math: styles.notebookMath,
              placeholder: styles.notebookPlaceholder,
            }}
          />
        </div>
      </Specimen>
    </div>
  </section>
);

const MathInputPage: React.FunctionComponent = () => {
  const fontData = useFont(FONTS[0].folder);
  if (!fontData) {
    return null;
  }

  return (
    <FontDataContext.Provider value={fontData}>
      <DemoPage title="Math input" route="/math-input">
        <div className={styles.body}>
          <main className={styles.main}>
            <div className={styles.intro}>
              <h2 className={styles.heading}>The editor as an input field</h2>
              <p className={styles.lede}>
                A <code>MathInput</code> is the editor as a form input, for
                answers, quizzes and worksheets. The editor playground keeps the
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
            <MathKeypad palettes={PALETTES} />
            <p className={styles.note}>Types into whichever field has focus.</p>
          </aside>
        </div>
      </DemoPage>
    </FontDataContext.Provider>
  );
};

export default MathInputPage;
