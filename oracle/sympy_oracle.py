"""Answers questions about math problems with SymPy, for oracle.test.ts.

Reads one JSON query per line from stdin and writes one JSON answer per line
to stdout, in the same order. Expressions arrive in SymPy syntax, written by
`toSympy` in sympy.ts, so they parse without guessing at implicit products.

Queries:

- {"op": "same_solutions", "a": [rel, ...], "b": [rel, ...], "var": "x"}
  Whether the two problems have the same real solutions for `var`. Each side
  is a list of relations; a list with more than one relation means "any of
  these" (e.g. a quadratic's answer `x = -2, x = -3`).
  Answers {"result": true | false | null, "a": str, "b": str}; null means
  SymPy couldn't decide.
- {"op": "equivalent", "a": expr, "b": expr}
  Whether simplify(a - b) == 0. Answers {"result": true | false | null}.
- {"op": "simplest", "text": str, "value": expr}
  Whether `text`, a number as the student wrote it (e.g. "10/4" or "2.5"),
  is the number `value` written in simplest form. Answers
  {"result": true | false | null}; null when `value` isn't rational.
"""

import json
import re
import sys

import sympy
from sympy import Eq, Ge, Gt, Le, Lt, Rational, S, Symbol, solveset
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
}

NAME = re.compile(r"[A-Za-z_][A-Za-z0-9_]*")


def parse(text):
    """Parses `text`, with every name that isn't a function a real symbol."""
    local_dict = dict(FUNCTIONS)
    for name in NAME.findall(text):
        if name not in local_dict:
            local_dict[name] = symbol(name)
    return parse_expr(text, local_dict=local_dict, evaluate=True)


def solution_set(relations, var):
    result = S.EmptySet
    for text in relations:
        result = result.union(solveset(parse(text), var, domain=S.Reals))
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


def same_solutions(query):
    var = symbol(query["var"])
    a = solution_set(query["a"], var)
    b = solution_set(query["b"], var)
    result = None
    if a == b:
        result = True
    else:
        # Sets with parameters (other variables) may be equal without
        # comparing equal, e.g. {7/2 - 3y/2} and {(7 - 3y)/2}.
        try:
            if isinstance(a, sympy.FiniteSet) and isinstance(b, sympy.FiniteSet):
                result = same_items(list(a), list(b))
            else:
                diff = a.symmetric_difference(b)
                result = (
                    False if diff.is_empty is False else (True if diff.is_empty else None)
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


def equivalent(query):
    diff = sympy.simplify(parse(query["a"]) - parse(query["b"]))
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


OPS = {"same_solutions": same_solutions, "equivalent": equivalent, "simplest": simplest}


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
