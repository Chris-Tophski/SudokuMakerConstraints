window.__DEFS={v2:{"name":"Non-consecutive (custom)","input":[],"backend":{"type":"code","code":"// Custom non-consecutive constraint: orthogonally adjacent cells must not contain consecutive digits.\n//\n// MODE:\n//   'global'   - v2: one NonConsecutiveComponent for the whole grid (default)\n//   'split'    - v1: NonConsecutivePairComponent per adjacent pair + NonConsecutiveHouseComponent per house\n//   'pairs'    - v1 pair components only (to compare)\n//   'negdiff'  - built-in NegativeDifferenceComponent per adjacent pair (baseline to compare)\nconst MODE = 'global';\n\nconst w = puzzle.spec.size.width;\nconst h = puzzle.spec.size.height;\n\nfunction seeEachOther (a, b) {\n  try {\n    return puzzle.getCellsSeeEachOther([a, b]) === true;\n  } catch (e) {\n    return false;\n  }\n}\n\nfunction pairName (a, b) {\n  try {\n    return 'Non-consecutive ' + helpers.naming.getCellsDescription([a, b]);\n  } catch (e) {\n    return 'Non-consecutive ' + a + '/' + b;\n  }\n}\n\n// orthogonally adjacent pairs, built from coordinates (no wrapping across rows)\nconst pairs = [];\nfor (let y = 0; y < h; y++) {\n  for (let x = 0; x < w; x++) {\n    const c = puzzle.getCellAt(x, y);\n    if (x + 1 < w) pairs.push([c, puzzle.getCellAt(x + 1, y)]);\n    if (y + 1 < h) pairs.push([c, puzzle.getCellAt(x, y + 1)]);\n  }\n}\n\n// houses in which every digit appears exactly once (normal Sudoku: rows, columns, regions)\nconst houses = [];\nfor (let y = 0; y < h; y++) houses.push({ name: 'row ' + (y + 1), cells: [...Array(w).keys()].map((x) => puzzle.getCellAt(x, y)) });\nfor (let x = 0; x < w; x++) houses.push({ name: 'column ' + (x + 1), cells: [...Array(h).keys()].map((y) => puzzle.getCellAt(x, y)) });\npuzzle.getRegions().forEach((cells, i) => houses.push({ name: 'region ' + (i + 1), cells }));\n\nlet distinctCount = 0;\nif (MODE === 'global') {\n  const allCells = [];\n  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) allCells.push(puzzle.getCellAt(x, y));\n  const pairsWithDistinct = pairs.map(([a, b]) => {\n    const distinct = seeEachOther(a, b);\n    if (distinct) distinctCount++;\n    return [a, b, distinct];\n  });\n  puzzle.addConstraintComponent(new NonConsecutiveComponent('Non-consecutive', allCells, pairsWithDistinct, houses.map((x) => x.cells)));\n} else {\n  for (const [a, b] of pairs) {\n    if (MODE === 'negdiff') {\n      puzzle.addConstraintComponent(new NegativeDifferenceComponent(pairName(a, b), [1], a, b));\n    } else {\n      const distinct = seeEachOther(a, b);\n      if (distinct) distinctCount++;\n      puzzle.addConstraintComponent(new NonConsecutivePairComponent(pairName(a, b), [a, b], distinct));\n    }\n  }\n  if (MODE === 'split') {\n    for (const house of houses) {\n      puzzle.addConstraintComponent(new NonConsecutiveHouseComponent('Non-consecutive in ' + house.name, house.cells, w));\n    }\n  }\n}\n\nconsole.log('[non-consecutive] mode=' + MODE + ', pairs=' + pairs.length + ', distinct pairs=' + distinctCount);\n"},"components":[{"type":"code","name":"NonConsecutiveComponent","code":"/*\n * Component \"NonConsecutiveComponent\" (v2: one component for the whole grid)\n *\n * Usage: puzzle.addConstraintComponent(new NonConsecutiveComponent('NAME', cells, pairs, houses))\n *   cells:  all cells of the grid (these are the affected cells)\n *   pairs:  [[cellA, cellB, distinct], ...] orthogonally adjacent pairs;\n *           distinct = true if the two cells see each other (same row/column)\n *   houses: [[cell, ...], ...] rows/columns/regions in which every digit appears exactly once\n *\n * update() reads all candidates once, runs these rules on local bit masks until\n * nothing changes any more, and only then yields one removal per changed cell:\n *   1. Pair rule (arc consistency): a candidate stays in a cell only if the\n *      neighbour still has a candidate that is not consecutive to it (and not\n *      equal, if the cells see each other).\n *   2. House rule: if every cell of a house that can hold d is cell X or\n *      orthogonally adjacent to X, then X can be neither d-1 nor d+1.\n *   3. Naked singles inside houses, so that chains of the rules above can\n *      continue without a round trip through the solver.\n *\n * Candidates are bit masks: bit d set <=> digit d is a candidate.\n * By ChrisTophski (with Claude).\n */\n\nfunction ncDigitsOfMask (mask) {\n  const digits = [];\n  for (let d = 0; mask >> d; d++) {\n    if ((mask >> d) & 1) digits.push(d);\n  }\n  return digits;\n}\n\n// Digits impossible next to a cell with candidates `mask`: intersection over all\n// candidates e of {e-1, e+1} (plus e itself if the cells see each other).\nfunction ncForbiddenNextTo (mask, distinct) {\n  let forbidden = -1;\n  for (let e = 0; mask >> e; e++) {\n    if (!((mask >> e) & 1)) continue;\n    let f = 1 << (e + 1);\n    if (e > 0) f |= 1 << (e - 1);\n    if (distinct) f |= 1 << e;\n    forbidden &= f;\n    if (!forbidden) return 0;\n  }\n  return forbidden === -1 ? 0 : forbidden;\n}\n\nfunction setParams (instance, cells, pairs, houses) {\n  const index = new Map(cells.map((c, i) => [c, i]));\n  const adjacent = cells.map(() => new Set());\n  instance.pairA = pairs.map((p) => index.get(p[0]));\n  instance.pairB = pairs.map((p) => index.get(p[1]));\n  instance.pairDistinct = pairs.map((p) => p[2] === true);\n  pairs.forEach((p) => {\n    adjacent[index.get(p[0])].add(index.get(p[1]));\n    adjacent[index.get(p[1])].add(index.get(p[0]));\n  });\n  instance.houses = houses.map((h) => h.map((c) => index.get(c)));\n  // closed[h][k]: bit j set <=> house cell j is house cell k or orthogonally adjacent to it\n  instance.closed = instance.houses.map((h) => h.map((ck, k) => {\n    let m = 0;\n    h.forEach((cj, j) => {\n      if (j === k || adjacent[ck].has(cj)) m |= 1 << j;\n    });\n    return m;\n  }));\n}\n\nfunction* initialize (instance, puzzle) {\n  // Lookup tables for the pair rule, indexed by candidate mask.\n  let all = 0;\n  for (const c of instance.cells) all |= puzzle.getCandidatesBitMask(c);\n  let size = 1;\n  while (size <= all) size <<= 1;\n  if (size <= 1 << 16) {\n    const distinct = new Int32Array(size);\n    const plain = new Int32Array(size);\n    for (let m = 0; m < size; m++) {\n      distinct[m] = ncForbiddenNextTo(m, true);\n      plain[m] = ncForbiddenNextTo(m, false);\n    }\n    instance.forbiddenDistinct = distinct;\n    instance.forbiddenPlain = plain;\n  }\n  yield* update(instance, puzzle);\n}\n\nfunction validate (instance, puzzle) {\n  const { cells, pairA, pairB } = instance;\n  for (let p = 0; p < pairA.length; p++) {\n    const ma = puzzle.getCandidatesBitMask(cells[pairA[p]]);\n    const mb = puzzle.getCandidatesBitMask(cells[pairB[p]]);\n    if ((ma & (ma - 1)) === 0 && (mb & (mb - 1)) === 0 && (ma === mb << 1 || mb === ma << 1)) return false;\n  }\n  return true;\n}\n\nfunction* update (instance, puzzle) {\n  const { cells, pairA, pairB, pairDistinct, houses, closed } = instance;\n  const tD = instance.forbiddenDistinct;\n  const tP = instance.forbiddenPlain;\n  const n = cells.length;\n  const orig = new Array(n);\n  const m = new Array(n);\n  for (let i = 0; i < n; i++) orig[i] = m[i] = puzzle.getCandidatesBitMask(cells[i]);\n\n  let broken = -1;\n  let changed = true;\n  while (changed && broken < 0) {\n    changed = false;\n\n    // 1. pair rule\n    for (let p = 0; p < pairA.length; p++) {\n      const a = pairA[p];\n      const b = pairB[p];\n      const dist = pairDistinct[p];\n      const t = dist ? tD : tP;\n      let ma = m[a];\n      let mb = m[b];\n      const fb = mb & (t ? t[ma] : ncForbiddenNextTo(ma, dist));\n      if (fb) {\n        mb &= ~fb;\n        m[b] = mb;\n        changed = true;\n        if (!mb) { broken = b; break; }\n      }\n      const fa = ma & (t ? t[mb] : ncForbiddenNextTo(mb, dist));\n      if (fa) {\n        ma &= ~fa;\n        m[a] = ma;\n        changed = true;\n        if (!ma) { broken = a; break; }\n      }\n    }\n    if (broken >= 0) break;\n\n    // 2. house rule and 3. naked singles\n    for (let h = 0; h < houses.length && broken < 0; h++) {\n      const house = houses[h];\n      const cl = closed[h];\n      const len = house.length;\n      let union = 0;\n      let singles = 0;\n      for (let k = 0; k < len; k++) {\n        const mk = m[house[k]];\n        union |= mk;\n        if ((mk & (mk - 1)) === 0) singles |= mk;\n      }\n      // naked singles: remove solved digits from the other cells of the house\n      if (singles) {\n        for (let k = 0; k < len; k++) {\n          const i = house[k];\n          const mk = m[i];\n          if ((mk & (mk - 1)) !== 0 && (mk & singles)) {\n            m[i] = mk & ~singles;\n            changed = true;\n            if (!m[i]) { broken = i; break; }\n          }\n        }\n        if (broken >= 0) break;\n      }\n      // house rule\n      for (let d = 0; union >> d; d++) {\n        if (!((union >> d) & 1)) continue;\n        let common = -1;\n        for (let k = 0; k < len && common; k++) {\n          if ((m[house[k]] >> d) & 1) common &= cl[k];\n        }\n        if (common <= 0) continue;\n        const neighbours = (1 << (d + 1)) | (d > 0 ? 1 << (d - 1) : 0);\n        for (let k = 0; k < len; k++) {\n          if (!((common >> k) & 1)) continue;\n          const i = house[k];\n          const r = m[i] & neighbours;\n          if (r) {\n            m[i] &= ~r;\n            changed = true;\n            if (!m[i]) { broken = i; break; }\n          }\n        }\n        if (broken >= 0) break;\n      }\n    }\n  }\n\n  if (broken >= 0) {\n    // contradiction: empty the cell, the solver backtracks\n    yield puzzle.removeCandidatesFromCell(SudokuDigitSet.from(ncDigitsOfMask(orig[broken])), cells[broken]);\n    return;\n  }\n  for (let i = 0; i < n; i++) {\n    if (m[i] !== orig[i]) {\n      yield puzzle.removeCandidatesFromCell(SudokuDigitSet.from(ncDigitsOfMask(orig[i] & ~m[i])), cells[i]);\n    }\n  }\n}\n"}]}};
// Generic in-page benchmark harness (v2). Needs in the page:
//   window.__bench (old harness, only used once to obtain the base puzzle JSON)
//   window.__DEFS = { variantName: customDefinition | 'builtin' }
(() => {
const KEY = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+-$';
const REV = Object.fromEntries([...KEY].map((c, i) => [c, i]));
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
function compress (text) {
  const dict = {}, toCreate = {}, out = [];
  let w = '', enlargeIn = 2, dictSize = 3, numBits = 2, val = 0, pos = 0;
  const wb = (n, v) => { for (let i = 0; i < n; i++) { val = (val << 1) | (v & 1); if (pos === 5) { pos = 0; out.push(KEY[val]); val = 0; } else pos++; v >>= 1; } };
  const dec = () => { if (--enlargeIn === 0) { enlargeIn = 2 ** numBits; numBits++; } };
  const emit = () => { if (has(toCreate, w)) { const c = w.charCodeAt(0); if (c < 256) { wb(numBits, 0); wb(8, c); } else { wb(numBits, 1); wb(16, c); } dec(); delete toCreate[w]; } else wb(numBits, dict[w]); dec(); };
  for (const c of text) { if (!has(dict, c)) { dict[c] = dictSize++; toCreate[c] = true; } const wc = w + c; if (has(dict, wc)) w = wc; else { emit(); dict[wc] = dictSize++; w = c; } }
  if (w !== '') emit();
  wb(numBits, 2);
  for (;;) { val <<= 1; if (pos === 5) { out.push(KEY[val]); break; } pos++; }
  return out.join('');
}
function decompress (input) {
  input = input.replace(/ /g, '+');
  const next = (i) => REV[input[i]], length = input.length, dict = [0, 1, 2], res = [];
  let enlargeIn = 4, dictSize = 4, numBits = 3; const d = { val: next(0), pos: 32, idx: 1 };
  const rd = (n) => { let b = 0, p = 1; const max = 2 ** n; while (p !== max) { const r = d.val & d.pos; d.pos >>= 1; if (!d.pos) { d.pos = 32; d.val = next(d.idx++); } b |= (r > 0 ? 1 : 0) * p; p <<= 1; } return b; };
  let c; switch (rd(2)) { case 0: c = String.fromCharCode(rd(8)); break; case 1: c = String.fromCharCode(rd(16)); break; default: return ''; }
  dict[3] = c; let w = c; res.push(c);
  for (;;) {
    if (d.idx > length) return '';
    let cc = rd(numBits);
    if (cc === 0) { dict[dictSize++] = String.fromCharCode(rd(8)); cc = dictSize - 1; enlargeIn--; }
    else if (cc === 1) { dict[dictSize++] = String.fromCharCode(rd(16)); cc = dictSize - 1; enlargeIn--; }
    else if (cc === 2) return res.join('');
    if (enlargeIn === 0) { enlargeIn = 2 ** numBits; numBits++; }
    const e = dict[cc] ? dict[cc] : cc === dictSize ? w + w[0] : null;
    res.push(e); dict[dictSize++] = w + e[0]; enlargeIn--; w = e;
    if (enlargeIn === 0) { enlargeIn = 2 ** numBits; numBits++; }
  }
}
const base = JSON.parse(decompress(decodeURIComponent(window.__bench.urlFor({}, 'custom').split('puzzle=')[1])));
const v1def = base.puzzle.constraints.find((c) => c.type === 1000).definition;
const DEFS = Object.assign({ v1: v1def, builtin: 'builtin' }, window.__DEFS || {});
function urlFor (givens, variant) {
  const p = structuredClone(base);
  p.puzzle.cells = p.puzzle.cells.map((_, i) => (i in givens ? { given: true, value: givens[i] } : {}));
  p.puzzle.name = 'NC ' + variant;
  const def = DEFS[variant];
  if (def === 'builtin') p.puzzle.constraints = p.puzzle.constraints.filter((c) => c.type !== 1000).concat([{ type: 15 }]);
  else p.puzzle.constraints.find((c) => c.type === 1000).definition = structuredClone(def);
  return '/?puzzle=' + encodeURIComponent(compress(JSON.stringify(p)));
}
function checkGrid (g, givens) {
  if (!g || g.length !== 81) return 'no grid';
  for (const [c, d] of Object.entries(givens)) if (g[+c] !== d) return 'given changed';
  for (let i = 0; i < 9; i++) {
    const r = new Set(), co = new Set(), b = new Set();
    for (let j = 0; j < 9; j++) { r.add(g[i * 9 + j]); co.add(g[j * 9 + i]); b.add(g[(Math.floor(i / 3) * 3 + Math.floor(j / 3)) * 9 + (i % 3) * 3 + (j % 3)]); }
    if (r.size < 9 || co.size < 9 || b.size < 9) return 'house repeat';
  }
  for (let c = 0; c < 81; c++) {
    if (c % 9 < 8 && Math.abs(g[c] - g[c + 1]) === 1) return 'consecutive at ' + c;
    if (c < 72 && Math.abs(g[c] - g[c + 9]) === 1) return 'consecutive at ' + c;
  }
  return 'valid';
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function runOne (label, variant, givens, capMs) {
  const f = document.createElement('iframe');
  f.style = 'position:fixed;left:0;top:0;width:1100px;height:760px;z-index:99999;background:#fff;border:0';
  f.src = urlFor(givens, variant);
  document.body.appendChild(f);
  await new Promise((r) => f.addEventListener('load', r, { once: true }));
  const doc = () => f.contentDocument;
  let btn = null;
  for (let i = 0; i < 100 && !btn; i++) {
    await sleep(100);
    [...doc().querySelectorAll('.label')].find((e) => e.textContent.trim() === 'Tools')?.click();
    btn = doc().querySelector('svg.ShowCandidates')?.closest('button');
  }
  await sleep(1500);
  const t0 = performance.now();
  btn.click();
  let started = false, timedOut = false;
  for (;;) {
    await sleep(100);
    const stop = [...doc().querySelectorAll('button')].find((b) => b.textContent.trim() === 'Stop solving');
    if (stop) started = true;
    if (started && !stop) break;
    if (performance.now() - t0 > capMs) { stop?.click(); timedOut = true; await sleep(500); break; }
  }
  const text = doc().body.innerText;
  const cells = (text.split('Share')[1]?.split('About')[0] ?? '').split('\n').map((s) => s.trim()).filter(Boolean);
  const grid = cells.length === 81 && cells.every((s) => /^[1-9]$/.test(s)) ? cells.map(Number) : null;
  const log = text.split('Tools')[1]?.split('\n1\n2\n3')[0].replace(/\s+/g, ' ').trim();
  const took = (log?.match(/took ([\d,.]+)s/) || [])[1];
  f.remove();
  return { label, variant, took: took ? Number(took.replace(',', '.')) : null, timedOut, check: checkGrid(grid, givens), log };
}
window.__bench2 = { runOne, urlFor, results: [], done: true };
window.__bench2Run = async (plan, variants, reps, capMs) => {
  const B = window.__bench2; B.results = []; B.done = false; B.stop = false;
  for (let r = 0; r < reps && !B.stop; r++) {
    for (const [label, givens] of plan) {
      const order = r % 2 ? [...variants].reverse() : variants;
      for (const v of order) {
        if (B.stop) break;
        try { B.results.push(await runOne(label, v, givens, capMs)); } catch (e) { B.results.push({ label, variant: v, error: String(e) }); }
      }
    }
  }
  B.done = true;
};
return 'harness2 ready: ' + Object.keys(DEFS).join(', ');
})();
