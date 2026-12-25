---
'@woodpatch/gcode-core': minor
---

Units conversion measures a G91 canned cycle's R from where its run of cycles began, as the
controller does, so a restated R inside a run converts instead of being refused. The
interpreter's modal state gains `cycleSeriesOpen`. A motion code or a cycle's R inside an
M66 range is refused only where a G91 cycle can still read it.
