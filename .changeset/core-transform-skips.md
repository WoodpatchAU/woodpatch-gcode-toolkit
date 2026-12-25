---
'@woodpatch/gcode-core': patch
---

Transforms and lines that may not run:

- Arcs-to-lines refuses an arc in the lines a Masso M66 skips, or after an M66 whose S isn't a count of lines.
- It writes G2/G3 on a modal arc the preview didn't run, after a converted one, or refuses where control flow hides which.
- Rotate, mirror and scale refuse a move that relies on a position from before a work offset or tool length change, on an axis they reshape.
- A spindle override on a range of lines restores the original speed after it, and refuses where the speed in force can't be known.
