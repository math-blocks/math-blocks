"""Character sets used to build the candidate glyph groups."""
R = lambda a, b: list(range(a, b + 1))
C = lambda s: [ord(c) for c in s]

SPACE = [0x20]
DIGITS = R(0x30, 0x39)
# ASCII drawn in arithmetic/algebra; '?' is also the missing-glyph mark.
ARITH_ASCII = C("+=<>.,:;!%?$'/*")
DELIMS_ASCII = C("()[]|")
BRACES = C("{}")
ASCII_REST = C('"#&@\\^_`~-')
LATIN_UP = R(0x41, 0x5A)
LATIN_LO = R(0x61, 0x7A)
MATH_IT_LO = R(0x1D44E, 0x1D467) + [0x210E]
MATH_IT_UP = R(0x1D434, 0x1D44D)
ARITH_UNI = C("±×÷·⋅−∓≠≤≥≈…⋯")
ROOT = C("√")
ROOTS_MORE = C("∛∜")
PRIMES = C("′″‴⁗")
INFTY = C("∞")
PROP = C("∝")
GREEK_UP = R(0x391, 0x3A1) + R(0x3A3, 0x3A9) + R(0x3B1, 0x3C9) + C("ϑϕϖϰϱϵ")
GREEK_IT = R(0x1D6E2, 0x1D71B)
GEOM = C("°∠∡△∥∦⊥∼≅≃≡≢∴∵⌒□")
CALC = C("∂∇") + R(0x222B, 0x2233)
SUMPROD = C("∑∏∐")
BIGOPS = C("⋀⋁⋂⋃⨀⨁⨂⨄⨆")
LINALG = C("‖∘⊕⊖⊗⊙⊤⊺⋮⋰⋱⟨⟩")
FLOORCEIL = C("⌈⌉⌊⌋")
NUMSETS = C("ℂℍℕℙℚℝℤ")
SETS = C("∅∈∉∋∌∖∩∪⊂⊃⊄⊅⊆⊇⊊⊋∣∤∁")
LOGIC = C("¬∀∃∄∧∨⊢⊨⊻")
REL_MORE = C("≪≫≺≻≼≽≲≳≐≔≜≝≟≍⊏⊐⊑⊒≇≉≰≱≮≯∽")
OPS_MORE = C("∗⋆†‡⊎⊓⊔ℓℏ℘ℵ∎")
ARROWS_BASIC = C("←→↔⇐⇒⇔↑↓")
ARROWS_MORE = [c for c in R(0x2195, 0x21FF) + R(0x27F5, 0x27FF) + [0x2906, 0x2907] if c not in ARROWS_BASIC]
ACCENTS = R(0x300, 0x308) + [0x30A, 0x30C, 0x20D6, 0x20D7, 0x20E1, 0x20D0, 0x20D1, 0x338]
DOTLESS = [0x131, 0x237, 0x1D6A4, 0x1D6A5]
OVER_UNDER = [0x332, 0x203E] + R(0x23B4, 0x23B5) + R(0x23DC, 0x23E1)
BOLD = R(0x1D400, 0x1D433) + R(0x1D7CE, 0x1D7D7)
BOLD_GREEK = R(0x1D6A8, 0x1D6E1)
BOLD_IT = R(0x1D468, 0x1D49B) + R(0x1D71C, 0x1D755)
SCRIPT = R(0x1D49C, 0x1D4CF) + C("ℬℰℱℋℐℒℳℛℯℊℴ") + R(0x1D4D0, 0x1D503)
FRAKTUR = R(0x1D504, 0x1D537) + C("ℭℌℑℜℨ") + R(0x1D56C, 0x1D59F)
DOUBLE_STRUCK = R(0x1D538, 0x1D56B) + R(0x1D7D8, 0x1D7E1)
SANS = R(0x1D5A0, 0x1D66F) + R(0x1D756, 0x1D7C9) + R(0x1D7E2, 0x1D7F5)
MONO = R(0x1D670, 0x1D6A3) + R(0x1D7F6, 0x1D7FF)
