---
'@math-blocks/solver': patch
---

`simplify` uses the fundamental trig identities: Pythagorean (`1 - \cos^2 x -> \sin^2 x`), quotient and reciprocal (`\tan x \cos x -> \frac{\sin x}{\cos x} \cos x`, when a factor then cancels), even-odd (`\sin(-x) -> -\sin x`) and cofunction (`\sin(\frac{\pi}{2} - x) -> \cos x`). Each has a new `StepKind`: `PythagoreanIdentity`, `QuotientIdentity`, `ReciprocalIdentity`, `EvenOddIdentity` and `CofunctionIdentity`.
