---
'@math-blocks/solver': minor
---

`simplify` and the `SimplifyExpression` problem simplify square, cube and other roots:

- A root that comes out exactly is evaluated: `\sqrt{4} → 2`, `\sqrt[3]{-8} → -2`, `\sqrt{\frac{9}{16}} → \frac{3}{4}`, `\sqrt{0.25} → 0.5`, `\sqrt{x^2} → |x|` and `\sqrt{x^4} → x^2` (the new `StepKind.EvaluateRoot`).
- A root of a whole number is written in simplest radical form, `\sqrt{75} → 5\sqrt{3}` (`StepKind.SimplifyRadical`), with substeps `\sqrt{25 \cdot 3}` (`FactorRadicand`), `\sqrt{25}\sqrt{3}` (`SplitRoot`) and `5\sqrt{3}` (`EvaluateRoot`).
- Roots with the same index are multiplied, `\sqrt{2}\sqrt{8} → \sqrt{2 \cdot 8} → \sqrt{16} → 4` (`StepKind.MultiplyRadicals`).
- Like radicals are collected like like terms, `2\sqrt{3} + 5\sqrt{3} → 7\sqrt{3}`.

A product of products is written as one product with the rational numbers first, so that they can be multiplied: `(2x)(3x) → (2)(3)(x)(x) → 6xx → 6x^2` and `2\sqrt{3} \cdot 5\sqrt{6} → 30\sqrt{2}` (`StepKind.RegroupFactors`). Before, `simplify` returned no step for these.

Expressions and equations with roots in them no longer throw `cannot parse a number from Root node`.

`StepKind` and `Step` have new members, so a `switch` over them that checks it's exhaustive needs a case for each.
