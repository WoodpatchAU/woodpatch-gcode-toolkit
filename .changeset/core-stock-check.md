---
'@woodpatch/gcode-core': minor
---

`checkStock(steps, shapes, { toolRadius, startKnown })`: rapids that reach into the
stock. The operator supplies the stock as boxes (`StockBox`: lowest corner and size, in
the path's coordinates). A rapid is flagged where the tool, a vertical cylinder from
its tip up, is below a box's top over its footprint (`STOCK_RAPID_COLLISION`). Feed
moves are cutting and are never flagged; touching isn't a collision. Also
`checkStockMoves` (the same check on plain moves), `stockMoves` (a program's moves for it), `validateStock` and
`rapidHitsBox` (ADR-0054). Only positions in the program's starting work frame are
judged: a rapid ending after G55, G92 or G53, or under cutter compensation, is counted
in one `STOCK_NOT_CHECKED` info diagnostic instead, and an axis the program hasn't
commanded yet isn't treated as a known place.
A tool length change (M6, G43, G49) doesn't set a move apart: `TravelFrame` gains
`work`, the per-axis work-frame id with tool length changes seen through, which the
stock check reads (it assumes the machine's tool lengths are set right). `ids`, which
the travel check reads, is unchanged.
