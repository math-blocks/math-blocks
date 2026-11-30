"""Incremental cost of adding a set of characters to a D group."""
import sys
from fontmeasure import woff_size
from proposals import D
from charsets import *
G = dict(D)
NUMSETS_EXT = NUMSETS + [0x1D54E, 0x1D540]  # + 𝕎 whole numbers, 𝕀 irrationals
MOVES = {
  'number sets (ℕ𝕎ℤℚℝℂℍℙ𝕀)': NUMSETS_EXT,
  '∈ ∉': C("∈∉"),
  '∩ ∪ ⊂ ⊆ ∅': C("∩∪⊂⊆∅"),
  '∑ ∏': C("∑∏"),
  '≡ ∴ ∵ ∼': C("≡∴∵∼"),
  'accents ̀ ́ ̂ ̃ ̅ ̇ ̈ ⃗ ⃡ + dotless': R(0x300,0x303)+[0x305,0x307,0x308,0x20D7,0x20E1]+DOTLESS,
  '⏜ ⏝ (arcs)': [0x23DC,0x23DD],
  '¬ ∧ ∨ ∀ ∃': C("¬∧∨∀∃"),
}
for target in ['core','letters','greek-geometry']:
    base = [c for c in G[target]]
    for name, cps in MOVES.items():
        add = sorted(set(base) | set(cps))
        row = []
        for fk in sys.argv[1:]:
            row.append(f'{fk} +{(woff_size(fk, add)[0]-woff_size(fk, sorted(set(base)))[0])/1024:.2f}')
        print(f'{target:15} {name:38}', '  '.join(row))
