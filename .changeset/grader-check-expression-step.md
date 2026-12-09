---
'@math-blocks/grader': patch
---

Add `checkExpressionStep`, which checks a step of an Evaluate, Expand or Factor problem and says whether it's the answer:

- Evaluate: a step is correct when it equals the previous step once the previous step has the values the new step put in, so substituting some of the values is a correct step.
- Expand and factor: a step is correct when it's equivalent to the previous step.

The result's `answer` is `'final'`, `'needs-simplifying'` or `'none'`. The forms that count as the answer can be passed as `answerForms`: `'simplified-number'`, `'standard-form-polynomial'`, `'product-of-binomials'` and `'power-of-binomial'`. `getAnswerStatus` checks a node against them on its own.
