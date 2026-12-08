---
'@math-blocks/editor': patch
---

`Editor.print` prints `Derivative` nodes instead of throwing. The derivative of a function application uses primes, as in `f′(x)`; the derivative of a variable is a fraction, as in `dy/dx`; and the derivative of any other expression is `d/dx` followed by the expression in parentheses. A minus sign in front of a derivative adds no parentheses.
