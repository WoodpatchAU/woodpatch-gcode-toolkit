---
'@woodpatch/gcode-core': minor
---

A canned cycle that reuses an R or Z given in the other distance mode (G90/G91) now warns
(`SEMANTIC_CYCLE_MODE_CHANGED`) where what the controller does with it isn't known, as on the
Masso. The preview still reads the number as LinuxCNC does.
