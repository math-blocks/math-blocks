import * as React from 'react';

import * as Editor from '@math-blocks/editor';
import * as Semantic from '@math-blocks/semantic';
import * as Solver from '@math-blocks/solver';
import * as Typesetter from '@math-blocks/typesetter';
import * as Tex from '@math-blocks/tex';
import { MathEditor, MathRenderer, FontDataContext } from '@math-blocks/react';
import { macros } from '@math-blocks/tex';

import { useFont } from '../shared/fonts';

import DemoPage from '../components/demo-page';
import pageStyles from '../components/demo-page.module.css';

import Substeps from './substeps';
import styles from './solver-page.module.css';

const operators = Object.keys(macros).filter((key) => key === macros[key]);

// const initialInput = Tex.parse('x^2 + 5x + 6 = 0');
// const initialInput = Tex.parse('2x + 3y \u2212 7 = x \u2212 y + 1');
const initialInput = Tex.parse('3x \u2212 y = 6, x + 2y = \u22121');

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

const SolverPage: React.FunctionComponent = () => {
  const [input, setInput] = React.useState(initialInput);
  const [answer, setAnswer] = React.useState<Editor.types.CharRow | null>(null);
  const [step, setStep] = React.useState<Solver.Step | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [action, setAction] = React.useState<Solver.Problem['type']>(
    'SolveSystemOfEquations',
  );

  const ast = React.useMemo(() => safeParse(input), [input]);

  const handleGo = React.useCallback(() => {
    if (!ast) {
      setError("Couldn't parse input");
      return;
    }
    switch (action) {
      case 'Factor': {
        if (ast.type !== 'Add') {
          setError('ast is not an Add node');
          return;
        }
        const problem: Solver.Problem = {
          type: 'Factor',
          expression: ast,
        };
        const result = Solver.solveProblem(problem);
        if (result) {
          setAnswer(Editor.print(result.answer));
          setStep(result.steps[0]);
          setError(null);
        } else {
          setError('Expression could not be factored');
        }
        break;
      }
      case 'SimplifyExpression': {
        if (!Semantic.util.isNumeric(ast)) {
          setError('ast is not a NumericNode');
          return;
        }
        const problem: Solver.Problem = {
          type: 'SimplifyExpression',
          expression: ast,
        };
        const result = Solver.solveProblem(problem);
        if (!result) {
          setError('no solution found');
          return;
        }
        setAnswer(Editor.print(result.answer));
        setStep(result.steps[0]);
        setError(null);
        break;
      }
      case 'SolveLinearRelation': {
        if (!Semantic.util.isNumericRelation(ast)) {
          setError("can't solve something that isn't an relation");
          return;
        }
        const problem: Solver.Problem = {
          type: 'SolveLinearRelation',
          relation: ast,
          variable: Semantic.builders.identifier('x'),
        };
        const result = Solver.solveProblem(problem);
        if (!result) {
          setError('no solution found');
          return;
        }
        setAnswer(Editor.print(result.answer));
        setStep(result.steps[0]);
        setError(null);
        break;
      }
      case 'SolveQuadraticEquation': {
        if (ast.type !== 'Equals') {
          setError("can't solve something that isn't an equation");
          return;
        }
        const problem: Solver.Problem = {
          type: 'SolveQuadraticEquation',
          relation: ast,
          variable: Semantic.builders.identifier('x'),
        };
        const result = Solver.solveProblem(problem);
        if (!result) {
          setError('no solution found');
          return;
        }
        setAnswer(Editor.print(result.answer));
        setStep(result.steps[0]);
        setError(null);
        break;
      }
      case 'SolveSystemOfEquations': {
        if (ast.type !== 'Sequence') {
          setError("can't solve something that isn't a sequence");
          return;
        }
        const problem: Solver.Problem = {
          type: 'SolveSystemOfEquations',
          equations: ast,
        };
        const result = Solver.solveProblem(problem);
        if (!result) {
          setError('no solution found');
          return;
        }
        setAnswer(Editor.print(result.answer));
        setStep(result.steps[0]);
        setError(null);
        break;
      }
    }
  }, [action, ast]);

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

  const maybeRenderSolution = (): React.ReactNode => {
    if (answer != null) {
      return <MathRenderer row={answer} fontSize={24} />;
    }
    return null;
  };

  const showSolution = answer != null && !error;

  return (
    <FontDataContext.Provider value={context.fontData}>
      <DemoPage title="Solver" route="/auto-solver">
        <main className={pageStyles.main}>
          <div className={pageStyles.intro}>
            <h2 className={pageStyles.heading}>Step-by-step solutions</h2>
            <p className={pageStyles.lede}>
              <code>@math-blocks/solver</code> works on the semantic tree that{' '}
              <code>parse</code> reads from the editor. It factors and
              simplifies expressions, and solves linear and quadratic equations
              and systems of equations, keeping each step so that it can be
              shown. Click a step with substeps to expand it.
            </p>
          </div>

          <section
            className={`${pageStyles.card} ${styles.card}`}
            aria-labelledby="problem-title"
          >
            <h3 id="problem-title" className={pageStyles.kicker}>
              Problem
            </h3>
            <MathEditor
              readonly={false}
              row={initialInput}
              onChange={(state) => setInput(state.row)}
              className={styles.editor}
              fontSize={28}
            />
            <div className={styles.controls}>
              <select
                className={pageStyles.select}
                aria-label="Problem type"
                value={action}
                onChange={(event) =>
                  setAction(event.target.value as Solver.Problem['type'])
                }
              >
                <option value="Factor">Factor</option>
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
              className={`${pageStyles.card} ${styles.card}`}
              aria-labelledby="solution-title"
            >
              <h3 id="solution-title" className={pageStyles.kicker}>
                Solution
              </h3>
              {step && (
                <div className={styles.steps}>
                  <Substeps start={step.before} step={step} />
                </div>
              )}
              <div className={styles.answer}>
                <span className={styles.answerLabel}>Answer</span>
                {maybeRenderSolution()}
              </div>
            </section>
          )}
        </main>
      </DemoPage>
    </FontDataContext.Provider>
  );
};

export default SolverPage;
