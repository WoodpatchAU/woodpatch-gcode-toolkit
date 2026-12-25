---
'@woodpatch/gcode-core': patch
---

Feed and spindle overrides refuse a program that taps or cuts a thread, where the feed
is tied to the spindle speed. A scaled feed is written with enough decimals to stay
within 0.01% of its value.
