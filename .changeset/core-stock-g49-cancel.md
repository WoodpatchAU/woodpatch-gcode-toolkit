---
'@woodpatch/gcode-core': patch
---

The stock check no longer passes rapids after a G49 that cancels a tool length the
program applied (G43): Z is then the spindle's reference point, and the tip is lower by
the tool's length. From there until the next G43, `TravelFrame.work` gives Z a frame of
its own and those rapids are counted in `STOCK_NOT_CHECKED`. A G49 in the header, before
any G43, still keeps the work frame. `TravelFrame.ids` is unchanged (ADR-0054).
