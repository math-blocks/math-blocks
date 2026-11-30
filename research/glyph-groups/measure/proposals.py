"""The candidate splits. Each is an ordered list of (group, code points);
the first group is the one the loader always loads."""
from charsets import *

CURRENT_BASE = (R(0x20, 0x7E) + C("±·×÷") + R(0x300, 0x305) + [0x307, 0x308, 0x20D7, 0x210E]
                + C("…′″←↑→↓↔⇐⇒⇔−∓√∝≈≠≤≥⋅⋯⌈⌉⌊⌋") + R(0x1D434, 0x1D467))
CURRENT = [
    ('base', CURRENT_BASE),
    ('trig-geometry', C("°") + R(0x391, 0x3A1) + R(0x3A3, 0x3A9) + R(0x3B1, 0x3C9) + C("∠∥∼≅≡⊥△")),
    ('calculus', C("∂∇∏∑∞") + R(0x222B, 0x2233)),
    ('linear-algebra', C("‖∘⊕⊗⊤⋮⋱⟨⟩")),
    ('sets-logic', C("¬ℂℍℕℙℚℝℤ∀∃∄∅∈∉∋∌∖∧∨∩∪") + R(0x2282, 0x2287)),
]

ALL_ASCII = SPACE + DIGITS + ARITH_ASCII + DELIMS_ASCII + BRACES + ASCII_REST + LATIN_UP + LATIN_LO

A = [  # Conservative
    ('base', ALL_ASCII + ARITH_UNI + ROOT + PRIMES + PROP + MATH_IT_LO + MATH_IT_UP
     + R(0x300, 0x305) + [0x307, 0x308, 0x20D7] + DOTLESS + ARROWS_BASIC),
    ('trig-geometry', GREEK_UP + GEOM),
    ('calculus', INFTY + CALC + SUMPROD + BIGOPS),
    ('linear-algebra', LINALG),
    ('sets-logic', NUMSETS + SETS + LOGIC + FLOORCEIL),
    ('arrows', ARROWS_MORE),
    ('over-under', OVER_UNDER + [c for c in ACCENTS if c not in R(0x300, 0x305) + [0x307, 0x308, 0x20D7]]),
    ('symbols', REL_MORE + OPS_MORE + ROOTS_MORE),
    ('bold', BOLD + BOLD_GREEK),
    ('alphabets', BOLD_IT + SCRIPT + FRAKTUR + DOUBLE_STRUCK + SANS + MONO),
]

B = [  # Fine-grained by topic
    ('core', SPACE + DIGITS + ARITH_ASCII + DELIMS_ASCII + ARITH_UNI + ROOT + INFTY + PRIMES),
    ('italic', MATH_IT_LO + MATH_IT_UP),
    ('upright', LATIN_UP + LATIN_LO + ASCII_REST),
    ('delimiters', BRACES + FLOORCEIL + C("⟦⟧")),
    ('greek', GREEK_UP),
    ('geometry', GEOM),
    ('calculus', CALC + SUMPROD),
    ('big-operators', BIGOPS),
    ('linear-algebra', LINALG),
    ('sets', NUMSETS + SETS),
    ('logic', LOGIC),
    ('arrows', ARROWS_BASIC),
    ('arrows-extra', ARROWS_MORE),
    ('accents', ACCENTS + DOTLESS),
    ('over-under', OVER_UNDER),
    ('symbols', REL_MORE + OPS_MORE + PROP + ROOTS_MORE),
    ('bold', BOLD + BOLD_GREEK),
    ('double-struck', DOUBLE_STRUCK),
    ('script-fraktur', SCRIPT + FRAKTUR),
    ('other-alphabets', BOLD_IT + SANS + MONO),
]

C_ = [  # Coarse
    ('school', ALL_ASCII + ARITH_UNI + ROOT + PRIMES + PROP + INFTY + MATH_IT_LO + MATH_IT_UP
     + GREEK_UP + GEOM + ARROWS_BASIC + ACCENTS + DOTLESS + FLOORCEIL),
    ('university', CALC + SUMPROD + BIGOPS + LINALG + NUMSETS + SETS + LOGIC + ARROWS_MORE
     + OVER_UNDER + REL_MORE + OPS_MORE + ROOTS_MORE + BOLD + BOLD_GREEK + DOUBLE_STRUCK),
    ('alphabets', BOLD_IT + SCRIPT + FRAKTUR + SANS + MONO),
]

D = [  # Preferred
    ('core', SPACE + DIGITS + ARITH_ASCII + DELIMS_ASCII + BRACES + ARITH_UNI + ROOT + INFTY + PRIMES
     + ARROWS_BASIC),
    ('letters', MATH_IT_LO + MATH_IT_UP + LATIN_UP + LATIN_LO + C("\\")),
    ('greek-geometry', GREEK_UP + GEOM),
    ('accents', ACCENTS + DOTLESS),
    ('calculus', CALC + SUMPROD + BIGOPS),
    ('linear-algebra', LINALG),
    ('bold', BOLD),
    ('sets-logic', NUMSETS + SETS + LOGIC),
    ('arrows', ARROWS_MORE + OVER_UNDER),
    ('symbols', REL_MORE + OPS_MORE + PROP + ROOTS_MORE + FLOORCEIL + [c for c in ASCII_REST if c != 0x5C]),
    ('alphabets', BOLD_GREEK + BOLD_IT + SCRIPT + FRAKTUR + DOUBLE_STRUCK),
    ('sans-mono', SANS + MONO),
]

PROPOSALS = {'current': CURRENT, 'A conservative': A, 'B fine-grained': B,
             'C coarse': C_, 'D preferred': D}

# Typical pages: the characters the typesetter actually draws (after the
# math-italic mapping, with named-operator letters upright).
it = lambda s: [0x210E if c == 'h' else (0x1D44E + ord(c) - 97 if 'a' <= c <= 'z' else ord(c)) for c in s]
PAGES = {
    'elementary arithmetic': C("0123456789 +−×÷=<>.%$?()"),
    'high-school algebra': (C("0123456789 +−=()[]|,±√≤≥≠∞·/") + it("abcxyfmnk") + C("PA")
                            + C("logn")),
    'trigonometry': (C("0123456789 +−=(),/√°") + C("θαβπφ") + C("ABC") + C("sincotae")
                     + it("xy") + C("∠△≅")),
    'calculus': (C("0123456789 +−=()[],/′∞→") + C("∫∑∂") + C("Δεδ") + it("xyfdtnke")
                 + C("limn")),
    'linear algebra': (C("0123456789 +−=()[],⋯⋮⋱‖⟨⟩⊤∈ℝ") + it("xyvuij") + C("ABI") + C("det")
                       + C("λ") + [0x1D42F, 0x1D42E, 0x1D431] + [0x302, 0x20D7, 0x1D6A4, 0x1D6A5]),
}
