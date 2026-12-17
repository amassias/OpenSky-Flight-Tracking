# Show a data age only when the data is late

SkyTrace printed an age beside most positions and snapshots ("updated 2 min ago", "snapshot from 873 s ago"). Visitors read it as the site being behind, even when the position was a few seconds old.

The selected aircraft is now followed directly (every 5 s, in or out of view), and the interface says nothing while data is current. It speaks only when something is wrong: "Signal lost" after a minute without a position, "zoom in for live traffic" when the world view is late. Recorded and estimated values keep their labels (ADR 0002).

The cost: a visitor cannot read the exact age of a current position.
