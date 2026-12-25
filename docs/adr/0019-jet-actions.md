# Jet changes the map when asked

Jet used to answer in words only: the model never triggered anything. A visitor who asks to see the rain or to open a flight expects it to happen, so from this version Jet does it.

The page reads the usual phrasings itself, offline and at no cost. For the others, the model may reply with one action from a closed list: weather layers, aircraft filters, filter reset, opening a flight or an airport. The page checks every field against that list and refuses anything else. Every change to the map is reversible, and Jet offers Undo for filters and weather. The model cannot run code, follow a link, or change settings or saved data.

The Worker offers the list only to a page that says it can carry actions out, so an older tab keeps getting words, and only when the question does not ask how or why.

The observations sent to the model include names published by third parties. The worst a crafted name could do is propose one of these reversible changes.
