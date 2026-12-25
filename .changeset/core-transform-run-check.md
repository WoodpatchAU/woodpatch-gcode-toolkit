---
'@woodpatch/gcode-core': patch
---

Geometric transforms (move, rotate, mirror, scale) check their own result: both programs
run through the interpreter, and every move of the result must land where the map puts the
original's, or the transform is refused. The transforms now share one module for the lines
a program may skip, which the units conversion also uses.
