export { simplify, solveLinear, solveQuadratic } from './public';
export { solveProblem } from './solve-problem';
export { getApplicableProblems } from './applicable-problems';

export { applyStep, applySteps } from './apply';
export { NumberOfSolutions, SectionKind, StepKind } from './types';
export type {
  EquationRef,
  NodeId,
  NodeLink,
  Problem,
  Section,
  Solution,
  Step,
} from './types';
export { groupLinks } from './links';
export type { LinkGroup } from './links';
export type { ApplicableProblems, NodeKind } from './applicable-problems';
