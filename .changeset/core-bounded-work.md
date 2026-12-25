---
'@woodpatch/gcode-core': patch
---

Bounded work on large programs:

- A canned cycle with a large repeat count no longer throws out of `interpret()`.
- Arcs-to-lines works out the chords once for an arc that a loop re-runs unchanged, and refuses (`TRANSFORM_TOO_LARGE`) chord work past 4,000,000 lines before doing any.
- Its tolerance must be at least 0.0001 mm.
- The time estimate plans a long run without a stop in windows, so the memory it holds stays bounded. The times are the same as planning it whole.
