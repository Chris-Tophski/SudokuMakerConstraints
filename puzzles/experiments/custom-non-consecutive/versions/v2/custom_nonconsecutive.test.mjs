// Offline tests for the custom non-consecutive components.
// Loads the component and main script files as they are and runs them against a
// mock of the SudokuMaker puzzle API plus a small propagate-and-backtrack solver.
//
//   node custom_nonconsecutive.test.mjs            -> unit tests, soundness, timing
//   node custom_nonconsecutive.test.mjs --puzzle    -> also print a generated unique NC puzzle

import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const W = 9, H = 9, N = 81, ALL = 0b1111111110;
const SudokuDigitSet = { from: (arr) => ({ mask: arr.reduce((m, d) => m | (1 << d), 0) }) };
const bit = (d) => 1 << d;
const popcount = (m) => { let c = 0; while (m) { m &= m - 1; c++; } return c; };
const digitsOf = (m) => { const r = []; for (let d = 1; d <= 9; d++) if (m & bit(d)) r.push(d); return r; };
const helpers = { naming: { getCellsDescription: (cs) => cs.map((c) => `R${Math.floor(c / W) + 1}C${(c % W) + 1}`).join(' and ') } };

function loadComponent (file) {
  const code = readFileSync(new URL(file, import.meta.url), 'utf8');
  const api = new Function('SudokuDigitSet', 'helpers', code + `
    return {
      initialize: typeof initialize === 'function' ? initialize : null,
      update: typeof update === 'function' ? update : null,
      validate: typeof validate === 'function' ? validate : null,
      setParams: typeof setParams === 'function' ? setParams : null,
    };`)(SudokuDigitSet, helpers);
  return function Component (name, cells, ...rest) {
    const inst = { name, cells, cellIds: cells, api };
    if (api.setParams) api.setParams(inst, cells, ...rest);
    return inst;
  };
}

const PairC = loadComponent('./custom_nonconsecutive_pair.js');
const HouseC = loadComponent('./custom_nonconsecutive_house.js');
const GlobalC = loadComponent('./custom_nonconsecutive_global.js');

// --- geometry -------------------------------------------------------------
const row = (c) => Math.floor(c / W), col = (c) => c % W, box = (c) => Math.floor(row(c) / 3) * 3 + Math.floor(col(c) / 3);
const HOUSES = [];
for (let r = 0; r < 9; r++) HOUSES.push([...Array(9).keys()].map((x) => r * 9 + x));
for (let x = 0; x < 9; x++) HOUSES.push([...Array(9).keys()].map((r) => r * 9 + x));
for (let b = 0; b < 9; b++) HOUSES.push([...Array(N).keys()].filter((c) => box(c) === b));
const PEERS = [...Array(N).keys()].map((c) => [...Array(N).keys()].filter((o) => o !== c && (row(o) === row(c) || col(o) === col(c) || box(o) === box(c))));

// Build components by running the real main script against a mock builder.
function buildComponents (mode) {
  const main = readFileSync(new URL('./custom_nonconsecutive_main.js', import.meta.url), 'utf8')
    .replace(/const MODE = '[a-z]+';/, `const MODE = '${mode}';`);
  const list = [];
  const puzzle = {
    spec: { size: { width: W, height: H } },
    getCellAt: (x, y) => y * W + x,
    getCellsSeeEachOther: ([a, b]) => PEERS[a].includes(b),
    getRegions: () => HOUSES.slice(18),
    addConstraintComponent: (c) => list.push(c),
  };
  new Function('puzzle', 'helpers', 'console', 'NonConsecutivePairComponent', 'NonConsecutiveHouseComponent', 'NonConsecutiveComponent', main)(
    puzzle, helpers, { log () {} }, PairC, HouseC, GlobalC);
  return list;
}

// --- mock puzzle state & solver --------------------------------------------
class State {
  constructor (masks, comps) { this.m = masks; this.comps = comps; }
  clone () { return new State(this.m.slice(), new Set(this.comps)); }
  view () {
    const self = this;
    return {
      getCandidatesBitMask: (c) => self.m[c],
      removeCandidatesFromCell: (set, c) => ({ type: 'remove', cell: c, mask: set.mask }),
      removeComponent: (inst) => ({ type: 'removeComponent', inst }),
      stop: (msg) => ({ type: 'stop', msg }),
    };
  }
  // apply all changes of a generator; returns [changed, ok]
  apply (gen) {
    let changed = false;
    for (const ch of gen) {
      if (ch.type === 'remove') {
        const before = this.m[ch.cell];
        this.m[ch.cell] = before & ~ch.mask;
        if (this.m[ch.cell] !== before) changed = true;
        if (!this.m[ch.cell]) return [changed, false];
      } else if (ch.type === 'removeComponent') {
        this.comps.delete(ch.inst);
      } else if (ch.type === 'stop') return [changed, false];
    }
    return [changed, true];
  }
}

const stats = { updates: 0, validates: 0 };

// Sudoku basics: naked singles remove from peers, hidden singles get placed.
function sudokuStep (s) {
  let changed = false;
  for (let c = 0; c < N; c++) {
    const m = s.m[c];
    if (popcount(m) === 1) {
      for (const p of PEERS[c]) if (s.m[p] & m) { s.m[p] &= ~m; changed = true; if (!s.m[p]) return [true, false]; }
    }
  }
  for (const h of HOUSES) {
    for (let d = 1; d <= 9; d++) {
      let where = -1, cnt = 0;
      for (const c of h) if (s.m[c] & bit(d)) { cnt++; where = c; }
      if (cnt === 0) return [changed, false];
      if (cnt === 1 && s.m[where] !== bit(d)) { s.m[where] = bit(d); changed = true; }
    }
  }
  return [changed, true];
}

function propagate (s, { useUpdate = true, first = false } = {}) {
  for (;;) {
    let changed = false;
    const [c1, ok1] = sudokuStep(s);
    if (!ok1) return false;
    changed ||= c1;
    if (useUpdate) {
      for (const comp of [...s.comps]) {
        if (!s.comps.has(comp)) continue;
        stats.updates++;
        const fn = first && comp.api.initialize ? comp.api.initialize : comp.api.update;
        const [c2, ok2] = s.apply(fn(comp, s.view()));
        if (!ok2) return false;
        changed ||= c2;
      }
      first = false;
    }
    if (!changed) break;
  }
  for (const comp of s.comps) {
    if (comp.api.validate) { stats.validates++; if (!comp.api.validate(comp, s.view())) return false; }
  }
  return true;
}

// Returns number of solutions found (up to limit); calls onSolution for each.
function solve (s, opts = {}, limit = 1, onSolution = () => {}, rng = null, budget = { nodes: 0, max: Infinity }) {
  let found = 0;
  const rec = (st, first) => {
    if (found >= limit || budget.nodes >= budget.max) return;
    budget.nodes++;
    if (!propagate(st, { ...opts, first })) return;
    let best = -1, bestCount = 99;
    for (let c = 0; c < N; c++) {
      const k = popcount(st.m[c]);
      if (k > 1 && k < bestCount) { best = c; bestCount = k; }
    }
    if (best < 0) { found++; onSolution(st.m.slice()); return; }
    let ds = digitsOf(st.m[best]);
    if (rng) ds = ds.sort(() => rng() - 0.5);
    for (const d of ds) {
      const next = st.clone();
      next.m[best] = bit(d);
      rec(next, false);
      if (found >= limit) return;
    }
  };
  rec(s, true);
  return found;
}

function isValidNC (grid) {
  for (const h of HOUSES) if (h.reduce((m, c) => m | grid[c], 0) !== ALL) return false;
  for (let c = 0; c < N; c++) {
    const right = col(c) < 8 ? c + 1 : -1, down = row(c) < 8 ? c + 9 : -1;
    for (const o of [right, down]) if (o >= 0 && (grid[c] === grid[o] << 1 || grid[o] === grid[c] << 1)) return false;
  }
  return true;
}

function mulberry32 (a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const newState = (mode, givens = {}) => {
  const masks = new Array(N).fill(ALL);
  for (const [c, d] of Object.entries(givens)) masks[c] = bit(d);
  return new State(masks, new Set(buildComponents(mode)));
};

// --- (b) rule unit tests ---------------------------------------------------
function runUpdate (comp, masks) {
  const s = new State(masks, new Set([comp]));
  s.apply(comp.api.update(comp, s.view()));
  return s.m;
}
const cells = (...cs) => cs;
const rc = (r, c) => (r - 1) * 9 + (c - 1);
const m = (...ds) => ds.reduce((a, d) => a | bit(d), 0);

function unitTests () {
  const fresh = () => new Array(N).fill(ALL);
  let g;
  // pair rules
  g = fresh(); g[0] = m(5); assert.equal(runUpdate(PairC('p', cells(0, 1), true), g)[1], ALL & ~m(4, 5, 6), 'solved 5 -> neighbour loses 4,5,6');
  g = fresh(); g[0] = m(5); assert.equal(runUpdate(PairC('p', cells(0, 1), false), g)[1], ALL & ~m(4, 6), 'solved 5 (not distinct) -> loses 4,6');
  g = fresh(); g[0] = m(4, 5); assert.equal(runUpdate(PairC('p', cells(0, 1), true), g)[1], ALL & ~m(4, 5), '{4,5} -> loses 4,5');
  g = fresh(); g[0] = m(4, 5); assert.equal(runUpdate(PairC('p', cells(0, 1), false), g)[1], ALL, '{4,5} not distinct -> nothing');
  g = fresh(); g[0] = m(4, 6); assert.equal(runUpdate(PairC('p', cells(0, 1), true), g)[1], ALL & ~m(5), '{4,6} -> loses 5');
  g = fresh(); g[0] = m(3, 4, 5); assert.equal(runUpdate(PairC('p', cells(0, 1), true), g)[1], ALL & ~m(4), '{3,4,5} -> loses 4');
  g = fresh(); g[0] = m(1, 9); assert.equal(runUpdate(PairC('p', cells(0, 1), true), g)[1], ALL, '{1,9} -> nothing');
  g = fresh(); g[1] = m(1); assert.equal(runUpdate(PairC('p', cells(0, 1), true), g)[0], ALL & ~m(1, 2), 'reverse direction, solved 1');
  g = fresh(); g[0] = m(3); g[1] = m(5);
  { const comp = PairC('p', cells(0, 1), true); const s = new State(g, new Set([comp])); s.apply(comp.api.update(comp, s.view())); assert.equal(s.comps.size, 0, 'solved pair removes itself'); }
  g = fresh(); g[0] = m(3); g[1] = m(4); assert.equal(PairC('p', cells(0, 1), true).api.validate(PairC('p', cells(0, 1), true), { getCandidatesBitMask: (c) => g[c] }), false, 'validate catches 3|4');

  // house rules (row 1, box 1)
  const row1 = HOUSES[0], box1 = HOUSES[18];
  const without7 = (g, keep) => { for (const c of g.h) if (!keep.includes(c)) g.m[c] &= ~m(7); };
  const houseRun = (h, keep) => { const g = { h, m: fresh() }; without7(g, keep); return runUpdate(HouseC('h', h, 9), g.m); };
  let r;
  r = houseRun(row1, [rc(1, 1), rc(1, 2)]); assert.equal(r[rc(1, 1)] & m(6, 8), 0); assert.equal(r[rc(1, 2)] & m(6, 8), 0); assert.equal(r[rc(1, 3)] & m(6, 8), m(6, 8), 'domino');
  r = houseRun(row1, [rc(1, 1), rc(1, 3)]); assert.equal(r[rc(1, 2)] & m(6, 8), 0, 'gap middle'); assert.equal(r[rc(1, 1)] & m(6, 8), m(6, 8));
  r = houseRun(row1, [rc(1, 4), rc(1, 5), rc(1, 6)]); assert.equal(r[rc(1, 5)] & m(6, 8), 0, 'line of 3'); assert.equal(r[rc(1, 4)] & m(6, 8), m(6, 8));
  r = houseRun(box1, [rc(1, 1), rc(1, 2), rc(2, 1)]); assert.equal(r[rc(1, 1)] & m(6, 8), 0, 'bent triomino'); assert.equal(r[rc(1, 2)] & m(6, 8), m(6, 8));
  r = houseRun(box1, [rc(1, 1), rc(2, 2)]); assert.equal(r[rc(1, 2)] & m(6, 8), 0, '2x2 diagonal'); assert.equal(r[rc(2, 1)] & m(6, 8), 0); assert.equal(r[rc(1, 1)] & m(6, 8), m(6, 8));
  r = houseRun(row1, [rc(1, 5)]); assert.equal(r[rc(1, 4)] & m(6, 8), 0, 'hidden single'); assert.equal(r[rc(1, 6)] & m(6, 8), 0); assert.equal(r[rc(1, 5)] & m(6, 8), 0);
  r = houseRun(row1, [rc(1, 1), rc(1, 4)]); assert.deepEqual(r.slice(0, 9).map((x) => x & m(6, 8)), new Array(9).fill(m(6, 8)), 'too far apart -> nothing');
  // main script wiring
  const gc = buildComponents('global');
  assert.equal(gc.length, 1);
  assert.equal(gc[0].pairA.length, 144);
  assert.equal(gc[0].houses.length, 27);
  assert.ok(gc[0].pairDistinct.every((x) => x === true));
  const comps = buildComponents('split');
  assert.equal(comps.length, 144 + 27);
  assert.ok(comps.slice(0, 144).every((c) => c.distinct === true), 'all adjacent pairs see each other');
  const pairSet = new Set(comps.slice(0, 144).map((c) => c.cells.join(',')));
  assert.ok(!pairSet.has('8,9') && pairSet.has('0,1') && pairSet.has('0,9'), 'no wrap-around pairs');
  console.log('unit tests: OK');
}

function unitTestsGlobal () {
  const fresh = () => new Array(N).fill(ALL);
  const run = (g) => { const comp = buildComponents('global')[0]; const st = new State(g, new Set([comp])); st.apply(comp.api.update(comp, st.view())); return st.m; };
  let g, r;
  // pair rule + naked single in houses
  g = fresh(); g[rc(1, 1)] = m(5); r = run(g);
  assert.equal(r[rc(1, 2)] & m(4, 5, 6), 0, 'global: neighbour of 5 loses 4,5,6');
  assert.equal(r[rc(1, 9)] & m(5), 0, 'global: naked single removes 5 from row');
  assert.equal(r[rc(1, 9)] & m(4, 6), m(4, 6), 'global: far cell keeps 4,6');
  // {d-1,d+1} pair
  g = fresh(); g[rc(5, 5)] = m(4, 6); r = run(g);
  assert.equal(r[rc(5, 6)] & m(5), 0, 'global: {4,6} -> neighbour loses 5');
  // house rule: 7 only in R1C1/R1C2 -> both lose 6,8
  g = fresh(); for (let c = 3; c <= 9; c++) g[rc(1, c)] &= ~m(7); for (const [rr, cc] of [[2, 1], [2, 2], [2, 3], [3, 1], [3, 2], [3, 3]]) g[rc(rr, cc)] &= ~m(7); r = run(g);
  assert.equal(r[rc(1, 1)] & m(6, 8), 0, 'global: domino rule'); assert.equal(r[rc(1, 2)] & m(6, 8), 0);
  // chain: R1C1=1 -> R1C2 has no 1,2 ; with R1C2 limited to {2,3} -> becomes 3 -> R1C3 loses 2,3,4
  g = fresh(); g[rc(1, 1)] = m(1); g[rc(1, 2)] = m(2, 3); r = run(g);
  assert.equal(r[rc(1, 2)], m(3), 'global: chain step 1'); assert.equal(r[rc(1, 3)] & m(2, 3, 4), 0, 'global: chain step 2 in one call');
  // contradiction: R1C1=4, R1C2={3,5} -> R1C2 empty
  g = fresh(); g[rc(1, 1)] = m(4); g[rc(1, 2)] = m(3, 5); r = run(g);
  assert.ok(r.some((x) => x === 0), 'global: contradiction empties a cell');
  // validate
  { const comp = buildComponents('global')[0]; const gg = fresh(); gg[0] = m(3); gg[1] = m(4); assert.equal(comp.api.validate(comp, { getCandidatesBitMask: (c) => gg[c] }), false, 'global validate'); }
  console.log('unit tests (global): OK');
}

// --- (a) soundness -----------------------------------------------------------
function soundness (mode, count = 30) {
  const rng = mulberry32(12345);
  const solutions = [];
  for (let i = 0; i < count; i++) {
    solve(newState(mode), {}, 1, (g) => solutions.push(g), rng);
  }
  for (const g of solutions) assert.ok(isValidNC(g), 'solver produced an invalid grid');
  let checks = 0;
  for (const sol of solutions) {
    for (let k = 0; k < 20; k++) {
      const givens = {};
      const reveal = 5 + Math.floor(rng() * 30);
      for (let j = 0; j < reveal; j++) { const c = Math.floor(rng() * N); givens[c] = digitsOf(sol[c])[0]; }
      const s = newState(mode, givens);
      assert.ok(propagate(s, { first: true }), 'propagation found a contradiction in a solvable state');
      for (let c = 0; c < N; c++) assert.ok(s.m[c] & sol[c], `solution digit removed at cell ${c}`);
      checks++;
    }
  }
  console.log(`soundness [${mode}]: OK (${solutions.length} distinct-seed solutions valid, ${checks} partial states, no solution digit removed)`);
  return solutions;
}

// --- (c) timing -------------------------------------------------------------
function timeMode (label, mode, givens, opts, limit = 1, maxNodes = 200000) {
  stats.updates = stats.validates = 0;
  const budget = { nodes: 0, max: maxNodes };
  const t = performance.now();
  const found = solve(newState(mode, givens), opts, limit, () => {}, null, budget);
  const ms = performance.now() - t;
  const capped = budget.nodes >= maxNodes ? ' (node budget hit, gave up)' : '';
  console.log(`  ${label.padEnd(28)} solutions=${found} nodes=${String(budget.nodes).padStart(6)} component calls=${String(stats.updates).padStart(8)} time=${ms.toFixed(0).padStart(6)} ms${capped}`);
}

function makePuzzle (solution, rng) {
  const givens = {};
  for (let c = 0; c < N; c++) givens[c] = digitsOf(solution[c])[0];
  const order = [...Array(N).keys()].sort(() => rng() - 0.5);
  for (const c of order) {
    const d = givens[c];
    delete givens[c];
    const n = solve(newState('global', givens), {}, 2);
    if (n !== 1) givens[c] = d;
  }
  return givens;
}

function timing (solutions) {
  console.log('empty grid, find 1 solution:');
  timeMode('validate only (built-in-like)', 'pairs', {}, { useUpdate: false }, 1, 20000);
  timeMode('pair components', 'pairs', {}, {});
  timeMode('v1 pair + house components', 'split', {}, {});
  timeMode('v2 global component', 'global', {}, {});

  const rng = mulberry32(777);
  const givens = makePuzzle(solutions[0], rng);
  const n = Object.keys(givens).length;
  console.log(`generated unique puzzle with ${n} givens, count solutions (up to 2):`);
  timeMode('validate only (built-in-like)', 'pairs', givens, { useUpdate: false }, 2, 20000);
  timeMode('pair components', 'pairs', givens, {}, 2);
  timeMode('v1 pair + house components', 'split', givens, {}, 2);
  timeMode('v2 global component', 'global', givens, {}, 2);
  return givens;
}

export { solve, newState, makePuzzle, mulberry32, isValidNC, digitsOf };

if (process.argv[1]?.endsWith('custom_nonconsecutive.test.mjs')) {
  unitTests();
  unitTestsGlobal();
  soundness('split');
  const sols = soundness('global');
  const givens = timing(sols);
  if (process.argv.includes('--puzzle')) console.log('PUZZLE_GIVENS ' + JSON.stringify(givens));
}
