import * as Editor from '@math-blocks/editor';
import * as Solver from '@math-blocks/solver';
import * as Tex from '@math-blocks/tex';

import { EXAMPLE_GROUPS } from '../examples';
import { getProblemState } from '../problem-state';

const examples = EXAMPLE_GROUPS.flatMap((group) => group.examples);

describe('EXAMPLE_GROUPS', () => {
  test.each(examples)(
    '$label is offered the action it lists, which solves it',
    (example) => {
      const state = getProblemState(Editor.parse(Tex.parse(example.tex)));
      expect(state.type).toBe('actions');
      const action =
        state.type === 'actions'
          ? state.actions.find(({ problem }) => problem.type === example.action)
          : undefined;
      expect(action).toBeDefined();
      expect(Solver.solveProblem(action!.problem)).toBeDefined();
    },
  );

  test('each example is a different problem', () => {
    const texs = examples.map((example) => Tex.print(Tex.parse(example.tex)));
    expect(new Set(texs).size).toBe(texs.length);
  });
});
