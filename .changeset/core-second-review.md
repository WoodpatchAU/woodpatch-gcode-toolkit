---
'@woodpatch/gcode-core': patch
---

**Fixes from a second review of the transforms and of the work a program can cause.**
Nothing had been published to npm. The public playground ran the affected code until
these fixes reached `main` on 26 December 2026, and it now runs the fixed code.

Up to then, a transform could come back ok with a program that cuts in the wrong place.
If you transformed a program with the playground or the library before that date and
haven't run it yet, transform the original again with this version, and check the
result in the preview before cutting.

- **Move, rotate, mirror and scale** ignored lines a controller may skip (a `/` line
  where block delete is a switch, or the lines a Masso `M66 … S<n>` skips). A mode word
  on such a line (G90/G91, G20/G21) could leave later moves untranslated, or converted
  with the wrong unit factor. Every result is now run through the interpreter and
  compared, move by move, with the original's mapped moves.
- **Rotate, mirror and scale** after a work offset change (G54–G59.3) or a tool length
  change used a position from before it, for an axis the next move didn't name.
- **Arcs to lines** could break a Masso M66 skip count (its chords add lines), and could
  turn a later modal arc, one the preview didn't run, into a straight line.
- **A spindle override on a range of lines** left the scaled speed in force after the
  range.
- **Feed and spindle overrides** changed the thread pitch in tapping and threading,
  where the feed is tied to the spindle speed. A feed override could round a small feed
  wrongly, even to F0.

Hostile or very large input, which `SECURITY.md` asks to be reported privately:

- One canned-cycle line with a huge repeat count made `interpret()` throw.
- Arcs to lines could do unbounded work on a tiny file, and a tolerance near zero threw.
- The time estimate's memory grew with the number of arcs.
- The README now says how to run untrusted programs with limits ("Large or untrusted
  programs").

Each fix also has its own entry in this release, and a test for the case it fixes.
