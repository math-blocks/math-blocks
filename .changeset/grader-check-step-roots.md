---
'@math-blocks/grader': patch
---

`checkStep` checks steps with roots in them, such as `\sqrt{75} → 5\sqrt{3}` or `\sqrt{4}x = 6 → 2x = 6`, instead of throwing `cannot parse a number from Root node`.
