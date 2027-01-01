# Why Natino can't be 100× faster with 50× less code

Measured on 21 December 2026 with 2,009 test notes, in dark mode with the sidebar open, in Chromium on the Mac. The Mac app uses Apple's WebKit engine, so its exact numbers will differ. The arguments don't depend on them.

## Part 1: 50× less code

Natino's own code (pages, styles and scripts, without fonts, pictures or the Mac wrapper) was 1,378,662 bytes. One fiftieth of that is **27,573 bytes**.

1. Every button, menu, setting and help text needs its words, and every icon needs its drawing. Those have to be stored somewhere.
2. Natino has about 1,375 different pieces of on-screen text (46,979 bytes) and 172 icon drawings (6,442 bytes). Together that is **53,421 bytes**.
3. 53,421 is almost twice 27,573.

Leaving out every word in `main.js`, which holds the long welcome notes, still leaves 42,401 bytes.

So the words and icons alone don't fit, before a single line that makes anything work. **50× less code with the same app is impossible.** ∎

*What about compressing it?* Squeezed as hard as possible, the words and icons still take 18,560 bytes. That leaves about 9,000 bytes for the editor, search, sync, encryption, reminders, graph, history and all the styling. The encryption file alone is 30,832 bytes. Compression also doesn't remove code, it only packs it.

*What about using a library?* That moves the code into someone else's file. The app would still load it, and it would usually be bigger.

The only way to get there is to remove features. 27 KB is roughly a plain text box with a list of notes.

## Part 2: 100× faster

1. A screen shows new pictures at fixed moments. An ordinary 60 Hz screen does it every **16.7 ms** (thousandths of a second). Nothing you do can show up sooner than the next picture.
2. For something to look 100× faster, it must have taken at least 100 pictures before: 100 × 16.7 ms = **1.67 seconds**.
3. The slowest everyday action measured in Natino took **0.33 seconds**. Drawing the first page in a browser tab that had already loaded it once took 0.08.

So none of those actions was slow enough to look 100× faster. The most anyone could ever see is 0.33 ÷ 0.0167 = **20×**, on the slowest one, and about 5× on that first page. **For everyday use, 100× faster is impossible to see.** ∎

A 120 Hz screen doubles those limits, to 40× and 10×. Still not 100×.

Not timed: launching the Mac app itself, importing, exporting, the graph and searching all text. The proof only covers what was measured.

## What was possible, and is done (build 227)

Old and new were run in turn, four times each, on the same notes. The ranges are the lowest and highest result. Lower is better.

| Action | Before | After | |
|---|---|---|---|
| Open Tasks (1,000 to-dos) | 325–330 ms | 73–81 ms | 4× faster |
| Open the search palette | 115–120 ms | 60–61 ms | 2× |
| Open Settings | 127–139 ms * | 73–75 ms | 1.8× |
| Go Home | 81–83 ms | 46–47 ms | 1.8× |
| Switch note | 82–83 ms | 58–60 ms | 1.4× |
| Restyle the whole app | 64–66 ms | 43–45 ms | 1.5× |

\* One of the four old runs read 10.5 ms. It is left out as a misread, since the other three agree.

- **Dark mode was twice as slow as light at drawing long lists.** Three rules for colouring code were checked against every element in the app. They now apply to code blocks only.
- **My to-dos drew every to-do at once.** It now draws about 300 and offers Show more, like the other Tasks views.
- **Going Home measured the page three times.** It now does fewer passes.
- **13% of the main stylesheet did nothing** (46 KB): older redesigns fully overridden by newer ones. It is gone.

The old and new stylesheets were compared on every element in 239 states (every theme and layout, each screen, phone to desktop sizes), with and without hover. There were 0 differences, and the check did catch a rule removed on purpose. The code-colour change came afterwards and was checked by eye.

In total the code went from 1,378,662 to about 1,333,000 bytes, 3% less.

## What is still possible

- The sidebar and Tasks could draw only the rows on screen. With 964 notes unfolded in the sidebar, those rows were about 95% of the work of restyling the app (19.6 ms with them, 0.9 ms without). This is the biggest speed-up left, and it means rebuilding the sidebar list.
- Old features could go. That is the only thing that makes the code much smaller, and it is a choice about the app, not a trick.
