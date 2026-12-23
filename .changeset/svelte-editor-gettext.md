---
'@woodpatch/gcode-svelte': minor
---

`GcodeEditor` and `GcodeWorkbench`: text goes in through `value` and comes out through
`getText()` (via `bind:this`), which copies the document when asked, cached per
document. `value` is no longer bindable: edits don't flow back into it, so a keystroke
no longer copies the whole document (over 100 ms on a 25 MB program).
`onchange({ version, length })` says that the text changed, and `setText(text)` reloads
text equal to the last `value`. Hosts read `getText()` to save, download, check or send.
