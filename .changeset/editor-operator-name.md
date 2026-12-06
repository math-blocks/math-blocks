---
'@math-blocks/editor': minor
---

Add an `operatorName` node for function names, such as sin, ln and det, and its builder `builders.operatorName('sin')`. A `char` now always holds one character. `CharNode` includes the new `CharOperatorName` type, so code with an exhaustive `switch` over a node's `type` needs a case for `'operatorName'`.

- Completing a macro whose value is its own name, such as `\sin`, inserts an operator name instead of a char holding the name. Symbol macros such as `\pi` still insert a char, and `\lim`, `\max` and `\min` still insert a `limits` node.
- `parse` reads an operator name as a function name, even with `requireBackslash` set. A char that holds a whole name, as older trees have, still works the same way.
- The cursor moves over an operator name in one step, and Backspace and Delete remove it whole.
- `util.isLeaf` tells whether a node is a char or an operator name.
