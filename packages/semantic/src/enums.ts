export enum NodeType {
  // Numeric Node Types
  Number = 'Number',
  Identifier = 'Identifier',

  // Basic Operators
  Add = 'Add',
  Mul = 'Mul',
  Neg = 'Neg',
  Div = 'Div',
  Modulo = 'Modulo',
  Root = 'Root',
  Power = 'Power',
  Log = 'Log',

  // Trig functions and their inverses
  Sin = 'Sin',
  Cos = 'Cos',
  Tan = 'Tan',
  Cot = 'Cot',
  Sec = 'Sec',
  Csc = 'Csc',
  ArcSin = 'ArcSin',
  ArcCos = 'ArcCos',
  ArcTan = 'ArcTan',
  ArcCot = 'ArcCot',
  ArcSec = 'ArcSec',
  ArcCsc = 'ArcCsc',

  PlusMinus = 'PlusMinus',
  MinusPlus = 'MinusPlus',

  Function = 'Function', // TODO: split into FunctionDefinition and FunctionEvaluation
  Ellipsis = 'Ellipsis',
  Parens = 'Parens',

  // Important Numeric Values
  Pi = 'Pi',
  Infinity = 'Infinity',

  // Units of measure
  Quantity = 'Quantity',

  // Pre-calculus
  AbsoluteValue = 'AbsoluteValue',
  Summation = 'Sum',
  Product = 'Product',

  // Calculus
  Limit = 'Limit',
  Derivative = 'Derivative',
  PartialDerivative = 'PartialDerivative',
  Integral = 'Integral',

  // Equations
  VerticalAdditionToRelation = 'VerticalAdditionToRelation',
  SystemOfRelationsElimination = 'SystemOfRelationsElimination',

  // Elementary Arithmetic Algorithms
  LongAddition = 'LongAddition',
  LongSubtraction = 'LongSubtraction',
  LongMultiplication = 'LongMultiplication',
  LongDivision = 'LongDivision',

  // Logic Values
  True = 'True',
  False = 'False',

  // Logic Operators
  LogicalAnd = 'LogicalAnd',
  LogicalOr = 'LogicalOr',
  LogicalNot = 'LogicalNot',
  ExclusiveOr = 'ExclusiveOr',
  Conditional = 'Conditional',
  Biconditional = 'Biconditional',

  // Relation Operators (Logic Result)
  Equals = 'Equals',
  NotEquals = 'NotEquals',
  LessThan = 'LessThan',
  LessThanOrEquals = 'LessThanOrEquals',
  GreaterThan = 'GreaterThan',
  GreaterThanOrEquals = 'GreaterThanOrEquals',

  // Set Operations
  ElementOf = 'ElementOf',
  NotElementOf = 'NotElementOf',
  Union = 'Union',
  SetIntersection = 'SetIntersection',
  SetDifference = 'SetDifference',
  CartesianProduct = 'CartesianProduct',

  // Set Relations
  Subset = 'Subset',
  ProperSubset = 'ProperSubset',
  NotSubset = 'NotSubset',
  NotProperSubset = 'NotProperSubset',

  // Set Values
  Set = 'Set',
  EmptySet = 'EmptySet',

  // Well-Kwown Number Theory Sets
  Naturals = 'Naturals',
  Integers = 'Integers',
  Rationals = 'Rationals',
  Reals = 'Reals',
  Complexes = 'Complexes',

  // Linear Algebra
  Vector = 'Vector',
  Matrix = 'Matrix',
}
