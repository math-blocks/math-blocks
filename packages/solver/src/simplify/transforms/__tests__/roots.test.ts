import { applyRule, parse, print, printSteps } from '../../../test-util';

import { evalRoot, multiplyRoots, simplifyRadical } from '../roots';

const after = (
  rule: Parameters<typeof applyRule>[0],
  input: string,
): string | undefined => {
  const result = applyRule(rule, parse(input));
  return result ? print(result.after) : undefined;
};

describe('evalRoot', () => {
  test.each`
    input                         | output
    ${'\\sqrt{4}'}                | ${'2'}
    ${'\\sqrt{0}'}                | ${'0'}
    ${'\\sqrt{1}'}                | ${'1'}
    ${'\\sqrt{144}'}              | ${'12'}
    ${'\\sqrt[3]{8}'}             | ${'2'}
    ${'\\sqrt[3]{-8}'}            | ${'-2'}
    ${'\\sqrt[4]{81}'}            | ${'3'}
    ${'\\sqrt{\\frac{9}{16}}'}    | ${'\\frac{3}{4}'}
    ${'\\sqrt[3]{\\frac{1}{27}}'} | ${'\\frac{1}{3}'}
    ${'\\sqrt{0.25}'}             | ${'0.5'}
    ${'\\sqrt{1.44}'}             | ${'1.2'}
    ${'\\sqrt{x^2}'}              | ${'|x|'}
    ${'\\sqrt{x^4}'}              | ${'x^{2}'}
    ${'\\sqrt{x^6}'}              | ${'|x^{3}|'}
    ${'\\sqrt[3]{x^3}'}           | ${'x'}
    ${'\\sqrt[3]{x^6}'}           | ${'x^{2}'}
  `('evalRoot($input) -> $output', ({ input, output }) => {
    expect(after(evalRoot, input)).toEqual(output);
  });

  test.each([
    '\\sqrt{2}',
    '\\sqrt{75}',
    '\\sqrt{-4}',
    '\\sqrt{\\frac{1}{2}}',
    '\\sqrt{0.5}',
    '\\sqrt{x}',
    '\\sqrt{x^3}',
    // The radicand is simplified first.
    '\\sqrt{2*8}',
    '\\sqrt{\\frac{8}{2}}',
  ])("evalRoot(%s) doesn't apply", (input) => {
    expect(after(evalRoot, input)).toBeUndefined();
  });
});

describe('simplifyRadical', () => {
  test.each`
    input              | output
    ${'\\sqrt{75}'}    | ${'5\\sqrt{3}'}
    ${'\\sqrt{8}'}     | ${'2\\sqrt{2}'}
    ${'\\sqrt{12}'}    | ${'2\\sqrt{3}'}
    ${'\\sqrt{72}'}    | ${'6\\sqrt{2}'}
    ${'\\sqrt[3]{16}'} | ${'2\\sqrt[3]{2}'}
    ${'\\sqrt[3]{54}'} | ${'3\\sqrt[3]{2}'}
  `('simplifyRadical($input) -> $output', ({ input, output }) => {
    expect(after(simplifyRadical, input)).toEqual(output);
  });

  test.each([
    '\\sqrt{2}',
    '\\sqrt{30}',
    '\\sqrt{4}',
    '\\sqrt{x}',
    '\\sqrt[3]{4}',
  ])("simplifyRadical(%s) doesn't apply", (input) => {
    expect(after(simplifyRadical, input)).toBeUndefined();
  });

  test('shows the steps a student would write', () => {
    const node = parse('\\sqrt{75}');
    const result = applyRule(simplifyRadical, node)!;

    expect(printSteps(node, result.substeps)).toMatchInlineSnapshot(`
      [
        "\\sqrt{75}",
        "\\sqrt{25*3} - factor-radicand",
        "\\sqrt{25}\\sqrt{3} - split-root",
        "5\\sqrt{3} - evaluate-root",
      ]
    `);
  });
});

describe('multiplyRoots', () => {
  test.each`
    input                               | output
    ${'\\sqrt{2} * \\sqrt{8}'}          | ${'\\sqrt{2*8}'}
    ${'\\sqrt{x}\\sqrt{y}'}             | ${'\\sqrt{xy}'}
    ${'2\\sqrt{3}\\sqrt{6}'}            | ${'2\\sqrt{3*6}'}
    ${'\\sqrt{2}\\sqrt[3]{2}\\sqrt{3}'} | ${'\\sqrt{2*3}\\sqrt[3]{2}'}
  `('multiplyRoots($input) -> $output', ({ input, output }) => {
    expect(after(multiplyRoots, input)).toEqual(output);
  });

  test("doesn't multiply even roots of negative numbers", () => {
    expect(after(multiplyRoots, '\\sqrt{-2}\\sqrt{-8}')).toBeUndefined();
    expect(after(multiplyRoots, '\\sqrt{-2}\\sqrt{8}')).toBeUndefined();
  });

  test('multiplies odd roots of negative numbers', () => {
    expect(after(multiplyRoots, '\\sqrt[3]{-2}\\sqrt[3]{4}')).toEqual(
      '\\sqrt[3]{-2*4}',
    );
  });

  test("doesn't multiply roots with different indexes", () => {
    expect(after(multiplyRoots, '\\sqrt{2}\\sqrt[3]{2}')).toBeUndefined();
  });
});
