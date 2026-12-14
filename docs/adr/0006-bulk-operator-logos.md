# 0006: Import operator logos from pinned bulk catalogues

Status: accepted, 2026-10-18.

## Decision

Keep existing validated IATA logos and exclusions. Add local, directly ICAO-indexed marks through a repeatable development command, using immutable source archives and committed hashes. No runtime lookup, periodic job or manual per-airline search is required. Prefer the ICAO-named source; the secondary source requires an unambiguous assignment from SkyTrace's code table. Retain source documentation and trademark attribution.

## Consequences

Non-IATA operators can have a mark without inventing a ticket designator. Local assets remove the CDN dependency for newly covered operators. Pillow is a development dependency for actual PNG decoding, integrity/dimension checks and blank-image detection; SVGs use a restrictive static-vector validator. Provenance remains outside the compact runtime table. Preserve protected wrong-code/placeholder exclusions even if another source offers an image. Unavailable sources abort before changing generated outputs; individual bad images are reported and skipped. The source catalogues are snapshots with possible stale branding, not an authoritative live operator registry. Coverage is intentionally incomplete when identity is uncertain.

The reviewed ICAO catalogue (`data/airline-logo-reviewed.json`) records visual checks against an operator's brand when a shared ticket code or an excluded CDN image prevents a bulk match. Store each original PNG in `public/airline-logos/operators/`, record its HTTPS source and SHA-256, and add its code to `REVIEWED_OPERATORS` in `src/shared/aircraftIdentity.ts`. Run `python3 scripts/check_airline_logos.py` to check the catalogue and its index. The map prefers these ICAO entries and preserves exclusions on the original IATA images. Airline marks remain the property of their respective owners.

Use the site's global and local traffic feeds to find uncovered ICAO designators. Look up the current operator independently of the image, since a fleet tracker, the IATA table and older archives can disagree about a reused designator. Record the identity source and the date of the visual check alongside the image source. Marks for commercial charter and cargo operators follow the same checks as passenger airlines.
