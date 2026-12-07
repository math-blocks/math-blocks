---
"@math-blocks/grader": minor
---

`checkStep`'s `unknown` result gives a code in `reason` instead of an English sentence: `'gave-up'` (with the solver's `limit`), `'not-one-variable'` or `'unsolved-relation'`. Apps word and translate the message themselves. The new `UnsolvedReason` type lists the codes.
