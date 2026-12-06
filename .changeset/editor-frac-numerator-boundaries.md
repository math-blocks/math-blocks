---
'@math-blocks/editor': patch
---

Typing `/` no longer pulls `÷`, `∓`, the relations `∈`, `∉`, `∋`, `⊂`, `⊃`, `⊆`, `⊇`, `≈`, `≡` and `∼`, or the separators `,`, `;` and `:` into the numerator. `util.isOperator` now returns `true` for `÷`, `∓` and those relations. It doesn't for the separators, so the fraction action checks for them itself.
