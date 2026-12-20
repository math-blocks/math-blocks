import { finishStep } from '../../../links';
import type { Rule } from '../../../rewrite/types';
import {
  applyRule,
  checkLinks,
  parse,
  print,
  printSteps,
} from '../../../test-util';
import { StepKind } from '../../../types';
import { simplify } from '../../simplify';
import {
  cofunctionIdentity,
  evenOddIdentity,
  pythagoreanIdentity,
  quotientToTrig,
  reciprocalToTrig,
  rewriteToCancel,
} from '../trig-identities';

/** What `rule` rewrites `input` to, with its step's kind. */
const rewrite = (rule: Rule, input: string): string | undefined => {
  const step = applyRule(rule, parse(input));
  return step && `${print(step.after)} (${step.kind})`;
};

/** Simplifies `input`, checks the step's links, and lists its substeps. */
const simplifySteps = (input: string): string[] => {
  const node = parse(input);
  const step = simplify(node);
  if (!step) {
    throw new Error(`simplify did nothing to ${input}`);
  }
  expect(() => checkLinks(finishStep(step))).not.toThrow();
  return printSteps(node, step.substeps);
};

describe('pythagoreanIdentity', () => {
  test.each`
    input                              | output
    ${'\\sin^2 x + \\cos^2 x'}         | ${'1'}
    ${'\\cos^2 x + \\sin^2 x'}         | ${'1'}
    ${'1 - \\cos^2 x'}                 | ${'\\sin^{2}x'}
    ${'1 - \\sin^2 x'}                 | ${'\\cos^{2}x'}
    ${'-\\cos^2 x + 1'}                | ${'\\sin^{2}x'}
    ${'\\sin^2 x - 1'}                 | ${'-\\cos^{2}x'}
    ${'-\\sin^2 x - \\cos^2 x'}        | ${'-1'}
    ${'1 + \\tan^2 x'}                 | ${'\\sec^{2}x'}
    ${'\\tan^2 x + 1'}                 | ${'\\sec^{2}x'}
    ${'\\sec^2 x - 1'}                 | ${'\\tan^{2}x'}
    ${'\\sec^2 x - \\tan^2 x'}         | ${'1'}
    ${'1 + \\cot^2 x'}                 | ${'\\csc^{2}x'}
    ${'\\csc^2 x - 1'}                 | ${'\\cot^{2}x'}
    ${'\\csc^2 x - \\cot^2 x'}         | ${'1'}
    ${'2 - 2\\cos^2 x'}                | ${'2\\sin^{2}x'}
    ${'3\\sin^2 x + 3\\cos^2 x'}       | ${'3'}
    ${'\\sin^2(2x) + \\cos^2(2x)'}     | ${'1'}
    ${'y + \\sin^2 x + 2 + \\cos^2 x'} | ${'y+1+2'}
    ${'y - \\sin^2 x + 2 - \\cos^2 x'} | ${'y-1+2'}
  `('$input -> $output', ({ input, output }) => {
    expect(rewrite(pythagoreanIdentity, input)).toEqual(
      `${output} (${StepKind.PythagoreanIdentity})`,
    );
  });

  test.each`
    input
    ${'\\sin^2 x + \\cos^2 y'}
    ${'\\sin^2 x + 2\\cos^2 x'}
    ${'\\sin^2 x - \\cos^2 x'}
    ${'1 + \\sin^2 x'}
    ${'2 - \\cos^2 x'}
    ${'\\sin x + \\cos x'}
    ${'\\sin^3 x + \\cos^3 x'}
    ${'\\tan^2 x - 1'}
    ${'1 - \\tan^2 x'}
  `("doesn't rewrite $input", ({ input }) => {
    expect(rewrite(pythagoreanIdentity, input)).toBeUndefined();
  });
});

describe('rewriteToCancel', () => {
  test.each`
    input                  | output                                   | kind
    ${'\\tan x \\cos x'}   | ${'\\frac{\\sin x}{\\cos x}\\cos x'}     | ${StepKind.QuotientIdentity}
    ${'\\cos x \\tan x'}   | ${'(\\cos x)(\\frac{\\sin x}{\\cos x})'} | ${StepKind.QuotientIdentity}
    ${'\\tan x \\cos^2 x'} | ${'\\frac{\\sin x}{\\cos x}\\cos^{2}x'}  | ${StepKind.QuotientIdentity}
    ${'\\cot x \\sin x'}   | ${'\\frac{\\cos x}{\\sin x}\\sin x'}     | ${StepKind.QuotientIdentity}
    ${'\\sec x \\cos x'}   | ${'\\frac{1}{\\cos x}\\cos x'}           | ${StepKind.ReciprocalIdentity}
    ${'\\csc x \\sin x'}   | ${'\\frac{1}{\\sin x}\\sin x'}           | ${StepKind.ReciprocalIdentity}
    ${'\\cot x \\tan x'}   | ${'\\frac{1}{\\tan x}\\tan x'}           | ${StepKind.ReciprocalIdentity}
  `('$input -> $output', ({ input, output, kind }) => {
    expect(rewrite(rewriteToCancel, input)).toEqual(`${output} (${kind})`);
  });

  test.each`
    input
    ${'\\tan x \\sin x'}
    ${'\\tan x \\cos y'}
    ${'\\sec x \\sin x'}
    ${'\\tan x'}
    ${'2\\tan x'}
  `("doesn't rewrite $input, which has nothing to cancel", ({ input }) => {
    expect(rewrite(rewriteToCancel, input)).toBeUndefined();
  });

  test('gives a step for each factor it can rewrite', () => {
    const steps = [
      ...rewriteToCancel.apply(parse('\\tan x \\sec x \\cos x'), { path: [] }),
    ];

    expect(steps.map((step) => print(step.after))).toEqual([
      '\\frac{\\sin x}{\\cos x}\\sec x\\cos x',
      '(\\tan x)(\\frac{1}{\\cos x})(\\cos x)',
    ]);
  });
});

describe('quotientToTrig and reciprocalToTrig', () => {
  test.each`
    rule                | input                         | output
    ${quotientToTrig}   | ${'\\frac{\\sin x}{\\cos x}'} | ${'\\tan x (quotient-identity)'}
    ${quotientToTrig}   | ${'\\frac{\\cos x}{\\sin x}'} | ${'\\cot x (quotient-identity)'}
    ${quotientToTrig}   | ${'\\frac{\\sin x}{\\cos y}'} | ${undefined}
    ${quotientToTrig}   | ${'\\frac{\\sin x}{\\tan x}'} | ${undefined}
    ${reciprocalToTrig} | ${'\\frac{1}{\\csc x}'}       | ${'\\sin x (reciprocal-identity)'}
    ${reciprocalToTrig} | ${'\\frac{1}{\\sec x}'}       | ${'\\cos x (reciprocal-identity)'}
    ${reciprocalToTrig} | ${'\\frac{1}{\\cot x}'}       | ${'\\tan x (reciprocal-identity)'}
    ${reciprocalToTrig} | ${'\\frac{1}{\\sin x}'}       | ${undefined}
    ${reciprocalToTrig} | ${'\\frac{2}{\\sec x}'}       | ${undefined}
  `('$input -> $output', ({ rule, input, output }) => {
    expect(rewrite(rule, input)).toEqual(output);
  });
});

describe('evenOddIdentity', () => {
  test.each`
    input             | output
    ${'\\sin(-x)'}    | ${'-\\sin x'}
    ${'\\cos(-x)'}    | ${'\\cos x'}
    ${'\\tan(-x)'}    | ${'-\\tan x'}
    ${'\\cot(-x)'}    | ${'-\\cot x'}
    ${'\\sec(-x)'}    | ${'\\sec x'}
    ${'\\csc(-x)'}    | ${'-\\csc x'}
    ${'\\sin(-2x)'}   | ${'-\\sin(2x)'}
    ${'\\sin x'}      | ${undefined}
    ${'\\sin(1 - x)'} | ${undefined}
  `('$input -> $output', ({ input, output }) => {
    expect(rewrite(evenOddIdentity, input)).toEqual(
      output && `${output} (${StepKind.EvenOddIdentity})`,
    );
  });
});

describe('cofunctionIdentity', () => {
  test.each`
    input                            | output
    ${'\\sin(\\frac{\\pi}{2} - x)'}  | ${'\\cos x'}
    ${'\\cos(\\frac{\\pi}{2} - x)'}  | ${'\\sin x'}
    ${'\\tan(\\frac{\\pi}{2} - x)'}  | ${'\\cot x'}
    ${'\\cot(\\frac{\\pi}{2} - x)'}  | ${'\\tan x'}
    ${'\\sec(\\frac{\\pi}{2} - x)'}  | ${'\\csc x'}
    ${'\\csc(\\frac{\\pi}{2} - x)'}  | ${'\\sec x'}
    ${'\\sin(\\frac{\\pi}{2} - 2x)'} | ${'\\cos(2x)'}
    ${'\\sin(\\frac{\\pi}{2} + x)'}  | ${undefined}
    ${'\\sin(\\pi - x)'}             | ${undefined}
    ${'\\sin(\\frac{\\pi}{3} - x)'}  | ${undefined}
  `('$input -> $output', ({ input, output }) => {
    expect(rewrite(cofunctionIdentity, input)).toEqual(
      output && `${output} (${StepKind.CofunctionIdentity})`,
    );
  });
});

// The problems in the plan's "fundamental identities" section, P1 to P5, and
// the steps a student would write for each.
describe('simplify with the fundamental identities', () => {
  test('P1: Pythagorean identities', () => {
    expect(simplifySteps('\\sin^2 x + \\cos^2 x')).toEqual([
      '\\sin^{2}x+\\cos^{2}x',
      '1 - pythagorean-identity',
    ]);
    expect(simplifySteps('1 - \\cos^2 x')).toEqual([
      '1-\\cos^{2}x',
      '\\sin^{2}x - pythagorean-identity',
    ]);
    expect(simplifySteps('1 + \\tan^2 x')).toEqual([
      '1+\\tan^{2}x',
      '\\sec^{2}x - pythagorean-identity',
    ]);
  });

  test('P2: quotient and reciprocal identities', () => {
    expect(simplifySteps('\\tan x \\cos x')).toEqual([
      '\\tan x\\cos x',
      '\\frac{\\sin x}{\\cos x}\\cos x - quotient-identity',
      '\\frac{\\sin x\\cos x}{\\cos x} - multiply-fractions',
      '\\sin x - reduce-fraction',
    ]);
    expect(simplifySteps('\\sec x \\cos x')).toEqual([
      '\\sec x\\cos x',
      '\\frac{1}{\\cos x}\\cos x - reciprocal-identity',
      '\\frac{1\\cos x}{\\cos x} - multiply-fractions',
      '\\frac{\\cos x}{\\cos x} - drop-multiplying-by-one',
      '1 - reduce-fraction',
    ]);
  });

  test('P3: several identities', () => {
    // The plan's example: the Pythagorean identity, then dividing powers.
    expect(simplifySteps('\\frac{1 - \\sin^2 x}{\\cos x}')).toEqual([
      '\\frac{1-\\sin^{2}x}{\\cos x}',
      '\\frac{\\cos^{2}x}{\\cos x} - pythagorean-identity',
      '\\cos^{2-1}x - divide-powers',
      '\\cos^{1}x - evaluate-addition',
      '\\cos x - drop-power-of-one',
    ]);
    expect(simplifySteps('\\sin x \\csc x - \\cos^2 x')).toEqual([
      '\\sin x\\csc x-\\cos^{2}x',
      '(\\sin x)(\\frac{1}{\\sin x})-\\cos^{2}x - reciprocal-identity',
      '\\frac{(\\sin x)(1)}{\\sin x}-\\cos^{2}x - multiply-fractions',
      '\\frac{\\sin x}{\\sin x}-\\cos^{2}x - drop-multiplying-by-one',
      '1-\\cos^{2}x - reduce-fraction',
      '\\sin^{2}x - pythagorean-identity',
    ]);
  });

  test('P4: even and odd', () => {
    expect(simplifySteps('\\sin(-x)')).toEqual([
      '\\sin(-x)',
      '-\\sin x - even-odd-identity',
    ]);
    expect(simplifySteps('\\cos(-x)')).toEqual([
      '\\cos(-x)',
      '\\cos x - even-odd-identity',
    ]);
    expect(simplifySteps('\\tan(-x) + \\tan x')).toEqual([
      '\\tan(-x)+\\tan x',
      '-\\tan x+\\tan x - even-odd-identity',
      '0 - collect-like-terms',
    ]);
  });

  test('P5: cofunction', () => {
    expect(simplifySteps('\\sin(\\frac{\\pi}{2} - x)')).toEqual([
      '\\sin(\\frac{\\pi}{2}-x)',
      '\\cos x - cofunction-identity',
    ]);
  });

  test('uses an identity before adding the numbers in a sum', () => {
    expect(simplifySteps('1 - \\cos^2 x + 3')).toEqual([
      '1-\\cos^{2}x+3',
      '\\sin^{2}x+3 - pythagorean-identity',
    ]);
  });

  test('writes a quotient of sin and cos as tan once nothing else applies', () => {
    expect(simplifySteps('\\frac{\\sin x}{\\cos x}')).toEqual([
      '\\frac{\\sin x}{\\cos x}',
      '\\tan x - quotient-identity',
    ]);
    expect(simplifySteps('\\frac{1}{\\sec x}')).toEqual([
      '\\frac{1}{\\sec x}',
      '\\cos x - reciprocal-identity',
    ]);
  });

  test("doesn't go back and forth between tan and sin over cos", () => {
    // `\frac{\sin x}{\cos x}` isn't written as `\tan x` first, which
    // `rewrite-trig-to-cancel` would write as `\frac{\sin x}{\cos x}` again.
    expect(simplifySteps('\\frac{\\sin x}{\\cos x}\\cos x')).toEqual([
      '\\frac{\\sin x}{\\cos x}\\cos x',
      '\\frac{\\sin x\\cos x}{\\cos x} - multiply-fractions',
      '\\sin x - reduce-fraction',
    ]);
  });

  test('leaves an expression in tan, sec and the others alone when nothing cancels', () => {
    for (const input of ['\\tan x', '\\sec x \\sin x', '\\tan x + \\cot x']) {
      expect(simplify(parse(input))).toBeUndefined();
    }
  });
});
