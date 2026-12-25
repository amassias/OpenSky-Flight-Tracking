# Jet is told what SkyTrace is and what the screen shows

Jet's online model only received airport codes, a count of visible aircraft and a few flight values, so it answered "I don't know" to most questions about the screen or the site. Each request now carries the flight in words, a summary of the visible traffic and, when the question is about the open airport, its weather and next observed movements. The Worker adds at most two facts about SkyTrace, chosen by keyword, and limits answers to aviation and SkyTrace.

The facts live in the Worker so that a visitor cannot change them. Keyword matching was chosen over a vector index: there are ten facts, and the free allowance is better spent on the answer. A longer prompt means fewer questions per day within that allowance. Text from the model still triggers no action.

A question about the weather or the movements of a place reads that airport's feeds, whether or not it is open. The place comes from the airport search, and a partial match is refused: before 2.7.0 "Ouvre Orly" could open Canberra, because the search returned its first twelve matches unranked and Jet took the largest.

The Worker also holds round figures for fifteen aircraft families, sent only when the question names one or is about the aircraft on screen. The free models confuse close types, and gave the 737 a wider cabin than the A320.
