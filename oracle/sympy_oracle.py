"""Answers questions about math problems with SymPy, for oracle.test.ts.

Reads one JSON query per line from stdin and writes one JSON answer per line
to stdout, in the same order. Expressions arrive in SymPy syntax, written by
`toSympy` in sympy.ts, so they parse without guessing at implicit products.
Angles are in radians; `deg(x)` is the angle of `x` degrees, `x*pi/180`.

Queries:

- {"op": "same_solutions", "a": [rel, ...], "b": [rel, ...], "var": "x",
   "interval": {"lo": expr, "hi": expr, "leftOpen": bool, "rightOpen": bool},
   "integers": ["k", ...]}
  Whether the two problems have the same real solutions for `var`. Each side
  is a list of relations; a list with more than one relation means "any of
  these" (e.g. a quadratic's answer `x = -2, x = -3`).
  `interval` and `integers` are optional. With `interval`, only solutions in
  it count, e.g. {"lo": "0", "hi": "2*pi", "rightOpen": true} for
  0 <= x < 2*pi. Both ends are closed unless leftOpen or rightOpen is true.
  `integers` names the integer parameters of a general solution, such as `k`
  in `x = pi/6 + 2*pi*k`: a relation with one is solved for `var` and its
  solutions taken for every integer value of it.
  Answers {"result": true | false | null, "a": str, "b": str}; null means
  SymPy couldn't decide.
- {"op": "equivalent", "a": expr, "b": expr}
  Whether a - b simplifies to 0, with `simplify`, and for trig identities
  with the rewrites in `TRIG_REWRITES`.
  Answers {"result": true | false | null}.
- {"op": "simplest", "text": str, "value": expr}
  Whether `text`, a number as the student wrote it (e.g. "10/4" or "2.5"),
  is the number `value` written in simplest form. Answers
  {"result": true | false | null}; null when `value` isn't rational.
- {"op": "rounded", "value": expr, "text": str,
   "precision": {"decimalPlaces": n} | {"significantFigures": n},
   "relation": "eq" | "approx" | null}
  Whether `text`, a number as the solver wrote it (e.g. "6.24" or "-0.33"),
  is `value`, a number with no variables, rounded to `precision`. With
  "approx", for `x ≈ 6.24`, it must be the rounded value, with every digit
  the precision asks for, and not the exact value. With "eq", for `x = 0.25`,
  it must be exactly `value`, and round to it. With null, either. Halves
  round away from zero. Answers {"result": true | false | null}; null when
  `value` isn't a real number.
"""

import json
import re
import sys
from decimal import ROUND_HALF_UP, Decimal

import sympy
from sympy import Eq, Ge, Gt, Le, Lt, Rational, S, Symbol, pi, solveset
from sympy.functions.elementary.trigonometric import TrigonometricFunction
from sympy.parsing.sympy_parser import parse_expr

SYMBOLS = {}


def symbol(name):
    if name not in SYMBOLS:
        SYMBOLS[name] = Symbol(name, real=True)
    return SYMBOLS[name]


FUNCTIONS = {
    "Eq": Eq,
    "Lt": Lt,
    "Le": Le,
    "Gt": Gt,
    "Ge": Ge,
    "Rational": Rational,
    "sqrt": sympy.sqrt,
    "root": sympy.root,
    "Abs": sympy.Abs,
    "pi": pi,
    "deg": lambda x: x * pi / 180,
    "sin": sympy.sin,
    "cos": sympy.cos,
    "tan": sympy.tan,
    "cot": sympy.cot,
    "sec": sympy.sec,
    "csc": sympy.csc,
    "asin": sympy.asin,
    "acos": sympy.acos,
    "atan": sympy.atan,
    "acot": sympy.acot,
    "asec": sympy.asec,
    "acsc": sympy.acsc,
}

NAME = re.compile(r"[A-Za-z_][A-Za-z0-9_]*")


def parse(text):
    """Parses `text`, with every name that isn't a function a real symbol."""
    local_dict = dict(FUNCTIONS)
    for name in NAME.findall(text):
        if name not in local_dict:
            local_dict[name] = symbol(name)
    return parse_expr(text, local_dict=local_dict, evaluate=True)


def general_solutions(relation, var, k):
    """The solutions of `relation` for `var`, for every integer `k`."""
    sets = solveset(relation, var, domain=S.Reals)
    if isinstance(sets, sympy.FiniteSet):
        return sympy.Union(
            *(sympy.ImageSet(sympy.Lambda(k, x), S.Integers) for x in sets)
        )
    raise ValueError(f"can't solve {relation} for {var}")


def solution_set(relations, var, domain, integers):
    """The solutions in `domain` of any of `relations`.

    A relation with one of the `integers` in it is a general solution, such
    as `x = pi/6 + 2*pi*k`: it's solved for `var` and its solutions taken
    for every integer value of that parameter.
    """
    result = S.EmptySet
    for text in relations:
        relation = parse(text)
        params = [k for k in integers if k in relation.free_symbols]
        if len(params) > 1:
            raise ValueError(f"more than one integer parameter in {text}")
        if params:
            solutions = general_solutions(relation, var, params[0])
            result = result.union(solutions.intersect(domain))
        else:
            result = result.union(solveset(relation, var, domain=domain))
    return result


def same_items(a_items, b_items):
    """Whether two lists of solutions are the same set.

    Each item of `a_items` is matched with any unused item of `b_items`, since
    two ways of writing the same set may sort differently. Items with no
    parameters are exact, so a mismatch is a real difference. With
    parameters, a mismatch is checked at a point, and `None` means undecided.
    """
    symbols = sorted(
        set().union(*(item.free_symbols for item in a_items + b_items)), key=str
    )
    if not symbols:
        return set(a_items) == set(b_items)
    unused = list(b_items)
    for x in a_items:
        match = next((y for y in unused if sympy.simplify(x - y) == 0), None)
        if match is None:
            break
        unused.remove(match)
    else:
        if not unused:
            return True
    point = {s: Rational(7, 3) + i for i, s in enumerate(symbols)}
    a_values = {sympy.nsimplify(item.subs(point)) for item in a_items}
    b_values = {sympy.nsimplify(item.subs(point)) for item in b_items}
    if all(v.is_Rational for v in a_values | b_values) and a_values != b_values:
        return False
    return None


# How far apart two floats in `same_floats` can be and still count as the
# same number. Members are computed to 30 digits before they're rounded to
# floats, so the same member from two sets differs only in the last few bits,
# while two different solutions of a school trig problem are far apart.
TOLERANCE = 1e-9


# How large a member's imaginary part can be, after it's evaluated to 30
# digits, and still count as rounding error in a real number. A larger one
# means the member isn't real, so `members` can't compare it.
EPSILON = 1e-12


# The most `window` searches on each side of 0. A larger common period, such
# as that of sin(x/1000) = 0, isn't worth enumerating.
MAX_WINDOW = 2000


def largest(values):
    """The largest of exact SymPy numbers, kept exact.

    It compares them by their numeric values, since SymPy can't always order
    two exact numbers such as 5*pi/6 and asin(1/3) itself.
    """
    return max(values, key=lambda v: float(sympy.N(v, 30)), default=S.Zero)


def extent(solutions):
    """What `window` needs to see all of `solutions`.

    Returns `(steps, radius)`: the step `a` of each set `{a*k + b}` in it,
    and the largest absolute value of a finite member, of a bounded
    interval's end, or of an offset `b`. Returns None for a set that
    `members` doesn't handle. For example, `solveset` gives this for
    `sin(x) = 1/2`:

    >>> extent(Union(
    ...     ImageSet(Lambda(n, 2*n*pi + pi/6), Integers),
    ...     ImageSet(Lambda(n, 2*n*pi + 5*pi/6), Integers),
    ... ))
    ([2*pi, 2*pi], 5*pi/6)

    Both parts repeat every 2*pi, and the largest offset is 5*pi/6. A finite
    part adds to the radius, but not to the steps:

    >>> extent(Union(ImageSet(Lambda(n, n*pi), Integers), FiniteSet(-7)))
    ([pi], 7)

    A set it can't enumerate, such as a half-line, gives None:

    >>> extent(Interval(0, oo)) is None
    True
    """
    if solutions is S.EmptySet:
        return [], S.Zero
    if isinstance(solutions, sympy.FiniteSet):
        return [], largest(sympy.Abs(x) for x in solutions)
    if isinstance(solutions, sympy.ImageSet):
        (k,) = solutions.lamda.variables
        poly = sympy.Poly(solutions.lamda.expr, k)
        if solutions.base_sets != (S.Integers,) or poly.degree() != 1:
            return None
        a, b = poly.all_coeffs()
        return [abs(a)], abs(b)
    if isinstance(solutions, (sympy.Union, sympy.Intersection)):
        steps, radii = [], []
        for arg in solutions.args:
            if isinstance(arg, sympy.Interval):
                if not (arg.start.is_finite and arg.end.is_finite):
                    return None
                radii += [abs(arg.start), abs(arg.end)]
                continue
            part = extent(arg)
            if part is None:
                return None
            steps += part[0]
            radii.append(part[1])
        return steps, largest(radii)
    return None


def common_period(steps):
    """The least common multiple of `steps`, or None if they have none.

    It's the smallest positive number that's a whole multiple of every step,
    so every set `{a*k + b}` with one of the steps maps onto itself when
    shifted by it. Each step is written as a fraction of the first one, and
    the least common multiple of fractions in lowest terms is the lcm of
    their numerators over the gcd of their denominators. For example:

    >>> common_period([pi, 2*pi/3])
    2*pi

    - The ratios to pi are 1/1 and 2/3.
    - lcm(1, 2) / gcd(1, 3) = 2.
    - So the period is 2*pi: the multiples of pi are pi, 2*pi, 3*pi, ...,
      and those of 2*pi/3 are 2*pi/3, 4*pi/3, 2*pi, ...

    >>> common_period([1, pi]) is None
    True

    The ratio pi/1 = pi isn't rational, so no multiple of 1 is ever a
    multiple of pi.

    `ilcm` and `igcd` need at least two arguments, so 1 and 0 are passed as
    well. They don't change the result: lcm(1, n) = n and gcd(0, n) = n.
    """
    if not steps:
        return S.Zero
    base = steps[0]
    ratios = [sympy.nsimplify(sympy.simplify(step / base)) for step in steps]
    if not all(r.is_Rational for r in ratios):
        return None
    numerators = [r.p for r in ratios]
    denominators = [r.q for r in ratios]
    return base * sympy.ilcm(1, *numerators) / sympy.igcd(0, *denominators)


def window_bounds(a, b):
    """Bounds outside of which sets `a` and `b` can't differ.

    Past the finite members and interval ends of both, each set is periodic
    with the common period of all their steps. So if they agree on a stretch
    one period long past those, they agree everywhere. The ends are offset by
    0.3 and 0.7, so that they're never a multiple of pi/12, where rounding
    could put a member inside for one set and outside for the other.

    Returns None if there's no common period, or the bounds are too wide.
    """
    extents = [extent(a), extent(b)]
    if None in extents:
        return None
    period = common_period(extents[0][0] + extents[1][0])
    if period is None:
        return None
    reach = float(largest([extents[0][1], extents[1][1]]) + period)
    if reach > MAX_WINDOW:
        return None
    return (-reach - 0.3, reach + 0.7)


def members(solutions, bounds):
    """The members of `solutions` between `bounds`, as exact SymPy numbers.

    Returns None for a set that `window` doesn't handle.
    """
    lo, hi = bounds
    if solutions is S.EmptySet:
        return []
    if isinstance(solutions, sympy.FiniteSet):
        values = [(x, complex(sympy.N(x, 30))) for x in solutions]
        if any(abs(v.imag) > EPSILON for _, v in values):
            return None
        return [x for x, v in values if lo <= v.real <= hi]
    if isinstance(solutions, sympy.Union):
        parts = [members(arg, bounds) for arg in solutions.args]
        if any(part is None for part in parts):
            return None
        return [x for part in parts for x in part]
    if isinstance(solutions, sympy.Intersection):
        intervals = [a for a in solutions.args if isinstance(a, sympy.Interval)]
        others = [a for a in solutions.args if not isinstance(a, sympy.Interval)]
        if len(others) != 1:
            return None
        inside = members(others[0], bounds)
        if inside is None:
            return None
        # Exact, so that 2*pi isn't inside [0, 2*pi) because its float is
        # a little less than the true value.
        contains = [[i.contains(x) for i in intervals] for x in inside]
        if any(c not in (S.true, S.false) for row in contains for c in row):
            return None
        return [x for x, row in zip(inside, contains) if all(c is S.true for c in row)]
    if isinstance(solutions, sympy.ImageSet):
        (k,) = solutions.lamda.variables
        if solutions.base_sets != (S.Integers,):
            return None
        poly = sympy.Poly(solutions.lamda.expr, k)
        if poly.degree() != 1:
            return None
        a, b = (float(c) for c in poly.all_coeffs())
        # Every k whose a*k + b can land between the bounds.
        ks = sorted(((lo - b) / a, (hi - b) / a))
        return [
            solutions.lamda(n)
            for n in range(int(ks[0]) - 1, int(ks[1]) + 2)
            if lo <= a * n + b <= hi
        ]
    return None


def window(solutions, bounds):
    """The members of `solutions` between `bounds`, as sorted floats.

    It handles what `solveset` returns for a trig equation: finite sets,
    sets `{a*k + b | k in Integers}` with `a` non-zero, and unions and
    intersections with intervals of those. Returns None for anything else,
    such as a `ConditionSet`, or a set with free symbols.
    """
    if solutions.free_symbols:
        return None
    inside = members(solutions, bounds)
    if inside is None:
        return None
    return sorted(float(sympy.re(sympy.N(x, 30))) for x in inside)


def same_floats(a, b):
    """Whether two sorted lists of floats are the same set, up to rounding."""

    def dedupe(values):
        result = []
        for v in values:
            if not result or abs(v - result[-1]) > TOLERANCE:
                result.append(v)
        return result

    a, b = dedupe(a), dedupe(b)
    return len(a) == len(b) and all(abs(x - y) <= TOLERANCE for x, y in zip(a, b))


def interval(bounds):
    return sympy.Interval(
        parse(bounds["lo"]),
        parse(bounds["hi"]),
        bounds.get("leftOpen", False),
        bounds.get("rightOpen", False),
    )


def same_solutions(query):
    var = symbol(query["var"])
    domain = interval(query["interval"]) if "interval" in query else S.Reals
    integers = [symbol(name) for name in query.get("integers", [])]
    a = solution_set(query["a"], var, domain, integers)
    b = solution_set(query["b"], var, domain, integers)
    result = None
    bounds = None if a.free_symbols or b.free_symbols else window_bounds(a, b)
    a_window = window(a, bounds) if bounds else None
    b_window = window(b, bounds) if bounds else None
    if a == b:
        result = True
    elif a_window is not None and b_window is not None:
        # Sets of numbers, or periodic sets such as {pi/6 + 2*pi*k}, which
        # can be equal without comparing equal, e.g. {2*pi*k} | {pi + 2*pi*k}
        # and {pi*k}. See `window_bounds` for why comparing their members
        # between its bounds is enough.
        result = same_floats(a_window, b_window)
    else:
        # Sets with parameters (other variables) may be equal without
        # comparing equal, e.g. {7/2 - 3y/2} and {(7 - 3y)/2}.
        try:
            if isinstance(a, sympy.FiniteSet) and isinstance(b, sympy.FiniteSet):
                result = same_items(list(a), list(b))
            else:
                diff = a.symmetric_difference(b)
                result = (
                    False
                    if diff.is_empty is False
                    else (True if diff.is_empty else None)
                )
        except Exception:  # noqa: BLE001 - SymPy raises many kinds of errors
            result = None
    return {"result": result, "a": str(a), "b": str(b)}


def is_nonzero(number):
    """Whether a number with no free symbols is non-zero.

    `simplify` can leave a number that's really zero in a form it can't
    reduce, e.g. `sqrt(3 + 2*sqrt(2)) - 1 - sqrt(2)`, so `number != 0`
    isn't proof.

    @param number A SymPy expression with no free symbols.
    @returns True if it's non-zero, False if it's zero, or None if SymPy
      can't tell.
    """
    is_zero = number.equals(0)
    if is_zero is not None:
        return not is_zero
    try:
        return True if abs(complex(number.evalf())) > 1e-9 else None
    except (TypeError, ValueError):
        return None


# Ways to simplify a difference of trig expressions that `simplify` leaves
# non-zero, tried in order until one gives 0. They're exact rewrites, so a 0
# from any of them is a proof.
TRIG_REWRITES = (
    # Expands multiple angles, e.g. sin(3x) = 3sin(x) - 4sin(x)^3.
    lambda d: sympy.trigsimp(sympy.expand_trig(d)),
    # Writes everything with cos (and so sin) first, e.g.
    # tan(2x) = 2tan(x)/(1 - tan(x)^2) and tan(x/2) = (1 - cos(x))/sin(x).
    lambda d: sympy.simplify(sympy.expand_trig(d.rewrite(sympy.cos))),
    # As exponentials, which turns any identity into algebra.
    lambda d: sympy.simplify(d.rewrite(sympy.exp)),
)


def simplify_trig(diff):
    """`diff`, or 0 if one of `TRIG_REWRITES` shows that it's 0."""
    for rewrite in TRIG_REWRITES:
        if rewrite(diff) == 0:
            return S.Zero
    return diff


def equivalent(query):
    diff = sympy.simplify(parse(query["a"]) - parse(query["b"]))
    if diff != 0 and diff.has(TrigonometricFunction):
        diff = simplify_trig(diff)
    if diff == 0:
        return {"result": True}
    if diff.is_number:
        nonzero = is_nonzero(diff)
        return {"result": None if nonzero is None else not nonzero}
    # A non-zero expression after simplify is very likely really non-zero;
    # check at a point to be sure.
    # Try two points, in case one is a pole of `diff`.
    symbols = sorted(diff.free_symbols, key=str)
    for start in (Rational(7, 3), Rational(-11, 5)):
        value = diff.subs({s: start + i for i, s in enumerate(symbols)})
        if value.is_number and value.is_finite and is_nonzero(value):
            return {"result": False}
    return {"result": None}


DECIMAL = re.compile(r"^-?(0|[1-9][0-9]*)\.[0-9]*[1-9]$")


def simplest(query):
    value = sympy.nsimplify(parse(query["value"]))
    if not value.is_Rational:
        return {"result": None}
    text = query["text"].replace(" ", "")
    if text == str(value):
        return {"result": True}
    if DECIMAL.match(text):
        return {"result": Rational(text) == value}
    return {"result": False}


def round_to(value, precision):
    """`value`, a real SymPy number, rounded to `precision` as text.

    It keeps the trailing zeros that the precision asks for, e.g. 9.1 to 2
    decimal places is "9.10", and never writes an exponent: 12345 to 2
    significant figures is "12000".
    """
    digits = Decimal(str(sympy.N(value, 60)))
    if "decimalPlaces" in precision:
        quantum = Decimal(1).scaleb(-precision["decimalPlaces"])
        rounded = digits.quantize(quantum, rounding=ROUND_HALF_UP)
    elif digits == 0:
        rounded = Decimal(0).quantize(
            Decimal(1).scaleb(1 - precision["significantFigures"])
        )
    else:
        figures = precision["significantFigures"]
        exponent = digits.adjusted()
        rounded = digits.quantize(
            Decimal(1).scaleb(exponent - figures + 1), rounding=ROUND_HALF_UP
        )
        # Rounding up can add a digit in front, e.g. 9.996 -> 10.00, so
        # there's one figure too many at the end.
        if rounded.adjusted() > exponent:
            rounded = rounded.quantize(
                Decimal(1).scaleb(exponent - figures + 2), rounding=ROUND_HALF_UP
            )
    text = f"{rounded:f}"
    return text[1:] if re.fullmatch(r"-0(\.0*)?", text) else text


def rounded(query):
    value = parse(query["value"])
    if value.free_symbols or value.is_real is False:
        return {"result": None}
    text = query["text"].replace(" ", "")
    is_exact = sympy.simplify(value - Rational(text)) == 0
    is_rounding = text == round_to(value, query["precision"])
    same_rounding = round_to(Rational(text), query["precision"]) == round_to(
        value, query["precision"]
    )
    relation = query.get("relation")
    if relation == "eq":
        return {"result": is_exact and same_rounding}
    if relation == "approx":
        return {"result": is_rounding and not is_exact}
    return {"result": is_rounding or (is_exact and same_rounding)}


OPS = {
    "same_solutions": same_solutions,
    "equivalent": equivalent,
    "simplest": simplest,
    "rounded": rounded,
}


def main():
    for line in sys.stdin:
        if not line.strip():
            continue
        query = json.loads(line)
        try:
            answer = OPS[query["op"]](query)
        except Exception as e:  # noqa: BLE001 - report it instead of stopping
            answer = {"result": None, "error": f"{type(e).__name__}: {e}"}
        sys.stdout.write(json.dumps(answer) + "\n")


if __name__ == "__main__":
    main()
