---
'@math-blocks/solver': minor
---

Say which nodes each step changes. Every `Step` now has a required `links` field: a list of `NodeLink` pairs of node ids, `[before, after]` for a node that became another, `[undefined, after]` for a new node, and `[before, undefined]` for a removed one. A parent step's links are composed from its substeps', so they go straight from its `before` to its `after`. The new `groupLinks` function splits a step's links into groups of matching nodes, for example to give each group its own colour. The `NodeId`, `NodeLink` and `LinkGroup` types are exported too.
