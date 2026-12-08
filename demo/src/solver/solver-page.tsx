import * as React from 'react';

import * as Editor from '@math-blocks/editor';
import * as Semantic from '@math-blocks/semantic';
import * as Solver from '@math-blocks/solver';
import * as Typesetter from '@math-blocks/typesetter';
import * as Tex from '@math-blocks/tex';
import { MathInput, FontDataContext } from '@math-blocks/react';
import { macros } from '@math-blocks/tex';

import { useFont } from '../shared/fonts';

import DemoPage, { DemoContent } from '../components/demo-page';
import pageStyles from '../components/demo-page.module.css';

import ExamplesMenu from './examples-menu';
import type { ExamplesMenuHandle } from './examples-menu';
import { EXAMPLE_GROUPS } from './examples';
import type { Example } from './examples';
import ProblemActions from './problem-actions';
import { getExampleProblem, getProblemState } from './problem-state';
import SolutionSteps from './solution';
import {
  DEFAULT_SETTINGS,
  sameSettings,
  toParseOptions,
} from './parse-options';
import type { SolverSettings } from './parse-options';
import { SettingsPanel } from './settings-panel';
import { buildSolution, toggleStep } from './solution-lines';
import type { Solution } from './solution-lines';
import styles from './solver-page.module.css';

const operators = Object.keys(macros).filter((key) => key === macros[key]);

const initialInput = Tex.parse(EXAMPLE_GROUPS[0].examples[0].tex);

const safeParse = (
  input: Editor.types.CharRow,
  settings: SolverSettings,
): Semantic.types.Node | null => {
  try {
    return Editor.parse(input, toParseOptions(settings));
  } catch {
    return null;
  }
};

// TODO:
// - provide a UI disclosing sub-steps
// - use the colorMap option to highlight related nodes between steps
//   e.g. 2(x + y) -> 2x + 2y the 2s would be the same color, etc.

// The examples by their problems as TeX, as Tex.print writes them. The math
// field's row is compared with them as TeX, so that an example the user has
// typed out counts too.
const examplesByTex = new Map(
  EXAMPLE_GROUPS.flatMap((group) => group.examples).map((example) => [
    Tex.print(Tex.parse(example.tex)),
    example,
  ]),
);

// What a problem starts from, which the solution's first line shows.
const problemNode = (problem: Solver.Problem): Semantic.types.Node => {
  switch (problem.type) {
    case 'EvaluateExpression':
    case 'ExpandExpression':
    case 'FactorPolynomial':
    case 'SimplifyExpression':
      return problem.expression;
    case 'Differentiate':
    case 'SolveLinearRelation':
    case 'SolveQuadraticEquation':
      return problem.relation;
    case 'SolveSystemOfEquations':
      return problem.equations;
  }
};

const SolverPage: React.FunctionComponent = () => {
  // The row the math field starts from, which an example replaces.
  const [editorRow, setEditorRow] = React.useState(initialInput);
  // How letters are read, from the Settings panel or the last example.
  const [settings, setSettings] =
    React.useState<SolverSettings>(DEFAULT_SETTINGS);
  const [input, setInput] = React.useState(initialInput);
  const [answer, setAnswer] = React.useState<Editor.types.CharRow | null>(null);
  const [solution, setSolution] = React.useState<Solution | null>(null);
  // The numbers of the steps whose substeps are showing.
  const [expanded, setExpanded] = React.useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [error, setError] = React.useState<string | null>(null);
  const examplesMenuRef = React.useRef<ExamplesMenuHandle>(null);

  const ast = React.useMemo(
    () => safeParse(input, settings),
    [input, settings],
  );
  const problemState = React.useMemo(() => getProblemState(ast), [ast]);
  // An example counts only with its own settings, since they change what
  // the problem is: e² − 5e + 6 = 0 is a quadratic in e only when e is a
  // variable.
  const currentExample = React.useMemo(() => {
    const example = examplesByTex.get(Tex.print(input));
    return example &&
      sameSettings(example.settings ?? DEFAULT_SETTINGS, settings)
      ? example
      : null;
  }, [input, settings]);

  const showSteps = React.useCallback(
    (given: Semantic.types.Node, steps: readonly Solver.Step[]) => {
      setSolution(buildSolution(given, steps));
      setExpanded(new Set());
    },
    [],
  );

  const handleToggle = React.useCallback((num: string) => {
    setExpanded((prev) => toggleStep(prev, num));
  }, []);

  const showResult = React.useCallback(
    (problem: Solver.Problem) => {
      const result = Solver.solveProblem(problem);
      if (!result) {
        // getApplicableProblems only offers problems that solve, so this
        // shouldn't happen.
        setError('The solver couldn’t solve this.');
        return;
      }
      if (Solver.isGaveUp(result)) {
        setError('This is too complex for the solver to solve step by step.');
        return;
      }
      setAnswer(Editor.print(result.answer));
      showSteps(problemNode(problem), result.steps);
      setError(null);
    },
    [showSteps],
  );

  // Picking an example fills the math field with it and solves it.
  const handleExample = React.useCallback(
    (example: Example) => {
      // A new row each time, so that the field starts again from the example
      // even when it was picked last time too and has been edited since.
      const row = Tex.parse(example.tex);
      setEditorRow(row);
      setInput(row);
      // An example reads its letters its own way, e.g. `e` as a variable
      // when factoring, and the other examples go back to the defaults.
      const exampleSettings = example.settings ?? DEFAULT_SETTINGS;
      setSettings(exampleSettings);
      const problem = getExampleProblem(
        safeParse(row, exampleSettings),
        example.action,
        example.variable,
      );
      if (problem) {
        showResult(problem);
      } else {
        // Every example solves (examples.test.ts checks), but if one stops,
        // don't leave another problem's solution up.
        setAnswer(null);
        setSolution(null);
        setError(null);
      }
    },
    [showResult],
  );

  const fontData = useFont('stix-two-math');

  if (!fontData) {
    return null;
  }

  const fontSize = 24;
  const context: Typesetter.Context = {
    fontData,
    baseFontSize: fontSize,
    mathStyle: Typesetter.MathStyle.Display,
    renderMode: Typesetter.RenderMode.Static,
    cramped: false,
    operators: operators,
    // colorMap: props.colorMap,
  };

  const showSolution = answer != null && solution != null && !error;

  return (
    <FontDataContext.Provider value={context.fontData}>
      <DemoPage title="Solver" route="/solver">
        <DemoContent
          heading="Step-by-step solutions"
          lede={
            <>
              <code>@math-blocks/solver</code> works on the semantic tree that{' '}
              <code>parse</code> reads from the editor. It factors and
              simplifies expressions, solves linear and quadratic equations and
              systems of equations, and differentiates functions and the
              equations of graphs, keeping each step so that it can be shown.
              Expand a step to see its substeps.
            </>
          }
        >
          <section
            className={`${pageStyles.panel} ${styles.narrowPanel}`}
            aria-labelledby="problem-title"
          >
            <div className={styles.problem}>
              <h3
                id="problem-title"
                className={`${pageStyles.kicker} ${styles.problemTitle}`}
              >
                Problem
              </h3>
              <MathInput
                row={editorRow}
                aria-labelledby="problem-title"
                onChange={(state) => setInput(state.row)}
                className={styles.editor}
                fontSize={28}
              />
              <ExamplesMenu
                ref={examplesMenuRef}
                groups={EXAMPLE_GROUPS}
                current={currentExample}
                onSelect={handleExample}
                className={styles.examples}
              />
            </div>
            <ProblemActions
              state={problemState}
              onSolve={showResult}
              onShowExamples={() => examplesMenuRef.current?.open()}
            />
            <SettingsPanel settings={settings} onChange={setSettings} />
            {error && (
              <p className={pageStyles.error} role="alert">
                {error}
              </p>
            )}
          </section>

          {showSolution && (
            <section
              className={`${pageStyles.panel} ${styles.narrowPanel}`}
              aria-labelledby="solution-title"
            >
              <div className={styles.solutionHeader}>
                <h3 id="solution-title" className={pageStyles.kicker}>
                  Solution
                </h3>
                {/* Only one step is open at each level, so there's no
                    Expand all, only Collapse all once something is open. */}
                {expanded.size > 0 && (
                  <button
                    type="button"
                    className={styles.collapseAll}
                    onClick={() => setExpanded(new Set())}
                  >
                    Collapse all
                  </button>
                )}
              </div>
              <SolutionSteps
                solution={solution}
                answer={answer}
                expanded={expanded}
                onToggle={handleToggle}
              />
            </section>
          )}
        </DemoContent>
      </DemoPage>
    </FontDataContext.Provider>
  );
};

export default SolverPage;
