---
'@math-blocks/editor': patch
---

`Editor.parse` takes two new options, so the caller can say what a letter means in the problem at hand:

- `functions`: the letters that name functions, e.g. `['f', 'g']`. A listed letter followed by parentheses is a `Function` node, so `f(x) = x^2` defines `f`, and `f(x, y)` has two arguments. Any other letter followed by parentheses is still a product, so `a(x)` is `a·x`.
- `constants`: `['e']` makes `e` Euler's number, an `E` node, as in `y = e^x`. Without it `e` is a variable, as in factoring `e^2 - 4`.

Both default to none, so parsing is unchanged unless they're passed. `Editor.print` prints `Function` and `E` nodes instead of throwing.
