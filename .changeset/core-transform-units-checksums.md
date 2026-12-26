---
'@woodpatch/gcode-core': patch
---

Transforms:

- Move, rotate, mirror and scale take an optional `assume` ('mm' or 'inch') for a program that moves before it states its units, and warn (`TRANSFORM_UNITS_ASSUMED`) where a length in the op depended on it.
- An edited line's `*nn` checksum is recomputed, where it was right before the edit. `lineChecksum` is exported.
- A feed override on a range of lines, or on plunges or cuts only, refuses where a line a Masso M66 may skip feeds or sets the feed.
