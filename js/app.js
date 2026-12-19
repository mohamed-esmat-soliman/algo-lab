/* Algo Lab — UI, playback and rendering.
 *
 * The pattern in both visualisers is the same:
 *   1. record: run the algorithm generator and collect its operations
 *   2. replay: to show step k, replay operations 1..k on a copy of the input
 * No snapshots are stored, so memory stays flat no matter how long the run is.
 */

import {
  SORTERS, PATHFINDERS, makeArray, measureSort,
  makeGrid, index, xy, CELL, MUD_COST
} from './algorithms.js';

const $ = (id) => document.getElementById(id);
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ------------------------------------------------------------------ */
/* Canvas helpers                                                     */
/* ------------------------------------------------------------------ */

/** Size the backing store to the CSS box times the device pixel ratio. */
function fitCanvas(canvas) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const rect = canvas.getBoundingClientRect();
  const width = Math.max(1, Math.round(rect.width));
  const height = Math.max(1, Math.round(rect.height));
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, width, height };
}

const COLORS = {
  bar: '#28405a',
  barTop: '#3d6b96',
  compare: '#f5b544',
  write: '#2dd4bf',
  sorted: '#4a6b8a',
  gridEmpty: '#16212d',
  wall: '#3b4a5c',
  mud: '#5d4526',
  frontier: '#1d4f6b',
  path: '#f5b544',
  start: '#2dd4bf',
  goal: '#f87171'
};

/* ------------------------------------------------------------------ */
/* Sorting                                                            */
/* ------------------------------------------------------------------ */

const sort = {
  canvas: $('sort-canvas'),
  algorithm: 'bubble',
  shape: 'random',
  size: 40,
  speed: 8,
  initial: [],
  ops: [],
  index: 0,
  playing: false,
  frame: 0
};

function buildSortRun() {
  sort.initial = makeArray(sort.size, sort.shape, 11 + sort.size);
  const working = sort.initial.slice();
  sort.ops = Array.from(SORTERS[sort.algorithm].run(working));
  sort.index = 0;
  sort.playing = false;
  $('sort-play').textContent = 'Play';
  renderSort();
}

/** Replay the first `upto` operations on a fresh copy and draw the result. */
function renderSort() {
  const { ctx, width, height } = fitCanvas(sort.canvas);
  const array = sort.initial.slice();
  const marks = new Set();
  let compare = [];
  let writes = new Set();
  let comparisons = 0;
  let writeCount = 0;

  for (let k = 0; k < sort.index && k < sort.ops.length; k++) {
    const op = sort.ops[k];
    compare = [];
    writes = new Set();
    if (op.type === 'compare') {
      comparisons++;
      compare = [op.i, op.j];
    } else if (op.type === 'swap') {
      writeCount += 2;
      [array[op.i], array[op.j]] = [array[op.j], array[op.i]];
      writes.add(op.i).add(op.j);
    } else if (op.type === 'write') {
      writeCount++;
      array[op.i] = op.value;
      writes.add(op.i);
    } else if (op.type === 'mark') {
      marks.add(op.i);
    }
  }

  // Geometry
  const pad = 6;
  const chartHeight = height - 22;
  const max = Math.max(...sort.initial, 1);
  const slot = (width - pad * 2) / array.length;
  const barWidth = Math.max(1, slot - (array.length > 80 ? 0.6 : 1.6));

  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = 'rgba(255,255,255,0.04)';
  ctx.fillRect(0, chartHeight, width, 1);

  array.forEach((value, i) => {
    const barHeight = Math.max(2, (value / max) * (chartHeight - 8));
    const x = pad + i * slot;
    const y = chartHeight - barHeight;

    let fill = COLORS.bar;
    if (marks.has(i)) fill = COLORS.sorted;
    else if (writes.has(i)) fill = COLORS.write;
    if (compare.includes(i)) fill = COLORS.compare;

    ctx.fillStyle = fill;
    const radius = Math.min(3, barWidth / 2);
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, barWidth, barHeight, radius);
    else ctx.rect(x, y, barWidth, barHeight);
    ctx.fill();

    if (compare.includes(i)) {
      ctx.fillStyle = 'rgba(245,181,68,0.18)';
      ctx.fillRect(x - 1, 0, barWidth + 2, chartHeight);
    }
  });

  $('stat-compare').textContent = comparisons.toLocaleString();
  $('stat-write').textContent = writeCount.toLocaleString();
  $('stat-step').textContent = `${sort.index.toLocaleString()} / ${sort.ops.length.toLocaleString()}`;
  $('sort-back').disabled = sort.index === 0;
  $('sort-next').disabled = sort.index >= sort.ops.length;
}

function sortTick() {
  if (!sort.playing) return;
  const step = reduceMotion ? sort.ops.length : Math.max(1, Math.round(sort.speed * 0.7));
  sort.index = Math.min(sort.ops.length, sort.index + step);
  renderSort();
  if (sort.index >= sort.ops.length) {
    sort.playing = false;
    $('sort-play').textContent = 'Play again';
    return;
  }
  sort.frame = requestAnimationFrame(sortTick);
}

function toggleSortPlay() {
  if (sort.index >= sort.ops.length) sort.index = 0;
  sort.playing = !sort.playing;
  $('sort-play').textContent = sort.playing ? 'Pause' : 'Play';
  if (sort.playing) {
    cancelAnimationFrame(sort.frame);
    sort.frame = requestAnimationFrame(sortTick);
  }
}

/* ------------------------------------------------------------------ */
/* Pathfinding                                                        */
/* ------------------------------------------------------------------ */

const path = {
  canvas: $('path-canvas'),
  algorithm: 'bfs',
  brush: 'wall',
  speed: 8,
  cols: 0,
  rows: 0,
  grid: null,
  start: 0,
  goal: 0,
  ops: [],
  index: 0,
  playing: false,
  frame: 0,
  painting: false,
  dragging: null
};

function layoutPathGrid() {
  const rect = path.canvas.getBoundingClientRect();
  const aspect = rect.width / Math.max(rect.height, 1);
  const rows = 21;
  const cols = Math.max(14, Math.min(41, Math.round(rows * aspect)));
  const previous = path.grid;
  path.cols = cols;
  path.rows = rows;
  path.grid = makeGrid(cols, rows);

  if (previous && previous.cols === cols && previous.rows === rows) {
    path.grid.cells.set(previous.cells);
  } else {
    path.start = index(path.grid, 1, Math.floor(rows / 2));
    path.goal = index(path.grid, cols - 2, Math.floor(rows / 2));
  }
  path.ops = [];
  path.index = 0;
  path.playing = false;
  $('path-play').textContent = 'Play';
  renderPath();
}

function resetPathRun() {
  path.ops = [];
  path.index = 0;
  path.playing = false;
  $('path-play').textContent = 'Play';
  renderPath();
}

function buildPathRun() {
  if (path.grid.cells[path.start] === CELL.WALL) path.grid.cells[path.start] = CELL.EMPTY;
  if (path.grid.cells[path.goal] === CELL.WALL) path.grid.cells[path.goal] = CELL.EMPTY;
  const grid = {
    cols: path.grid.cols,
    rows: path.grid.rows,
    cells: path.grid.cells.slice()
  };
  path.ops = Array.from(PATHFINDERS[path.algorithm].run(grid, path.start, path.goal));
  path.index = 0;
  path.playing = false;
  $('path-play').textContent = 'Play';
  renderPath();
}

function renderPath() {
  const { ctx, width, height } = fitCanvas(path.canvas);
  const { cols, rows, cells } = path.grid;
  const size = Math.floor(Math.min(width / cols, height / rows));
  const originX = Math.floor((width - size * cols) / 2);
  const originY = Math.floor((height - size * rows) / 2);

  const visited = new Map();
  const frontier = new Set();
  const onPath = new Set();
  let maxDist = 1;

  for (let k = 0; k < path.index && k < path.ops.length; k++) {
    const op = path.ops[k];
    if (op.type === 'visit') {
      visited.set(op.i, op.dist);
      maxDist = Math.max(maxDist, op.dist);
    } else if (op.type === 'frontier') {
      frontier.add(op.i);
    } else if (op.type === 'path') {
      onPath.add(op.i);
    }
  }

  ctx.clearRect(0, 0, width, height);

  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const i = y * cols + x;
      const px = originX + x * size;
      const py = originY + y * size;
      const cell = cells[i];

      let fill = COLORS.gridEmpty;
      if (cell === CELL.WALL) fill = COLORS.wall;
      else if (cell === CELL.MUD) fill = COLORS.mud;
      else if (visited.has(i)) {
        const t = Math.min(1, visited.get(i) / maxDist);
        fill = `rgb(${18 + t * 30}, ${56 + t * 60}, ${74 + t * 60})`;
      } else if (frontier.has(i)) fill = COLORS.frontier;

      if (onPath.has(i)) fill = COLORS.path;

      ctx.fillStyle = fill;
      ctx.fillRect(px, py, size - 1, size - 1);

      if (cell === CELL.MUD && !onPath.has(i)) {
        ctx.fillStyle = 'rgba(255,255,255,0.07)';
        ctx.fillRect(px + 2, py + size - 6, size - 5, 2);
      }
    }
  }

  const marker = (i, color, label) => {
    const { x, y } = xy(path.grid, i);
    const cx = originX + x * size + size / 2;
    const cy = originY + y * size + size / 2;
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(4, size * 0.32), 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    if (size >= 14) {
      ctx.fillStyle = '#04231f';
      ctx.font = `600 ${Math.round(size * 0.42)}px ui-sans-serif, system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, cx, cy + 0.5);
    }
  };

  marker(path.start, COLORS.start, 'S');
  marker(path.goal, COLORS.goal, 'G');

  const done = path.ops.find((op) => op.type === 'done');
  const shownDone = path.ops.slice(0, path.index).some((op) => op.type === 'done');
  $('stat-visited').textContent = visited.size.toLocaleString();
  $('stat-frontier').textContent = frontier.size.toLocaleString();
  $('stat-cost').textContent = shownDone && done && done.found ? done.cost : '\u2014';
  $('path-back').disabled = path.index === 0;
  $('path-next').disabled = path.index >= path.ops.length;
}

function pathTick() {
  if (!path.playing) return;
  const step = reduceMotion ? path.ops.length : Math.max(1, Math.round(path.speed * 0.7));
  path.index = Math.min(path.ops.length, path.index + step);
  renderPath();
  if (path.index >= path.ops.length) {
    path.playing = false;
    $('path-play').textContent = 'Play again';
    return;
  }
  path.frame = requestAnimationFrame(pathTick);
}

function togglePathPlay() {
  if (!path.ops.length) buildPathRun();
  if (path.index >= path.ops.length) path.index = 0;
  path.playing = !path.playing;
  $('path-play').textContent = path.playing ? 'Pause' : 'Play';
  if (path.playing) {
    cancelAnimationFrame(path.frame);
    path.frame = requestAnimationFrame(pathTick);
  }
}

/* Painting and dragging on the grid */
function cellFromEvent(event) {
  const rect = path.canvas.getBoundingClientRect();
  const size = Math.floor(Math.min(rect.width / path.cols, rect.height / path.rows));
  const originX = (rect.width - size * path.cols) / 2;
  const originY = (rect.height - size * path.rows) / 2;
  const x = Math.floor((event.clientX - rect.left - originX) / size);
  const y = Math.floor((event.clientY - rect.top - originY) / size);
  if (x < 0 || y < 0 || x >= path.cols || y >= path.rows) return -1;
  return index(path.grid, x, y);
}

function paintCell(i) {
  if (i < 0 || i === path.start || i === path.goal) return;
  const value = path.brush === 'wall' ? CELL.WALL : path.brush === 'mud' ? CELL.MUD : CELL.EMPTY;
  if (path.grid.cells[i] === value) return;
  path.grid.cells[i] = value;
  resetPathRun();
}

path.canvas.addEventListener('pointerdown', (event) => {
  const i = cellFromEvent(event);
  if (i < 0) return;
  path.canvas.setPointerCapture(event.pointerId);
  if (i === path.start || i === path.goal) {
    path.dragging = i;
    return;
  }
  path.painting = true;
  paintCell(i);
});

path.canvas.addEventListener('pointermove', (event) => {
  if (!path.painting && path.dragging === null) return;
  const i = cellFromEvent(event);
  if (i < 0) return;
  if (path.dragging !== null) {
    if (i === path.start || i === path.goal) return;
    if (path.dragging === path.start) path.start = i;
    else path.goal = i;
    resetPathRun();
    return;
  }
  paintCell(i);
});

const endPaint = () => { path.painting = false; path.dragging = null; };
path.canvas.addEventListener('pointerup', endPaint);
path.canvas.addEventListener('pointercancel', endPaint);
path.canvas.addEventListener('pointerleave', endPaint);

function randomMaze() {
  const { cells } = path.grid;
  cells.fill(CELL.EMPTY);
  const density = 0.28;
  for (let i = 0; i < cells.length; i++) {
    if (i === path.start || i === path.goal) continue;
    if (Math.random() < density) cells[i] = CELL.WALL;
    else if (Math.random() < 0.07) cells[i] = CELL.MUD;
  }
  // Keep a corridor open around start and goal so a path always exists.
  const open = (i) => { if (cells[i] === CELL.WALL) cells[i] = CELL.EMPTY; };
  const s = xy(path.grid, path.start);
  const g = xy(path.grid, path.goal);
  for (let x = s.x; x <= g.x; x++) open(index(path.grid, x, s.y));
  for (let y = Math.min(s.y, g.y); y <= Math.max(s.y, g.y); y++) open(index(path.grid, g.x, y));
  resetPathRun();
}

/* ------------------------------------------------------------------ */
/* Complexity panel                                                   */
/* ------------------------------------------------------------------ */

const SERIES_COLORS = {
  bubble: '#f87171',
  insertion: '#f5b544',
  selection: '#a78bfa',
  merge: '#2dd4bf',
  quick: '#60a5fa',
  heap: '#4ade80'
};

const SIZES = [25, 50, 75, 100, 150, 200];

function buildComplexityPanel() {
  const body = $('complexity-table').querySelector('tbody');
  const rows = Object.entries(SORTERS).map(([key, sorter]) => {
    const atHundred = measureSort(key, makeArray(100, 'random', 7)).compare;
    const atTwoHundred = measureSort(key, makeArray(200, 'random', 7)).compare;
    const ratio = atHundred ? atTwoHundred / atHundred : 0;

    const tr = document.createElement('tr');
    tr.dataset.key = key;
    tr.innerHTML = `
      <th scope="row">${sorter.name}</th>
      <td>${sorter.best}</td>
      <td>${sorter.average}</td>
      <td>${sorter.worst}</td>
      <td>${sorter.space}</td>
      <td><span class="pill ${sorter.stable ? 'pill--yes' : ''}">${sorter.stable ? 'yes' : 'no'}</span></td>
      <td class="num big">${atTwoHundred.toLocaleString()}</td>
      <td class="num">&times;${ratio.toFixed(1)}</td>`;
    body.append(tr);
    return { key, ratio };
  });

  drawGrowthChart();
  highlightComplexityRow(sort.algorithm);
}

function highlightComplexityRow(key) {
  $('complexity-table').querySelectorAll('tbody tr').forEach((row) => {
    row.style.background = row.dataset.key === key ? 'rgba(45,212,191,0.07)' : '';
  });
}

function drawGrowthChart() {
  const canvas = $('growth-canvas');
  const { ctx, width, height } = fitCanvas(canvas);
  const data = {};
  let peak = 1;

  for (const key of Object.keys(SORTERS)) {
    data[key] = SIZES.map((n) => measureSort(key, makeArray(n, 'random', 5)).compare);
    peak = Math.max(peak, ...data[key]);
  }

  const padLeft = 52;
  const padBottom = 26;
  const plotWidth = width - padLeft - 12;
  const plotHeight = height - padBottom - 10;
  const maxSize = SIZES[SIZES.length - 1];

  ctx.clearRect(0, 0, width, height);

  // Gridlines and y labels
  ctx.font = '11px ui-monospace, monospace';
  ctx.fillStyle = '#8b9aa8';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (let g = 0; g <= 4; g++) {
    const value = (peak / 4) * g;
    const y = 10 + plotHeight - (value / peak) * plotHeight;
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.beginPath();
    ctx.moveTo(padLeft, y);
    ctx.lineTo(padLeft + plotWidth, y);
    ctx.stroke();
    ctx.fillText(value >= 1000 ? `${Math.round(value / 1000)}k` : Math.round(value), padLeft - 8, y);
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  SIZES.forEach((n) => {
    const x = padLeft + ((n - SIZES[0]) / (maxSize - SIZES[0])) * plotWidth;
    ctx.fillText(String(n), x, 10 + plotHeight + 8);
  });

  for (const [key, values] of Object.entries(data)) {
    ctx.strokeStyle = SERIES_COLORS[key];
    ctx.lineWidth = 2;
    ctx.beginPath();
    values.forEach((value, k) => {
      const x = padLeft + ((SIZES[k] - SIZES[0]) / (maxSize - SIZES[0])) * plotWidth;
      const y = 10 + plotHeight - (value / peak) * plotHeight;
      if (k === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
  }

  const legend = $('growth-legend');
  if (!legend.childElementCount) {
    for (const [key, sorter] of Object.entries(SORTERS)) {
      const item = document.createElement('span');
      item.innerHTML = `<i style="background:${SERIES_COLORS[key]}"></i>${sorter.name}`;
      legend.append(item);
    }
  }
}

/* ------------------------------------------------------------------ */
/* Wiring                                                             */
/* ------------------------------------------------------------------ */

function switchMode(mode) {
  const isSort = mode === 'sort';
  $('panel-sort').classList.toggle('is-hidden', !isSort);
  $('panel-path').classList.toggle('is-hidden', isSort);
  document.querySelectorAll('.tab').forEach((tab) => {
    const active = tab.dataset.mode === mode;
    tab.classList.toggle('is-active', active);
    tab.setAttribute('aria-selected', String(active));
  });
  if (isSort) {
    renderSort();
  } else {
    // The grid was laid out while this panel was hidden, so its width was zero.
    // Recompute it now that it has a real size.
    layoutPathGrid();
  }
}

document.querySelectorAll('.tab').forEach((tab) => {
  tab.addEventListener('click', () => switchMode(tab.dataset.mode));
});

$('sort-algo').addEventListener('change', (event) => {
  sort.algorithm = event.target.value;
  highlightComplexityRow(sort.algorithm);
  buildSortRun();
});
$('sort-shape').addEventListener('change', (event) => { sort.shape = event.target.value; buildSortRun(); });
$('sort-size').addEventListener('input', (event) => {
  sort.size = Number(event.target.value);
  $('sort-size-out').textContent = String(sort.size);
  buildSortRun();
});
$('sort-speed').addEventListener('input', (event) => {
  sort.speed = Number(event.target.value);
  $('sort-speed-out').textContent = `${sort.speed}\u00D7`;
});
$('sort-play').addEventListener('click', toggleSortPlay);
$('sort-next').addEventListener('click', () => {
  sort.playing = false;
  $('sort-play').textContent = 'Play';
  sort.index = Math.min(sort.ops.length, sort.index + 1);
  renderSort();
});
$('sort-back').addEventListener('click', () => {
  sort.playing = false;
  $('sort-play').textContent = 'Play';
  sort.index = Math.max(0, sort.index - 1);
  renderSort();
});
$('sort-end').addEventListener('click', () => {
  sort.playing = false;
  $('sort-play').textContent = 'Play again';
  sort.index = sort.ops.length;
  renderSort();
});
$('sort-reset').addEventListener('click', buildSortRun);

$('path-algo').addEventListener('change', (event) => {
  path.algorithm = event.target.value;
  resetPathRun();
});
$('brush').addEventListener('change', (event) => { path.brush = event.target.value; });
$('path-speed').addEventListener('input', (event) => {
  path.speed = Number(event.target.value);
  $('path-speed-out').textContent = `${path.speed}\u00D7`;
});
$('path-play').addEventListener('click', togglePathPlay);
$('path-next').addEventListener('click', () => {
  if (!path.ops.length) buildPathRun();
  path.playing = false;
  $('path-play').textContent = 'Play';
  path.index = Math.min(path.ops.length, path.index + 1);
  renderPath();
});
$('path-back').addEventListener('click', () => {
  path.playing = false;
  $('path-play').textContent = 'Play';
  path.index = Math.max(0, path.index - 1);
  renderPath();
});
$('path-end').addEventListener('click', () => {
  if (!path.ops.length) buildPathRun();
  path.playing = false;
  $('path-play').textContent = 'Play again';
  path.index = path.ops.length;
  renderPath();
});
$('path-reset').addEventListener('click', () => {
  path.grid.cells.fill(CELL.EMPTY);
  resetPathRun();
});
$('path-maze').addEventListener('click', randomMaze);

document.addEventListener('keydown', (event) => {
  const tag = (event.target.tagName || '').toLowerCase();
  if (tag === 'input' || tag === 'select' || tag === 'textarea') return;
  const onSort = !$('panel-sort').classList.contains('is-hidden');
  if (event.key === ' ') {
    event.preventDefault();
    onSort ? toggleSortPlay() : togglePathPlay();
  } else if (event.key === 'ArrowRight') {
    (onSort ? $('sort-next') : $('path-next')).click();
  } else if (event.key === 'ArrowLeft') {
    (onSort ? $('sort-back') : $('path-back')).click();
  } else if (event.key.toLowerCase() === 'r') {
    (onSort ? $('sort-reset') : $('path-reset')).click();
  }
});

window.addEventListener('resize', () => {
  if ($('panel-sort').classList.contains('is-hidden')) layoutPathGrid();
  else renderSort();
  drawGrowthChart();
});

// Boot
buildSortRun();
layoutPathGrid();
buildComplexityPanel();
