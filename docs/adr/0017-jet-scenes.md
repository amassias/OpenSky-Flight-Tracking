# Jet acts out what it is doing

Jet, the map assistant, only tilted its head, so visitors could not tell one state from another. It now plays a scene for each kind of task (searching, weather, airport, filtering, answering, landing, waiting, offline), with a prop and a short caption, after the way Meta's Muse changes activity with the request.

This breaks two rules in DESIGN.md for Jet only: its scenes loop, and its body uses soft gradients. The rest of the interface keeps both rules. The scenes live inside the open panel, the dock icon is unchanged, and `prefers-reduced-motion` stops every one of them.

A command that closes the panel now waits 1.1 s so the scene can be seen. With reduced motion there is no wait.

While an answer is on its way, a small Jet logo circles beside the text and says what is being read. It loops for the same reason the scenes do, and stands still with reduced motion.

Jet's words, captions included, live in `src/features/jet/` rather than in the shared translation files. They load with the panel, which keeps them out of the first bundle and its 95 kB budget.
