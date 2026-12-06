"""Cuts the subscript digits (U+2080-2089, the 2 in "CO2") out of Inter.

No Fontsource subset of Inter contains them, so the browser would draw them
in the system font. Run once with InterVariable.ttf from the official Inter
release of the same version as Fontsource's Inter (4.1, font version 4.001;
https://github.com/rsms/inter/releases/tag/v4.1) and commit the result:

    python3 -I scripts/subset-inter-subscript.py path/to/InterVariable.ttf

Needs fontTools and brotli. With -I, user installs (pip --user) are not
found: install them system-wide (apt install python3-fonttools
python3-brotli) or run the python of a virtual environment.

Like Fontsource's "wght" files, the result keeps only the weight axis, with
the optical size fixed at its default (14).
"""

import sys
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

UNICODES = list(range(0x2080, 0x208A))
EXPECTED_VERSION = "Version 4.001"
OUTPUT = (
    Path(__file__).resolve().parent.parent
    / "fonts"
    / "inter-subscript-wght-normal.woff2"
)


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit(
            "Usage: python3 -I scripts/subset-inter-subscript.py "
            "InterVariable.ttf"
        )
    font = TTFont(sys.argv[1])
    version = font["name"].getDebugName(5) or ""
    if not version.startswith(EXPECTED_VERSION):
        sys.exit(f"Expected Inter {EXPECTED_VERSION} as in Fontsource, "
                 f"got: {version}")
    missing = [hex(code) for code in UNICODES
               if code not in font.getBestCmap()]
    if missing:
        sys.exit(f"Missing in the source font: {', '.join(missing)}")
    options = subset.Options()
    options.layout_features = []
    options.name_IDs = ["*"]
    options.notdef_outline = True
    subsetter = subset.Subsetter(options)
    subsetter.populate(unicodes=UNICODES)
    subsetter.subset(font)
    # Instance after subsetting: instancing the full font first fails on its
    # glyph variations
    font = instancer.instantiateVariableFont(font, {"opsz": 14})
    font.flavor = "woff2"
    # Keep the source's timestamp, so a rerun gives the same file
    font.recalcTimestamp = False
    font.save(OUTPUT)
    print(f"{OUTPUT.name}: {OUTPUT.stat().st_size} bytes")


if __name__ == "__main__":
    main()
