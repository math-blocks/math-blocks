import * as React from 'react';

import * as Editor from '@math-blocks/editor';
import * as Semantic from '@math-blocks/semantic';
import * as Solver from '@math-blocks/solver';
import * as Typesetter from '@math-blocks/typesetter';
import * as Tex from '@math-blocks/tex';
import { MathEditor, FontDataContext } from '@math-blocks/react';
import { macros } from '@math-blocks/tex';

import { useFont } from '../shared/fonts';

import DemoPage, { DemoContent } from '../components/demo-page';
import pageStyles from '../components/demo-page.module.css';

import ExamplesMenu from './examples-menu';
import { EXAMPLE_GROUPS } from './examples';
import type { Example } from './examples';
import { solve } from './solve';
import type { Action } from './solve';
import SolutionSteps from './solution';
import { buildSolution, expandableNums } from './solution-lines';
import type { Solution } from './solution-lines';
import styles from './solver-page.module.css';

const operators = Object.keys(macros).filter((key) => key === macros[key]);

const initialInput = Tex.parse(EXAMPLE_GROUPS[0].examples[0].tex);

const safeParse = (input: Editor.types.CharRow): Semantic.types.Node | null => {
  try {
    return Editor.parse(input);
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

const SolverPage: React.FunctionComponent = () => {
  // The row the math field starts from, which an example replaces.
  const [editorRow, setEditorRow] = React.useState(initialInput);
  const [input, setInput] = React.useState(initialInput);
  const [answer, setAnswer] = React.useState<Editor.types.CharRow | null>(null);
  const [solution, setSolution] = React.useState<Solution | null>(null);
  // The numbers of the steps whose substeps are showing.
  const [expanded, setExpanded] = React.useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [error, setError] = React.useState<string | null>(null);
  const [action, setAction] = React.useState<Action>('SolveSystemOfEquations');

  const ast = React.useMemo(() => safeParse(input), [input]);
  const currentExample = React.useMemo(
    () => examplesByTex.get(Tex.print(input)) ?? null,
    [input],
  );

  const showSteps = React.useCallback(
    (given: Semantic.types.Node, steps: readonly Solver.Step[]) => {
      setSolution(buildSolution(given, steps));
      setExpanded(new Set());
    },
    [],
  );

  const handleToggle = React.useCallback((num: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (!next.delete(num)) {
        next.add(num);
      }
      return next;
    });
  }, []);

  const showResult = React.useCallback(
    (node: Semantic.types.Node | null, problemAction: Action) => {
      if (!node) {
        setError("Couldn't parse input");
        return;
      }
      const result = solve(node, problemAction);
      if (result.kind === 'error') {
        setError(result.error);
        return;
      }
      setAnswer(Editor.print(result.answer));
      showSteps(node, result.steps);
      setError(null);
    },
    [showSteps],
  );

  const handleGo = React.useCallback(
    () => showResult(ast, action),
    [action, ast, showResult],
  );

  // Picking an example fills the math field with it and solves it.
  const handleExample = React.useCallback(
    (example: Example) => {
      // A new row each time, so that the field starts again from the example
      // even when it was picked last time too and has been edited since.
      const row = Tex.parse(example.tex);
      setEditorRow(row);
      setInput(row);
      setAction(example.action);
      showResult(safeParse(row), example.action);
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
  const expandable = solution ? expandableNums(solution.steps) : [];
  const allExpanded =
    expandable.length > 0 && expandable.every((num) => expanded.has(num));

  return (
    <FontDataContext.Provider value={context.fontData}>
      <DemoPage title="Solver" route="/solver">
        <DemoContent
          heading="Step-by-step solutions"
          lede={
            <>
              <code>@math-blocks/solver</code> works on the semantic tree that{' '}
              <code>parse</code> reads from the editor. It factors and
              simplifies expressions, and solves linear and quadratic equations
              and systems of equations, keeping each step so that it can be
              shown. Expand a step to see its substeps.
            </>
          }
        >
          <section className={pageStyles.panel} aria-labelledby="problem-title">
            <div className={styles.problem}>
              <h3
                id="problem-title"
                className={`${pageStyles.kicker} ${styles.problemTitle}`}
              >
                Problem
              </h3>
              <MathEditor
                readonly={false}
                row={editorRow}
                onChange={(state) => setInput(state.row)}
                className={styles.editor}
                fontSize={28}
              />
              <ExamplesMenu
                groups={EXAMPLE_GROUPS}
                current={currentExample}
                onSelect={handleExample}
                className={styles.examples}
              />
            </div>
            <div className={styles.controls}>
              <select
                className={pageStyles.select}
                aria-label="Problem type"
                value={action}
                onChange={(event) => setAction(event.target.value as Action)}
              >
                <option value="FactorPolynomial">Factor</option>
                <option value="SimplifyExpression">Simplify expression</option>
                <option value="SolveLinearRelation">
                  Solve linear relation
                </option>
                <option value="SolveQuadraticEquation">
                  Solve quadratic equation
                </option>
                <option value="SolveSystemOfEquations">
                  Solve system of equations
                </option>
              </select>
              <button
                type="button"
                className={pageStyles.primary}
                onClick={handleGo}
              >
                Solve
              </button>
            </div>
            {error && (
              <p className={pageStyles.error} role="alert">
                {error}
              </p>
            )}
          </section>

          {showSolution && (
            <section
              className={pageStyles.panel}
              aria-labelledby="solution-title"
            >
              <div className={styles.solutionHeader}>
                <h3 id="solution-title" className={pageStyles.kicker}>
                  Solution
                </h3>
                {expandable.length > 0 && (
                  <button
                    type="button"
                    className={styles.expandAll}
                    onClick={() =>
                      setExpanded(allExpanded ? new Set() : new Set(expandable))
                    }
                  >
                    {allExpanded ? 'Collapse all' : 'Expand all'}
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
