# Algo Lab — sorting and pathfinding, step by step

An algorithm visualiser that renders six sorting algorithms and four pathfinding algorithms on a
canvas, with playback you control: play, pause, step forward, step backward, jump to the end and a
speed slider.

**Live demo:** https://mohamed-esmat-soliman.github.io/algo-lab/

No frameworks, no build step, no dependencies. It is plain HTML, CSS and ES modules.

## What it does

**Sorting.** Bubble, insertion, selection, merge, quicksort and heapsort, drawn as bars. You pick the
algorithm, the array size (8 to 140) and the input shape (random, nearly sorted, reversed, few unique
values). The counters show comparisons, swaps and writes as the run progresses, and the amber pair
is the comparison being made right now.

**Pathfinding.** Breadth-first search, depth-first search, Dijkstra and A* on a grid you draw with
the mouse or a finger. There are three brushes: wall, mud (cost 6 to enter) and erase. Start and end
move by dragging them. The mud is the interesting part: breadth-first search finds the path with the
fewest cells and walks straight through the expensive mud, while Dijkstra and A* find the cheapest
path and go around it. That difference is the whole reason weighted search exists, and you can see it
in one run.

**Complexity, measured.** The table under the visualiser is not copied from a textbook. On page load
the app runs every sorting algorithm on random arrays of 100 and 200 elements and counts the actual
comparisons, then shows the measured growth factor when the input doubles: about ×2 for the
n log n algorithms and about ×4 for the quadratic ones. The chart plots comparisons against input
size for all six.

## How to run it

Any static server works, because ES modules cannot be loaded from `file://`:

```bash
python3 -m http.server 8000
# then open http://localhost:8000/
```

Or just open the GitHub Pages link above.

Keyboard: `space` plays or pauses, `←` and `→` step, `r` resets.

## Technical decisions

**Algorithms are generators, not functions that draw.** Each algorithm is a generator that yields
primitive operations (`compare`, `swap`, `write`, `visit`, `frontier`, `path`) and never touches the
DOM. That separation is what makes the rest possible: recording a run is `Array.from(generator)`, and
the UI has no idea how the algorithm works.

**Playback is a replay, not a list of snapshots.** To show step *k*, the renderer starts from the
original input and replays operations 1 to *k*. Stepping backwards is the same operation as stepping
forwards, memory stays flat no matter how long the run is, and there is no second code path that can
drift out of sync with the first. For a 140-element bubble sort that is roughly 19,000 operations,
and replaying them costs well under a frame.

**Canvas is sized from CSS, not from constants.** Every draw calls `getBoundingClientRect()`, sets the
backing store to `cssSize × devicePixelRatio` and scales the context, so the visualisation is sharp on
a phone and after a resize without any hard-coded pixel sizes. A `ResizeObserver`-style resize handler
rebuilds the grid geometry when the width changes.

**Two queues, one priority queue.** The pathfinding algorithms share the same neighbour function and
the same path tracer, so the only thing that differs is the frontier: an array for breadth-first, a
stack for depth-first, and a hand-written binary min-heap for Dijkstra and A*. A* is Dijkstra plus a
Manhattan heuristic, written as one function with a flag, which keeps the difference between them
visible in eight lines instead of two copies of the same code.

**Deterministic inputs.** `makeArray` uses a seeded linear congruential generator, so the array you see
for size 40 is the same array every time you reload. Reproducible screenshots and reproducible
measurements are worth the ten lines.

## What was hard

- **Merge sort on a single array.** Textbook merge sort allocates a new array per merge. To animate it
  as writes into the same bars, the implementation copies the range into a buffer, merges back into
  the original array, and reports each write with the value it wrote. The operation list therefore
  carries values, not just indices, which is what lets the renderer replay it without running the
  algorithm again.
- **Writes versus swaps.** A swap is two writes, and the counters only look believable when that is
  counted consistently across six algorithms with different write patterns.
- **Keeping the grid usable on a phone.** Cells have to stay big enough to tap. The grid derives its
  column count from the canvas aspect ratio and clamps it, and the canvas uses `touch-action: none`
  with pointer events so a drag paints instead of scrolling the page.
- **Making the measured numbers honest.** The first version measured comparisons inside the animating
  generator, which counted steps from the playback too. Measurement now runs a separate, silent pass
  over the same generator with no rendering involved.

## Project layout

```
index.html          markup and the complexity table shell
styles.css          theme, layout, responsive rules
js/algorithms.js    the algorithms as generators, plus measurement helpers
js/app.js           playback, canvas rendering, controls, complexity panel
```

## Licence

MIT.
