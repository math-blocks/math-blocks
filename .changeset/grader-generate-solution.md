---
'@math-blocks/grader': patch
---

Add `generateSolution`, which generates a worked solution for an action on an expression: evaluate (with values for its variables), expand, factor or simplify. Each step is a line a student could write, with the whole expression before and after it. An evaluate solution starts by putting in the values, with a substep for each variable when there are several. Steps that only group others are replaced by their substeps, steps that print the same as their input are left out, and `options.from` continues the solution from the student's latest correct step.
