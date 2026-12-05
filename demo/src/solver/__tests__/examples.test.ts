import * as Editor from '@math-blocks/editor';
import * as Tex from '@math-blocks/tex';

import { EXAMPLE_GROUPS } from '../examples';
import { solve } from '../solve';

const examples = EXAMPLE_GROUPS.flatMap((group) => group.examples);

describe('EXAMPLE_GROUPS', () => {
  test.each(examples)('$label solves', (example) => {
    const ast = Editor.parse(Tex.parse(example.tex));
    const result = solve(ast, example.action);
    expect(result.kind).toBe('solved');
  });

  test('each example is a different problem', () => {
    const texs = examples.map((example) => Tex.print(Tex.parse(example.tex)));
    expect(new Set(texs).size).toBe(texs.length);
  });
});
