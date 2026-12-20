# 0014. Keep known world positions when zooming into local coverage

Status: accepted

## Context

The map switches to the local ADS-B feed at close zoom. An aircraft can appear in the world snapshot and be missing from the first local answer because these feeds have different receiver coverage. Treating every local omission as a departure made delayed markers disappear as soon as the user zoomed in.

## Decision

Reuse the latest world snapshot already downloaded by the browser for up to five minutes after receipt at close zoom. The fallback stays separate from the local viewport cache. Local requests keep their existing cadence. A close-zoom page that has never loaded a world snapshot continues to use the local feed.

Keep each fix’s original observation time and use the newer known position, including when it places the aircraft outside the view. Local omissions still remove local-only rows from refreshed tiles. The existing delayed marker and projection rules continue to apply.

## Consequences

An aircraft may remain visible at its last reported position while local receivers have no signal. It can disappear when the fallback expires, a newer observation places it outside the view, or the next world publication no longer lists it.
