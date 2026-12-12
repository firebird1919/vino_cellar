# Wine Cellar & Tasting Journal

A personal wine cellar manager + tasting journal, built as a Muse Space
(fullstack web artifact: React client, TypeScript server actions, SQLite via
Drizzle migrations).

## What it does

- **Cellar inventory** — producer, wine, vintage, region, varietal, quantity,
  bottle size, price/source, drink window, tags, label-photo link;
  search/filter/sort and saved filters.
- **Pending deliveries** — ordered-but-not-received bottles; one tap marks a
  delivery received and auto-assigns open slots.
- **Slot map** — front-elevation view of an example two-fridge cellar
  (Vinotemp EL-142SDST dual-zone coolers, Left/Right, 15 shelves each: upper 7×11, lower 6×11 + 2 half-display
  ×6, ~155 bottles per unit). Slot addresses like `R-U3-07`. Example setpoints seeded (editable):
  Right-upper 51°F for whites, other zones 55°F; whites/sparkling/rosé
  auto-place in Right-upper, everything else in the 55°F zones. Bins, cases,
  and racks can be added as extra storage; manual temperature/humidity log.
- **Drink at peak** — segmented too-young / in-window / past-peak timeline per
  wine with a Today marker and status pills, sorted by urgency.
- **Diversification analytics** — region/grape/type/vintage mix, spending and
  consumption trends, concentration notes (descriptive only).
- **Tasting journal** — date, place, companions, occasion, rating, notes,
  pairing; opening a cellar bottle decrements inventory, frees its slot, and
  logs the entry in one step.
- **Saved lists / wishlist**, recent activity feed, CSV import/export,
  wine-list export.
- **AI connector concept** — Muse operates the cellar from chat via declared
  server actions (add bottle/delivery, mark received + assign slots, find a
  bottle, drink-now list, log a tasting, analytics, wishlist, climate
  readings), so one sentence does the logging. Label/receipt/case photos are
  sent to Muse in chat and logged from there.

Default priorities (editable): know what I have, drink every bottle at its
peak, diversify my collection.

## Layout

- `app/client/` — React client (`src/App.tsx` is the whole UI)
- `app/server/` — declared actions (`src/actions.ts`) and schema
  (`src/schema.ts`)
- `app/drizzle/` — SQLite migrations
- `app/space.json` — Space metadata

## Notes

- Starts empty: no bottle inventory is included. The two cabinets are created
  by the `setupCabinets` action.
- Not built (deliberately not faked): market values, critic scores,
  barcode/NFC labels, 3D cellar model, menu scanning, sharing.
- Inspired by the AI-assisted cellar-logging concept in
  [@clayfu.wine's post](https://www.instagram.com/p/DgtBf5RARoC/) and by
  studying the InVintory app's UI; no third-party branding or copy is used.
