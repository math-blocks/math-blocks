import * as Semantic from '@math-blocks/semantic';

import { StepKind, type DraftStep, type Transform } from '../../types';
import { finishStep } from '../../links';
import { parse, print, printLinks } from '../../test-util';
import { fromRule, rootContext, run } from '../../rewrite/trace';
import type { Context, Rule } from '../../rewrite/types';
import { inputsFromTests } from '../../testing/corpus';
import { randomExpression, seeds } from '../../testing/random';

import { simplify } from '../simplify';
import { expandPow } from '../transforms/expand-pow';
import { reduceFraction } from '../transforms/reduce-fraction';
import { mulToPow } from '../transforms/mul-to-pow';

import {
  SIMPLIFY_GROUPS,
  distributeRule,
  dropAddIdentityRule,
  expandPowRule,
  rulesInGroup,
  simplifyRules,
} from '../rules';

type Node = Semantic.types.Node;

// Every rule `simplify()` uses, with the transform it wraps and an input it
// rewrites. The tests below check that each rule wraps the transform next to
// it, and that this table and `simplifyRules` list the same rules. Rules made
// with `rule()` have no transform (`undefined`): `ruleAfters` gives what they
// rewrite the input to instead.
const transforms: readonly (readonly [
  string,
  Transform | undefined,
  string,
])[] = [
  ['drop-add-identity', undefined, 'x + 0'],
  ['simplify-div-by-frac', undefined, '\\frac{a}{\\frac{b}{c}}'],
  ['simplify-mul', undefined, '1x'],
  ['mul-by-zero-is-zero', undefined, '0x'],
  ['expand-pow', expandPow, '(x + 1)^2'],
  ['distribute', undefined, '3(x + 1)'],
  ['distribute-div', undefined, '\\frac{a+b}{c}'],
  ['collect-like-terms', undefined, '3x + 4x'],
  ['drop-parens', undefined, '(x + 1) + 4'],
  ['eval-mul', undefined, '(3)(3)'],
  ['eval-add', undefined, '1 + 4'],
  ['add-degrees', undefined, '480^\\circ - 360^\\circ'],
  ['reduce-fraction', reduceFraction, '\\frac{4}{6}'],
  ['mul-fraction', undefined, '\\frac{1}{2} * \\frac{x}{3}'],
  ['eval-div', undefined, '\\frac{6}{2}'],
  ['mul-to-pow', mulToPow, '(x)(x)'],
  ['multiply-powers', undefined, 'x^2x^3'],
  ['divide-powers', undefined, '\\frac{x^5}{x^3}'],
  ['power-of-power', undefined, '(x^2)^3'],
  ['remove-pow-one', undefined, 'x^1'],
  ['add-neg-to-sub', undefined, 'x + -1'],
  ['sub-neg-to-add', undefined, 'x - -1'],
  ['eval-root', undefined, '\\sqrt{4}'],
  ['simplify-radical', undefined, '\\sqrt{75}'],
  ['multiply-roots', undefined, '\\sqrt{2}\\sqrt{3}'],
  ['regroup-factors', undefined, '(2x)(3x)'],
  ['cancel-double-neg', undefined, '--x'],
  ['pythagorean-identity', undefined, '\\sin^2 x + \\cos^2 x'],
  ['rewrite-trig-to-cancel', undefined, '\\tan x \\cos x'],
  ['quotient-to-trig', undefined, '\\frac{\\sin x}{\\cos x}'],
  ['reciprocal-to-trig', undefined, '\\frac{1}{\\sec x}'],
  ['even-odd-identity', undefined, '\\sin(-x)'],
  ['cofunction-identity', undefined, '\\sin(\\frac{\\pi}{2} - x)'],
];

// What each rule made with `rule()` rewrites its input in `transforms` to.
const ruleAfters: { readonly [id: string]: string } = {
  'drop-add-identity': 'x',
  'simplify-div-by-frac': '(a)(\\frac{c}{b})',
  'mul-by-zero-is-zero': '0',
  'drop-parens': 'x+1+4',
  'mul-fraction': '\\frac{1x}{(2)(3)}',
  'multiply-powers': 'x^{2+3}',
  'divide-powers': 'x^{5-3}',
  'power-of-power': 'x^{2*3}',
  'remove-pow-one': 'x',
  'add-neg-to-sub': 'x-1',
  'sub-neg-to-add': 'x+1',
  'cancel-double-neg': 'x',
  'eval-mul': '9',
  'eval-add': '5',
  'add-degrees': '120^{\\circ}',
  'eval-div': '3',
  'simplify-mul': 'x',
  distribute: '3x+3',
  'distribute-div': '\\frac{a}{c}+\\frac{b}{c}',
  'collect-like-terms': '7x',
  'eval-root': '2',
  'simplify-radical': '5\\sqrt{3}',
  'multiply-roots': '\\sqrt{2*3}',
  'regroup-factors': '(2)(3)(x)(x)',
  'pythagorean-identity': '1',
  'rewrite-trig-to-cancel': '\\frac{\\sin x}{\\cos x}\\cos x',
  'quotient-to-trig': '\\tan x',
  'reciprocal-to-trig': '\\cos x',
  'even-odd-identity': '-\\sin x',
  'cofunction-identity': '\\cos x',
};

const ruleFor = (id: string): Rule => {
  const rule = simplifyRules.find((rule) => rule.id === id);
  if (!rule) {
    throw new Error(`no rule with id '${id}'`);
  }
  return rule;
};

// A step and its substeps without their links. Links hold node ids, which
// differ between two calls that build the same nodes, so tests compare them
// separately with `printLinks`.
const withoutLinks = (step: DraftStep): unknown => ({
  ...step,
  links: undefined,
  substeps: step.substeps.map(withoutLinks),
});

const stepsOf = (rule: Rule, node: Node, context: Context): DraftStep[] => [
  ...rule.apply(node, context),
];

describe('simplifyRules', () => {
  test('has a rule for every transform', () => {
    expect(simplifyRules.map((rule) => rule.id)).toEqual(
      transforms.map(([id]) => id),
    );
  });

  test('has unique ids', () => {
    const ids = simplifyRules.map((rule) => rule.id);
    expect(new Set(ids).size).toEqual(ids.length);
  });
});

describe('groups', () => {
  test('every rule is in one of the groups', () => {
    for (const rule of simplifyRules) {
      expect(SIMPLIFY_GROUPS).toContain(rule.group);
    }
  });

  test('rulesInGroup splits the rules into the groups, in their order', () => {
    const grouped = SIMPLIFY_GROUPS.flatMap((group) => rulesInGroup(group));

    expect(grouped).toHaveLength(simplifyRules.length);
    expect(new Set(grouped)).toEqual(new Set(simplifyRules));
    for (const group of SIMPLIFY_GROUPS) {
      const rules = rulesInGroup(group);
      expect(rules.every((rule) => rule.group === group)).toBe(true);
      expect(rules).toEqual(
        simplifyRules.filter((rule) => rules.includes(rule)),
      );
    }
  });

  test('each group holds these rules', () => {
    expect(
      Object.fromEntries(
        SIMPLIFY_GROUPS.map((group) => [
          group,
          rulesInGroup(group).map((rule) => rule.id),
        ]),
      ),
    ).toEqual({
      expand: [
        'simplify-div-by-frac',
        'expand-pow',
        'distribute',
        'distribute-div',
        'regroup-factors',
        'rewrite-trig-to-cancel',
      ],
      evaluate: [
        'mul-by-zero-is-zero',
        'collect-like-terms',
        'eval-mul',
        'eval-add',
        'add-degrees',
        'reduce-fraction',
        'mul-fraction',
        'eval-div',
        'multiply-powers',
        'divide-powers',
        'power-of-power',
        'eval-root',
        'simplify-radical',
        'multiply-roots',
        'pythagorean-identity',
        'even-odd-identity',
        'cofunction-identity',
      ],
      tidy: [
        'drop-add-identity',
        'simplify-mul',
        'mul-to-pow',
        'remove-pow-one',
        'sub-neg-to-add',
        'cancel-double-neg',
        'quotient-to-trig',
        'reciprocal-to-trig',
      ],
      cosmetic: ['drop-parens', 'add-neg-to-sub'],
    });
  });

  test("every rule whose purpose is 'expand' is in the 'expand' group", () => {
    // The 'expand' group also holds `simplify-div-by-frac`, whose purpose is
    // 'simplify': it rewrites `a / (b/c)` as `a(c/b)` without making it
    // bigger.
    for (const rule of simplifyRules) {
      if (rule.purpose === 'expand') {
        expect(rule.group).toEqual('expand');
      }
    }
  });
});

describe('each rule', () => {
  test.each(transforms)(
    '%s yields exactly the step its transform returns, if it has one',
    (id, transform, input) => {
      const node = parse(input);
      const context = rootContext();

      const steps = stepsOf(ruleFor(id), node, context);
      if (!transform) {
        // A rule made with `rule()`: check what it rewrites the input to.
        expect(ruleAfters).toHaveProperty([id]);
        expect(steps).toHaveLength(1);
        expect(steps[0].before).toBe(node);
        expect(print(steps[0].after)).toEqual(ruleAfters[id]);
        return;
      }

      const expected = transform(node, context.path, simplify);

      // Make sure the input exercises the transform.
      if (!expected) {
        throw new Error(`${id} doesn't rewrite ${input}`);
      }
      expect(steps).toHaveLength(1);
      expect(steps[0].kind).toEqual(expected.kind);
      expect(steps[0].before).toBe(node);
      expect(print(steps[0].after)).toEqual(print(expected.after));
      // Each call builds new nodes with new ids, so compare ignoring ids.
      expect(
        Semantic.util.deepEquals(
          withoutLinks(steps[0]),
          withoutLinks(expected),
        ),
      ).toBe(true);
      expect(printLinks(finishStep(steps[0]))).toEqual(
        printLinks(finishStep(expected)),
      );
    },
  );

  test.each(transforms)(
    '%s yields nothing when its transform returns undefined',
    (id, transform) => {
      const node = parse('x');
      const context = rootContext();

      expect(transform?.(node, context.path, simplify)).toBeUndefined();
      expect(stepsOf(ruleFor(id), node, context)).toEqual([]);
    },
  );
});

describe('dropAddIdentityRule', () => {
  test('rewrites x + 0 to x', () => {
    const result = run(fromRule(dropAddIdentityRule), parse('x + 0'));

    expect(result?.steps.map((step) => step.kind)).toEqual([
      StepKind.DropAddingZero,
    ]);
    expect(result && print(result.node)).toEqual('x');
  });

  test('fails on x + 1', () => {
    expect(run(fromRule(dropAddIdentityRule), parse('x + 1'))).toBeUndefined();
  });

  test('writes a subtraction that becomes the first term as a negative', () => {
    const result = run(fromRule(dropAddIdentityRule), parse('0 - 2y + x'));

    expect(result && print(result.node)).toEqual('-2y+x');
    expect(result?.node).toMatchObject({
      type: 'Add',
      args: [{ type: 'Neg', subtraction: false }, { type: 'Identifier' }],
    });
  });

  test('writes a lone subtraction left over as a negative', () => {
    const result = run(fromRule(dropAddIdentityRule), parse('0 - 2y'));

    expect(result?.node).toMatchObject({ type: 'Neg', subtraction: false });
  });
});

describe('distributeRule', () => {
  // `distribute` leaves a product inside a sum to its parent, so that
  // 1 + 2(x + 1) becomes 1 + 2x + 2 rather than 1 + (2x + 2).
  const parent = parse('1 + 2(x + 1)');
  if (parent.type !== Semantic.NodeType.Add) {
    throw new Error('expected a sum');
  }
  const node = parent.args[1];

  test('distributes a product with no parent', () => {
    const [step] = stepsOf(distributeRule, node, rootContext());

    expect(step.kind).toEqual(StepKind.Distribute);
    expect(print(step.after)).toEqual('2x+2');
  });

  test('declines a product whose parent is a sum', () => {
    expect(stepsOf(distributeRule, node, { path: [parent] })).toEqual([]);
  });

  test('distributes the sum that contains the product', () => {
    const [step] = stepsOf(distributeRule, parent, rootContext());

    expect(print(step.after)).toEqual('1+2x+2');
  });
});

describe('expandPowRule', () => {
  // `expandPow` leaves powers inside a fraction alone, so that factors can
  // still cancel.
  const div = parse('\\frac{1}{(x + 1)^2}');
  if (div.type !== Semantic.NodeType.Div) {
    throw new Error('expected a fraction');
  }
  const node = div.args[1];

  test('expands a power with no fraction around it', () => {
    const [step] = stepsOf(expandPowRule, node, rootContext());

    expect(step.kind).toEqual(StepKind.ExpandPower);
  });

  test('declines a power inside a fraction', () => {
    expect(stepsOf(expandPowRule, node, { path: [div] })).toEqual([]);
  });
});

describe('matches', () => {
  // `simplify` only tries a rule at the node types in its `matches`, so a
  // type missing from the list would silently drop steps. This tries every
  // rule at every node of the test inputs, random expressions and every
  // step's result, and lists each rule that rewrote a type it doesn't list.
  test(
    'lists every type of node each rule rewrites',
    { timeout: 60_000 },
    () => {
      const roots: Semantic.types.Node[] = [];
      for (const input of inputsFromTests()) {
        try {
          roots.push(parse(input));
        } catch {
          // Some test inputs are deliberately invalid.
        }
      }
      for (const seed of seeds({ runs: 300 })) {
        roots.push(randomExpression(seed));
      }
      const nodes: { node: Semantic.types.Node; context: Context }[] = [];
      const collect = (
        node: Semantic.types.Node,
        path: readonly Semantic.types.Node[],
      ): void => {
        nodes.push({ node, context: { path } });
        for (const value of Object.values(node) as unknown[]) {
          for (const child of Array.isArray(value) ? value : [value]) {
            if (
              typeof child === 'object' &&
              child !== null &&
              'type' in child
            ) {
              collect(child as Semantic.types.Node, [...path, node]);
            }
          }
        }
      };
      for (const root of roots) {
        collect(root, []);
        let step: DraftStep | void = undefined;
        try {
          step = simplify(root);
        } catch {
          // Some inputs make a rule throw (known bugs), or run out of budget.
        }
        for (const substep of step?.substeps ?? []) {
          collect(substep.after, []);
        }
      }

      const unlisted = new Set<string>();
      for (const rule of simplifyRules) {
        for (const { node, context } of nodes) {
          if ((rule.matches as readonly string[]).includes(node.type)) {
            continue;
          }
          let rewrites = false;
          try {
            rewrites = !rule.apply(node, context)[Symbol.iterator]().next()
              .done;
          } catch {
            // A rule that throws here has the same bug wherever it's tried.
          }
          if (rewrites) {
            unlisted.add(`${rule.id} rewrote a ${node.type}`);
          }
        }
      }

      expect([...unlisted]).toEqual([]);
    },
  );
});
