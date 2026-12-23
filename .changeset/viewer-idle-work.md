---
'@woodpatch/gcode-viewer': minor
---

Less idle work. `GcodeView2D` draws nothing while hidden, and caches everything under
the highlight, so a highlight change copies one layer and draws one line's segments
instead of the whole program. `GcodeViewer.setPaused(paused)` stops 3D rendering while
something covers the view. The 3D ghost has no colour buffer, and is moved, not built
again, when a new program arrives over the same ghost. `buildSegments` takes
`{ colors: false }` for a one-colour path.
