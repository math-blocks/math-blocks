---
'@math-blocks/editor': patch
---

`Editor.print` prints `Derivative` and `PartialDerivative` nodes instead of throwing. The derivative of a function application uses primes, as in `f′(x)`; the derivative of a variable is a fraction, as in `dy/dx` or `∂z/∂x`; and the derivative of any other expression is `d/dx` or `∂/∂x` followed by the expression in parentheses. A minus sign in front of a derivative adds no parentheses.
