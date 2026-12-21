import * as React from 'react';

import * as Editor from '@math-blocks/editor';
import * as Semantic from '@math-blocks/semantic';
import * as Solver from '@math-blocks/solver';
import * as Typesetter from '@math-blocks/typesetter';
import * as Tex from '@math-blocks/tex';
import { MathInput, FontDataContext } from '@math-blocks/react';
import { macros } from '@math-blocks/tex';

import { useFont } from '../shared/fonts';

import controlStyles from '../components/controls.module.css';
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
import {
  initialSolutionState,
  solutionReducer,
  walkOf,
} from './solution-state';
import type { Mode } from './solution-state';
import StepControls from './step-controls';
import { progressAt, revealFor, stepToSkip } from './step-by-step';
import styles from './solver-page.module.css';

const AllStepsIcon = (): React.ReactElement => (
  <svg
    width="15"
    height="15"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    aria-hidden="true"
  >
    <path d="M4 6h16M4 12h16M4 18h16" />
  </svg>
);

const StepByStepIcon = (): React.ReactElement => (
  <svg
    width="15"
    height="15"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    aria-hidden="true"
  >
    <path d="M4 6h7M4 12h11M4 18h16" />
  </svg>
);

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
  // The solution and how it's showing: which steps are expanded, and where
  // the Step by step view is.
  const [state, dispatch] = React.useReducer(
    solutionReducer,
    initialSolutionState,
  );
  const { solution, answer, error, expanded, mode, position } = state;
  const examplesMenuRef = React.useRef<ExamplesMenuHandle>(null);
  // The step last hovered over, tapped, focused or expanded in the All
  // steps view, where the Step by step view starts. It's a ref, since
  // hovering doesn't change what the page shows.
  const lastTouchedRef = React.useRef<string | null>(null);
  // The solution's lines, to scroll the current step into view.
  const solutionRef = React.useRef<HTMLDivElement>(null);
  // Set when switching to All steps, which scrolls to the step the Step by
  // step view was on once it has rendered.
  const scrollToRef = React.useRef<string | null>(null);

  const walk = React.useMemo(
    () => walkOf({ solution, expanded }),
    [solution, expanded],
  );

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

  const handleToggle = React.useCallback(
    (num: string) => {
      if (mode === 'all') {
        lastTouchedRef.current = num;
      }
      dispatch({ type: 'toggle', num });
    },
    [mode],
  );

  const handleStepTouch = React.useCallback((num: string) => {
    lastTouchedRef.current = num;
  }, []);

  // Switching modes keeps your place: Step by step starts at the step last
  // hovered over, focused or expanded, and All steps scrolls to the step
  // that Step by step was on.
  const switchMode = React.useCallback(
    (next: Mode) => {
      if (next === mode) {
        return;
      }
      if (next === 'all') {
        lastTouchedRef.current = position;
        scrollToRef.current = position;
      }
      dispatch({
        type: 'switchMode',
        mode: next,
        from: lastTouchedRef.current,
      });
    },
    [mode, position],
  );

  const goBack = React.useCallback(() => dispatch({ type: 'back' }), []);
  const goNext = React.useCallback(() => dispatch({ type: 'next' }), []);

  // ← and → move through the steps while the Solution card has focus.
  const handleSolutionKeyDown = (event: React.KeyboardEvent): void => {
    if (
      mode !== 'reveal' ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    ) {
      return;
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      goBack();
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      goNext();
    }
  };

  // Keep the step being shown in view: the current step as Step by step
  // moves, and the step it was on after switching to All steps.
  React.useEffect(() => {
    const num = mode === 'reveal' ? position : scrollToRef.current;
    scrollToRef.current = null;
    if (num == null) {
      return;
    }
    const note = solutionRef.current?.querySelector(
      `[data-testid="step-note"][data-num="${num}"]`,
    );
    // jsdom has no scrollIntoView.
    note?.scrollIntoView?.({
      block: mode === 'reveal' ? 'nearest' : 'center',
      behavior: 'smooth',
    });
  }, [mode, position]);

  const showResult = React.useCallback((problem: Solver.Problem) => {
    const result = Solver.solveProblem(problem);
    if (!result) {
      // getApplicableProblems only offers problems that solve, so this
      // shouldn't happen.
      dispatch({ type: 'failed', error: 'The solver couldn’t solve this.' });
      return;
    }
    if (Solver.isGaveUp(result)) {
      dispatch({
        type: 'failed',
        error: 'This is too complex for the solver to solve step by step.',
      });
      return;
    }
    dispatch({
      type: 'solved',
      given: problemNode(problem),
      steps: result.steps,
      answer: Editor.print(result.answer),
    });
    lastTouchedRef.current = null;
  }, []);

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
        dispatch({ type: 'cleared' });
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
              Expand a step to see its substeps, or pick Step by step to go
              through the solution one step at a time.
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
                math={editorRow}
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
            // The card takes focus when it's clicked, so that ← and → work.
            <section
              className={`${pageStyles.panel} ${styles.narrowPanel} ${styles.solutionPanel}`}
              aria-labelledby="solution-title"
              tabIndex={-1}
              onKeyDown={handleSolutionKeyDown}
            >
              <div className={styles.solutionHeader}>
                <h3 id="solution-title" className={pageStyles.kicker}>
                  Solution
                </h3>
                <div className={styles.headerSpacer} />
                {/* Only one step is open at each level, so there's no
                    Expand all, only Collapse all once something is open. */}
                {expanded.size > 0 && (
                  <button
                    type="button"
                    className={styles.collapseAll}
                    onClick={() => dispatch({ type: 'collapseAll' })}
                  >
                    Collapse all
                  </button>
                )}
                <div
                  role="group"
                  aria-label="Show"
                  className={`${controlStyles.segmented} ${styles.modes}`}
                >
                  <button
                    type="button"
                    aria-pressed={mode === 'all'}
                    onClick={() => switchMode('all')}
                  >
                    <AllStepsIcon />
                    All steps
                  </button>
                  <button
                    type="button"
                    aria-pressed={mode === 'reveal'}
                    onClick={() => switchMode('reveal')}
                  >
                    <StepByStepIcon />
                    Step by step
                  </button>
                </div>
              </div>
              <div ref={solutionRef}>
                <SolutionSteps
                  solution={solution}
                  answer={answer}
                  expanded={expanded}
                  onToggle={handleToggle}
                  reveal={
                    mode === 'reveal' ? revealFor(walk, position) : undefined
                  }
                  onStepTouch={mode === 'all' ? handleStepTouch : undefined}
                />
              </div>
              {mode === 'reveal' && (
                <StepControls
                  progress={progressAt(solution.steps, walk, position)}
                  atStart={position === walk[0]}
                  atLastStep={position === walk[walk.length - 1]}
                  inStep={stepToSkip(walk, position) != null}
                  onBack={goBack}
                  onNext={goNext}
                  onSkip={() => dispatch({ type: 'skip' })}
                  onStartOver={() => dispatch({ type: 'startOver' })}
                  onShowAll={() => switchMode('all')}
                />
              )}
            </section>
          )}
        </DemoContent>
      </DemoPage>
    </FontDataContext.Provider>
  );
};

export default SolverPage;
