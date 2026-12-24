---
'@woodpatch/gcode-server': patch
---

Identical `/estimate` requests in flight at once share one worker run instead of each
taking a worker. They're keyed exactly as the response cache is: scope, G-code, record,
build and day, so requests from different scopes never join. A request that joins is
logged with `joined: true`. The shared run is dropped while still queued only when every
caller waiting on it has gone, and its entry is removed the moment it settles, so a
failure is never handed to a later request.
