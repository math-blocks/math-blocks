"""Option for D: build `core` without the MATH size variants of its
delimiters and √, and put them in a companion `big-delimiters` subset."""
import sys
from fontmeasure import woff_size
from proposals import D
from charsets import *
core = sorted(set(D[0][1]))
DELIMS = DELIMS_ASCII + BRACES + ROOT
companion = sorted(set(DELIMS + FLOORCEIL + C("⟨⟩‖⟦⟧")))
for fk in sys.argv[1:]:
    full = woff_size(fk, core)[0]
    nomath = woff_size(fk, core, True)[0]
    # MATH constants etc. that core keeps: the MATH table of a subset with no variants
    mconst = woff_size(fk, [0x20])[0] - woff_size(fk, [0x20], True)[0]
    comp = woff_size(fk, companion)[0]
    print(f'{fk}: core {full/1024:.1f}K -> core without variants {(nomath+mconst)/1024:.1f}K; big-delimiters companion {comp/1024:.1f}K')
