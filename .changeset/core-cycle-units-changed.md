---
'@woodpatch/gcode-core': minor
---

A program that changes units (G20/G21) inside a run of canned cycles, with no G80 between, is
now refused by the units conversion, and the interpreter warns on each such cycle line
(`SEMANTIC_CYCLE_UNITS_CHANGED`). LinuxCNC reads the heights it kept in the new units, so the
converted program could move differently from the original.
