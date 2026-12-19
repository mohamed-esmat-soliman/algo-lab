/* Algorithms as generators.
 *
 * Every algorithm here is a generator that yields primitive operations and
 * mutates nothing outside itself. The visualiser records those operations,
 * then replays them to draw any frame. Keeping the algorithms free of DOM
 * and timing code is what makes step-backwards possible at all.
 *
 * Operation shapes
 *   sorting      { type: 'compare', i, j } | { type: 'swap', i, j }
 *                { type: 'write', i, value } | { type: 'mark', i } | { type: 'done' }
 *   pathfinding  { type: 'visit', i, dist } | { type: 'frontier', i }
 *                { type: 'path', i } | { type: 'done', found, cost }
 */

/* ------------------------------------------------------------------ */
/* Sorting                                                            */
/* ------------------------------------------------------------------ */

export function* bubbleSort(a) {
  const n = a.length;
  for (let end = n - 1; end > 0; end--) {
    let swapped = false;
    for (let j = 0; j < end; j++) {
      yield { type: 'compare', i: j, j: j + 1 };
      if (a[j] > a[j + 1]) {
        [a[j], a[j + 1]] = [a[j + 1], a[j]];
        yield { type: 'swap', i: j, j: j + 1 };
        swapped = true;
      }
    }
    yield { type: 'mark', i: end };
    if (!swapped) break;
  }
  yield { type: 'mark', i: 0 };
  yield { type: 'done' };
}

export function* insertionSort(a) {
  const n = a.length;
  for (let i = 1; i < n; i++) {
    const key = a[i];
    let j = i - 1;
    while (j >= 0) {
      yield { type: 'compare', i: j, j: i };
      if (a[j] <= key) break;
      a[j + 1] = a[j];
      yield { type: 'write', i: j + 1, value: a[j] };
      j--;
    }
    a[j + 1] = key;
    yield { type: 'write', i: j + 1, value: key };
  }
  yield { type: 'done' };
}

export function* selectionSort(a) {
  const n = a.length;
  for (let i = 0; i < n - 1; i++) {
    let min = i;
    for (let j = i + 1; j < n; j++) {
      yield { type: 'compare', i: j, j: min };
      if (a[j] < a[min]) min = j;
    }
    if (min !== i) {
      [a[i], a[min]] = [a[min], a[i]];
      yield { type: 'swap', i, j: min };
    }
    yield { type: 'mark', i };
  }
  yield { type: 'mark', i: n - 1 };
  yield { type: 'done' };
}

function* mergeRange(a, buffer, lo, hi) {
  if (lo >= hi) return;
  const mid = (lo + hi) >> 1;
  yield* mergeRange(a, buffer, lo, mid);
  yield* mergeRange(a, buffer, mid + 1, hi);

  for (let k = lo; k <= hi; k++) buffer[k] = a[k];

  let left = lo;
  let right = mid + 1;
  for (let k = lo; k <= hi; k++) {
    let takeLeft;
    if (left > mid) {
      takeLeft = false;
    } else if (right > hi) {
      takeLeft = true;
    } else {
      yield { type: 'compare', i: left, j: right };
      takeLeft = buffer[left] <= buffer[right];
    }
    a[k] = takeLeft ? buffer[left++] : buffer[right++];
    yield { type: 'write', i: k, value: a[k] };
  }
}

export function* mergeSort(a) {
  yield* mergeRange(a, new Array(a.length), 0, a.length - 1);
  yield { type: 'done' };
}

function* quickRange(a, lo, hi) {
  if (lo > hi) return;
  if (lo === hi) {
    yield { type: 'mark', i: lo };
    return;
  }
  const pivot = a[hi];
  yield { type: 'mark', i: hi };
  let store = lo;
  for (let j = lo; j < hi; j++) {
    yield { type: 'compare', i: j, j: hi };
    if (a[j] < pivot) {
      if (j !== store) {
        [a[store], a[j]] = [a[j], a[store]];
        yield { type: 'swap', i: store, j };
      }
      store++;
    }
  }
  if (store !== hi) {
    [a[store], a[hi]] = [a[hi], a[store]];
    yield { type: 'swap', i: store, j: hi };
  }
  yield { type: 'mark', i: store };
  yield* quickRange(a, lo, store - 1);
  yield* quickRange(a, store + 1, hi);
}

export function* quickSort(a) {
  yield* quickRange(a, 0, a.length - 1);
  yield { type: 'done' };
}

function* siftDown(a, root, end) {
  while (true) {
    let child = 2 * root + 1;
    if (child >= end) return;
    if (child + 1 < end) {
      yield { type: 'compare', i: child, j: child + 1 };
      if (a[child] < a[child + 1]) child++;
    }
    yield { type: 'compare', i: root, j: child };
    if (a[root] < a[child]) {
      [a[root], a[child]] = [a[child], a[root]];
      yield { type: 'swap', i: root, j: child };
      root = child;
    } else {
      return;
    }
  }
}

export function* heapSort(a) {
  const n = a.length;
  for (let i = (n >> 1) - 1; i >= 0; i--) yield* siftDown(a, i, n);
  for (let end = n - 1; end > 0; end--) {
    [a[0], a[end]] = [a[end], a[0]];
    yield { type: 'swap', i: 0, j: end };
    yield { type: 'mark', i: end };
    yield* siftDown(a, 0, end);
  }
  yield { type: 'mark', i: 0 };
  yield { type: 'done' };
}

export const SORTERS = {
  bubble: {
    name: 'Bubble sort',
    run: bubbleSort,
    best: 'n', average: 'n\u00B2', worst: 'n\u00B2', space: '1', stable: true,
    note: 'Stops early when a pass makes no swaps, so a sorted input costs one pass.'
  },
  insertion: {
    name: 'Insertion sort',
    run: insertionSort,
    best: 'n', average: 'n\u00B2', worst: 'n\u00B2', space: '1', stable: true,
    note: 'Fast on nearly sorted data, which is why real libraries switch to it for small ranges.'
  },
  selection: {
    name: 'Selection sort',
    run: selectionSort,
    best: 'n\u00B2', average: 'n\u00B2', worst: 'n\u00B2', space: '1', stable: false,
    note: 'Always the same number of comparisons, but at most n - 1 swaps.'
  },
  merge: {
    name: 'Merge sort',
    run: mergeSort,
    best: 'n log n', average: 'n log n', worst: 'n log n', space: 'n', stable: true,
    note: 'Predictable and stable; the price is an extra buffer of n elements.'
  },
  quick: {
    name: 'Quicksort',
    run: quickSort,
    best: 'n log n', average: 'n log n', worst: 'n\u00B2', space: 'log n', stable: false,
    note: 'Lomuto partition with the last element as pivot, so already sorted input is the worst case.'
  },
  heap: {
    name: 'Heapsort',
    run: heapSort,
    best: 'n log n', average: 'n log n', worst: 'n log n', space: '1', stable: false,
    note: 'In place and worst-case n log n, but jumps around memory, so it is cache-unfriendly.'
  }
};

/** Run a sort and count the primitive operations it performed. */
export function measureSort(kind, input) {
  const array = input.slice();
  const counts = { compare: 0, write: 0 };
  for (const op of SORTERS[kind].run(array)) {
    if (op.type === 'compare') counts.compare++;
    else if (op.type === 'swap' || op.type === 'write') counts.write++;
  }
  return counts;
}

/** Deterministic pseudo-random array, so the page renders the same numbers twice. */
export function makeArray(size, shape = 'random', seed = 1) {
  let state = seed * 2654435761 % 4294967296;
  const rand = () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
  const values = Array.from({ length: size }, (_, i) => i + 1);

  if (shape === 'reversed') return values.reverse();
  if (shape === 'nearly') {
    for (let i = 0; i < size; i++) values[i] = i + 1;
    for (let k = 0; k < Math.max(2, Math.round(size * 0.08)); k++) {
      const i = Math.floor(rand() * size);
      const j = Math.min(size - 1, i + 1 + Math.floor(rand() * 2));
      [values[i], values[j]] = [values[j], values[i]];
    }
    return values;
  }
  if (shape === 'few') {
    const buckets = [0.2, 0.4, 0.6, 0.8, 1];
    return values.map(() => Math.round(buckets[Math.floor(rand() * buckets.length)] * size));
  }
  for (let i = size - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [values[i], values[j]] = [values[j], values[i]];
  }
  return values;
}

/* ------------------------------------------------------------------ */
/* Pathfinding                                                        */
/* ------------------------------------------------------------------ */

export const CELL = { EMPTY: 0, WALL: 1, MUD: 2 };
export const MUD_COST = 6;

export function makeGrid(cols, rows) {
  return { cols, rows, cells: new Uint8Array(cols * rows) };
}

export const index = (grid, x, y) => y * grid.cols + x;
export const xy = (grid, i) => ({ x: i % grid.cols, y: Math.floor(i / grid.cols) });

function cellCost(grid, i) {
  return grid.cells[i] === CELL.MUD ? MUD_COST : 1;
}

function* neighbours(grid, i) {
  const { x, y } = xy(grid, i);
  // Fixed order keeps the animation readable: up, right, down, left.
  if (y > 0) yield index(grid, x, y - 1);
  if (x < grid.cols - 1) yield index(grid, x + 1, y);
  if (y < grid.rows - 1) yield index(grid, x, y + 1);
  if (x > 0) yield index(grid, x - 1, y);
}

function* tracePath(grid, cameFrom, start, goal) {
  if (start !== goal && !cameFrom.has(goal)) {
    yield { type: 'done', found: false, cost: 0 };
    return;
  }
  const path = [];
  let node = goal;
  while (node !== undefined) {
    path.push(node);
    if (node === start) break;
    node = cameFrom.get(node);
  }
  path.reverse();
  let cost = 0;
  for (let k = 0; k < path.length; k++) {
    if (k > 0) cost += cellCost(grid, path[k]);
    yield { type: 'path', i: path[k] };
  }
  yield { type: 'done', found: true, cost };
}

export function* breadthFirst(grid, start, goal) {
  const cameFrom = new Map();
  const seen = new Set([start]);
  const queue = [start];
  let visited = 0;

  while (queue.length) {
    const current = queue.shift();
    visited++;
    yield { type: 'visit', i: current, dist: visited };
    if (current === goal) break;
    for (const next of neighbours(grid, current)) {
      if (seen.has(next) || grid.cells[next] === CELL.WALL) continue;
      seen.add(next);
      cameFrom.set(next, current);
      queue.push(next);
      yield { type: 'frontier', i: next };
    }
  }
  yield* tracePath(grid, cameFrom, start, goal);
}

export function* depthFirst(grid, start, goal) {
  const cameFrom = new Map();
  const seen = new Set([start]);
  const stack = [start];
  let visited = 0;

  while (stack.length) {
    const current = stack.pop();
    visited++;
    yield { type: 'visit', i: current, dist: visited };
    if (current === goal) break;
    for (const next of neighbours(grid, current)) {
      if (seen.has(next) || grid.cells[next] === CELL.WALL) continue;
      seen.add(next);
      cameFrom.set(next, current);
      stack.push(next);
      yield { type: 'frontier', i: next };
    }
  }
  yield* tracePath(grid, cameFrom, start, goal);
}

/* A tiny binary heap, so the priority-queue algorithms do not need a library. */
class MinHeap {
  constructor() { this.items = []; }
  get size() { return this.items.length; }
  push(node, priority) {
    const items = this.items;
    items.push({ node, priority });
    let i = items.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (items[parent].priority <= items[i].priority) break;
      [items[parent], items[i]] = [items[i], items[parent]];
      i = parent;
    }
  }
  pop() {
    const items = this.items;
    const top = items[0];
    const last = items.pop();
    if (items.length) {
      items[0] = last;
      let i = 0;
      while (true) {
        const left = 2 * i + 1;
        const right = left + 1;
        let smallest = i;
        if (left < items.length && items[left].priority < items[smallest].priority) smallest = left;
        if (right < items.length && items[right].priority < items[smallest].priority) smallest = right;
        if (smallest === i) break;
        [items[i], items[smallest]] = [items[smallest], items[i]];
        i = smallest;
      }
    }
    return top;
  }
}

function* bestFirst(grid, start, goal, heuristic) {
  const cameFrom = new Map();
  const best = new Map([[start, 0]]);
  const heap = new MinHeap();
  const settled = new Set();
  const goalPoint = xy(grid, goal);
  const estimate = (i) => {
    if (!heuristic) return 0;
    const { x, y } = xy(grid, i);
    return (Math.abs(x - goalPoint.x) + Math.abs(y - goalPoint.y));
  };

  heap.push(start, estimate(start));
  let visited = 0;

  while (heap.size) {
    const { node: current } = heap.pop();
    if (settled.has(current)) continue;
    settled.add(current);
    visited++;
    yield { type: 'visit', i: current, dist: best.get(current) };
    if (current === goal) break;

    for (const next of neighbours(grid, current)) {
      if (grid.cells[next] === CELL.WALL || settled.has(next)) continue;
      const candidate = best.get(current) + cellCost(grid, next);
      if (best.has(next) && candidate >= best.get(next)) continue;
      best.set(next, candidate);
      cameFrom.set(next, current);
      heap.push(next, candidate + estimate(next));
      yield { type: 'frontier', i: next };
    }
  }
  yield* tracePath(grid, cameFrom, start, goal);
}

export const dijkstra = (grid, start, goal) => bestFirst(grid, start, goal, false);
export const aStar = (grid, start, goal) => bestFirst(grid, start, goal, true);

export const PATHFINDERS = {
  bfs: {
    name: 'Breadth-first search',
    run: breadthFirst,
    optimal: 'Fewest steps',
    weighted: false,
    note: 'Explores in rings. With mud on the board it finds the path with the fewest cells, not the cheapest one.'
  },
  dfs: {
    name: 'Depth-first search',
    run: depthFirst,
    optimal: 'No',
    weighted: false,
    note: 'Dives down one corridor to the end before trying anything else. Fast on open boards, wrong on mazes.'
  },
  dijkstra: {
    name: 'Dijkstra',
    run: dijkstra,
    optimal: 'Cheapest path',
    weighted: true,
    note: 'Settles the cheapest unvisited node each time, so it respects the cost of mud.'
  },
  astar: {
    name: 'A*',
    run: aStar,
    optimal: 'Cheapest path',
    weighted: true,
    note: 'Dijkstra plus a Manhattan estimate of the distance left, so it leans towards the goal.'
  }
};
