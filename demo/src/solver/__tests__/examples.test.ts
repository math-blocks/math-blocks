import * as Editor from '@math-blocks/editor';
import * as Solver from '@math-blocks/solver';
import * as Tex from '@math-blocks/tex';

import { EXAMPLE_GROUPS } from '../examples';
import { DEFAULT_SETTINGS, toParseOptions } from '../parse-options';
import { getExampleProblem } from '../problem-state';

const examples = EXAMPLE_GROUPS.flatMap((group) => group.examples);

describe('EXAMPLE_GROUPS', () => {
  test.each(examples)(
    '$label is offered the action it lists, which solves it',
    (example) => {
      const problem = getExampleProblem(
        Editor.parse(
          Tex.parse(example.tex),
          toParseOptions(example.settings ?? DEFAULT_SETTINGS),
        ),
        example.action,
        example.variable,
      );
      expect(problem?.type).toBe(example.action);
      if (example.variable) {
        expect(problem).toHaveProperty('variable.name', example.variable);
      }
      expect(Solver.solveProblem(problem!)).toBeDefined();
    },
  );

  test('an example with settings of its own needs them', () => {
    const factorE = examples.find((example) => example.settings)!;
    const problem = getExampleProblem(
      Editor.parse(Tex.parse(factorE.tex), toParseOptions(DEFAULT_SETTINGS)),
      factorE.action,
    );
    expect(problem?.type).not.toBe(factorE.action);
  });

  test('each example is a different problem', () => {
    const texs = examples.map((example) => Tex.print(Tex.parse(example.tex)));
    expect(new Set(texs).size).toBe(texs.length);
  });
});
