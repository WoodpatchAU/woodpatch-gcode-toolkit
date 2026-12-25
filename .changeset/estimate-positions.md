---
'@woodpatch/gcode-core': minor
'@woodpatch/gcode-db': minor
'@woodpatch/gcode-server': minor
---

An estimate doesn't time a move it can't place (ADR-0056).

- Core:
  - `TravelFrame.atWork` lists the axes that end at a work position.
  - The estimator reports `POSITION_UNKNOWN` for a move between frames whose distance depends on an offset nobody gave (G53 and the moves around it, a Masso G28 to an unknown home, a G30 to an unknown parking position).
  - `EstimateMachine.assumedWorkOffset` places such moves, and the result says `workOffsetAssumed`.
- Machine record revision 3 adds `positions` (`home`, `park`, `assumedWorkOffset`).
- Server:
  - The record's positions are passed on.
  - The response gains `estimate.overheadsUnset`, always present, and `estimate.workOffsetAssumed`.
  - Price automatically only when `overheadsUnset` is empty.
