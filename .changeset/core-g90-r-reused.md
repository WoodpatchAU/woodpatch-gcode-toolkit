---
'@woodpatch/gcode-core': minor
---

Units conversion converts a G91 canned cycle that reuses an R given under G90, where the
controller is known to keep the number (LinuxCNC). The interpreter rules gain
`cycleRAcrossModes`; for Masso it is `untested`, so there it is still refused.
