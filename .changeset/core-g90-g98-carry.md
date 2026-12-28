---
'@woodpatch/gcode-core': patch
---

Units conversion: a G90 canned cycle under G98 keeps the rounding carried to the level it goes
back to, so long programs that mix such cycles with G91 moves no longer drift and get refused.
