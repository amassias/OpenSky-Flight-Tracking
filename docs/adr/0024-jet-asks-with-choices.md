# Jet reads mistyped questions and asks with choices

"Open up chales de gaulles airport" was answered "I couldn't find that airport". The rules only knew "open", the airport search needed exact names, and Jet gave up before asking the model.

**Decision.** A question goes through three steps.

1. `understand.ts` puts it in the words the rules know: one verb to open things, common words spelled right. The conversation keeps what was typed.
2. When no airport has the name asked for, `/api/search-airports` compares it by spelling and by sound. `close` means one airport stands out, and Jet uses it. `similar` means several could be meant, and Jet never picks one.
3. When Jet hesitates it shows two to five answers as buttons. A press asks the same question again with the airport's code in place of the doubtful name. The model can ask in the same way with `{"do":"ask"}`, which the Worker and the page both check.

A few words typed alone, such as "pilote", may be about anything: a place they only resemble is offered, never opened.

**Model.** Gemma 4 26B replaces Mistral Small 3.1. On the same two questions it answered as well as gpt-oss-120b, about twice as fast and for under a third of the free daily allocation. This was a small sample: five real requests in all.

**Cost.** Comparing names takes about 30 ms on the server and happens only when no name matches. Results are cached.
