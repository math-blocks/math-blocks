---
'@math-blocks/solver': minor
---

Work with angles in degrees and radians, with the steps a student writes:

- `ConvertAngle` problems convert degrees to radians by multiplying by `π/180`, as in `150° → 150 · π/180 → 5π/6`, and radians to degrees by multiplying by `180/π`. The steps are `StepKind.ConvertDegreesToRadians` and `StepKind.ConvertRadiansToDegrees`, each with a `MultiplyByConversionFactor` substep and then the simplification.
- `FindCoterminalAngle` problems add or subtract full turns until the angle is from 0° up to 360°, or 0 up to 2π, as in `480° → 480° − 360° → 120°`. The `AddFullTurns` and `SubtractFullTurns` steps say how many `turns` they take.
- `FindReferenceAngle` problems find a coterminal angle first if they need one, then write the formula for the angle's quadrant, as in `120° → 180° − 120° → 60°`. The `WriteReferenceAngle` step has the `quadrant`, of the new `Quadrant` type.
- `FindArcLength` problems put the radius and angle into `s = rθ` and simplify, converting an angle in degrees to radians first.
- `simplify` adds angles in degrees, as in `150° + 30° → 180°`.

Breaking: `getApplicableProblems` takes an optional `{multiplesOfPi}` option, like `getAngleUnit`'s in `@math-blocks/semantic`, and returns the new kind `'angle'` for an angle such as `150°` or `7π/4`, offering to convert it and to find its coterminal and reference angles. A multiple of π, such as `π/6 + 2π`, used to be an `'expression'`, and still is with `{multiplesOfPi: 'number'}`.
