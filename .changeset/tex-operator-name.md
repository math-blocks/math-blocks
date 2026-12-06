---
'@math-blocks/tex': minor
---

`parse` makes an `operatorName` node for a function name, such as `\sin`, and for `\operatorname{…}` around letters, instead of a char holding the name. `\operatorname` with a name that has no macro, such as `\operatorname{foo}`, is now an operator name too, where it used to be its letters. `print` prints an operator name as its command, such as `\sin`, or with `\operatorname` for a name that LaTeX has no command for.
