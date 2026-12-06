---
'@math-blocks/semantic': minor
---

`Sum` and `Product` nodes take an optional `condition`, and their `bvar`, `lower` and `upper` are optional too, for sums such as `\sum x`, `\sum_i a_i` and `\sum_{x \in S} x`. `builders.sum` and `builders.product` take the condition after `upper`, so `loc` moves from the fifth argument to the sixth. `normalize`'s `print` leaves out the parts a node doesn't have.
