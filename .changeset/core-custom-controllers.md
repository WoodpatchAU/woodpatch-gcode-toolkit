---
'@woodpatch/gcode-core': minor
---

Custom controllers: `customDialect(document)` builds a dialect from a small JSON document
that names a built-in controller and only the settings that differ (accepted codes,
whole-job checks, dwell units, canned-cycle details, arc tolerance and more). A document
with an unknown field, or a setting that doesn't fit its base, is refused, naming the
field. Results for a custom controller start with a `CONTROLLER_CUSTOM` note: its base,
which whole-job checks are off, the settings it gives, and its name. Built-in profiles gain `rulesRevision`, so that a
saved document can be told when its base has changed.
