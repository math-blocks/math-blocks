---
'@math-blocks/react': patch
---

The hidden MathML for screen readers prints an `operatorName` node as one `<mi>`, such as `<mi>sin</mi>`. A function name, whether it's an operator name or typed letter by letter, is followed by U+2061 FUNCTION APPLICATION (`<mo>&#x2061;</mo>`) when an argument comes after it, so screen readers read `\sin x` as "sine of x". `mod` doesn't get one, since it's a binary operator.
