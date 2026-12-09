---
'@math-blocks/solver': minor
---

Remove the deprecated `message` field from `Step`. Use `step.kind` (a `StepKind`) to tell steps apart, and word any text you show for a step in your app, where it can also be translated.
