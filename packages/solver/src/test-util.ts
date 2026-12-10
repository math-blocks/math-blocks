import { types } from '@math-blocks/semantic';
import { print as texPrint, parse as texParse } from '@math-blocks/tex';
import {
  print as editorPrint,
  parse as editorParse,
} from '@math-blocks/editor';

import { applyStep } from './apply';
import { getValueIds, getValues, groupLinks } from './links';
import { getNodes } from './node-utils';
import { isGaveUp, type GaveUp } from './rewrite/budget';
import type { Rule } from './rewrite/types';
import { StepKind, type DraftStep, type Step } from './types';

export const print = (node: types.Node): string => {
  return texPrint(editorPrint(node), { simpleDelimiters: true });
};

export const parse = (str: string): types.Node => parseWith(str);

/**
 * Like `parse`, with `Editor.parse`'s options, e.g. `{ constants: ['e'] }`.
 */
export const parseWith = (
  str: string,
  options?: Parameters<typeof editorParse>[1],
): types.Node => {
  const row = texParse(
    str
      .replaceAll('(', '\\left(')
      .replaceAll(')', '\\right)')
      .replaceAll('-', '−'),
  );
  return editorParse(row, options);
};

/**
 * Applies `steps` to `node` one at a time and prints the whole expression
 * after each one, followed by the step's kind.  The first line is `node`
 * itself.  Use it to check a sequence of steps with a single snapshot, e.g.
 *
 *   expect(printSteps(ast, step.substeps)).toMatchInlineSnapshot();
 *
 * Steps are applied with `applyStep` rather than read from `step.after`, so a
 * step that only rewrites part of the expression still prints the whole
 * expression, and a step that can't be applied shows up in the snapshot.  A
 * 'recall fact' step doesn't change the expression, so it prints its fact, and
 * an 'identify functions' step prints its definitions.
 */
export const printSteps = (
  node: types.Node,
  steps: readonly DraftStep[],
): string[] => {
  let current = node;
  return [
    print(node),
    ...steps.map((step) => {
      current = applyStep(current, step);
      const line =
        step.kind === StepKind.RecallFact
          ? step.fact.statement
          : step.kind === StepKind.IdentifyFunctions
            ? step.definitions
            : current;
      return `${print(line)} - ${step.kind}`;
    }),
  ];
};

const findNode = (
  roots: readonly types.Node[],
  id: number,
): types.Node | undefined => {
  for (const root of roots) {
    const node = getNodes(root).find((n) => n.id === id);
    if (node) {
      return node;
    }
  }
  return undefined;
};

/**
 * Prints each group of a step's links (see `groupLinks`) on its own line, e.g.
 * `y/3, 2y -> 7y/3`.  A group with no `before` nodes starts with `+`, and one
 * with no `after` nodes ends with `-`.  A node that comes from the step's
 * `value` (the value used on both sides) rather than its `before` is marked
 * `value`, e.g. `value 2x -> -2x, -2x`.
 */
export const printLinks = (step: Step): string[] => {
  const values = [...getValues(step)];
  const printIds = (
    ids: readonly number[],
    roots: types.Node[],
    valueRoots: types.Node[] = [],
  ): string =>
    ids
      .map((id) => {
        const node = findNode(roots, id);
        if (node) {
          return print(node);
        }
        const value = findNode(valueRoots, id);
        return value ? `value ${print(value)}` : `#${id}`;
      })
      .join(', ');
  return groupLinks(step).map(({ before, after }) => {
    const from = printIds(before, [step.before], values);
    const to = printIds(after, [step.after]);
    return `${from || '+'} -> ${to || '-'}`;
  });
};

/**
 * Checks that every link in `step` and its substeps starts at a node of the
 * step's `before` (or a `value`) and ends at a node of its `after`, and that
 * no two nodes of a step's `after` share an id.  Throws an error describing
 * the first problem it finds.
 */
export const checkLinks = (step: Step): void => {
  const seen = new Set<number>();
  for (const node of getNodes(step.after)) {
    if (seen.has(node.id)) {
      throw new Error(
        `${step.kind} puts node #${node.id} (${print(node)}) in ${print(step.after)} more than once`,
      );
    }
    seen.add(node.id);
  }
  const beforeIds = new Set([
    ...getNodes(step.before).map((n) => n.id),
    ...getValueIds(step),
  ]);
  const afterIds = new Set(getNodes(step.after).map((n) => n.id));
  for (const [oldId, newId] of step.links) {
    if (oldId !== undefined && !beforeIds.has(oldId)) {
      throw new Error(
        `${step.kind} links node #${oldId}, which isn't in ${print(step.before)}`,
      );
    }
    if (newId !== undefined && !afterIds.has(newId)) {
      throw new Error(
        `${step.kind} links node #${newId}, which isn't in ${print(step.after)}`,
      );
    }
  }
  step.substeps.forEach(checkLinks);
};

/**
 * Unwraps the result of a solve, for tests that expect it to succeed.
 *
 * @param result What `simplify`, `solveLinear`, `solveQuadratic` or
 *   `solveProblem` returned.
 * @returns `result`, if the solve succeeded.
 * @throws If the solve returned nothing or gave up.
 */
export const solved = <T>(result: T | GaveUp | void): T => {
  if (result === undefined) {
    throw new Error('expected the solve to succeed, but it returned nothing');
  }
  if (isGaveUp(result)) {
    throw new Error(
      `expected the solve to succeed, but it ran out of ${result.reason}`,
    );
  }
  return result;
};

/**
 * The first step `rule` yields at `node`, the step `simplify` would take
 * with it there.
 *
 * @param rule The rule to apply.
 * @param node The node to apply it to.
 * @param path The node's ancestors, root first.
 * @returns The step, or `undefined` if the rule doesn't apply.
 */
export const applyRule = (
  rule: Rule,
  node: types.Node,
  path: readonly types.Node[] = [],
): DraftStep | undefined => {
  for (const step of rule.apply(node, { path })) {
    return step;
  }
  return undefined;
};
