/*
 * Component "NonConsecutiveComponent" (v2: one component for the whole grid)
 *
 * Usage: puzzle.addConstraintComponent(new NonConsecutiveComponent('NAME', cells, pairs, houses))
 *   cells:  all cells of the grid (these are the affected cells)
 *   pairs:  [[cellA, cellB, distinct], ...] orthogonally adjacent pairs;
 *           distinct = true if the two cells see each other (same row/column)
 *   houses: [[cell, ...], ...] rows/columns/regions in which every digit appears exactly once
 *
 * update() reads all candidates once, runs these rules on local bit masks until
 * nothing changes any more, and only then yields one removal per changed cell:
 *   1. Pair rule (arc consistency): a candidate stays in a cell only if the
 *      neighbour still has a candidate that is not consecutive to it (and not
 *      equal, if the cells see each other).
 *   2. House rule: if every cell of a house that can hold d is cell X or
 *      orthogonally adjacent to X, then X can be neither d-1 nor d+1.
 *   3. Naked singles inside houses, so that chains of the rules above can
 *      continue without a round trip through the solver.
 *
 * Candidates are bit masks: bit d set <=> digit d is a candidate.
 * By ChrisTophski (with Claude).
 */

function ncDigitsOfMask (mask) {
  const digits = [];
  for (let d = 0; mask >> d; d++) {
    if ((mask >> d) & 1) digits.push(d);
  }
  return digits;
}

// Digits impossible next to a cell with candidates `mask`: intersection over all
// candidates e of {e-1, e+1} (plus e itself if the cells see each other).
function ncForbiddenNextTo (mask, distinct) {
  let forbidden = -1;
  for (let e = 0; mask >> e; e++) {
    if (!((mask >> e) & 1)) continue;
    let f = 1 << (e + 1);
    if (e > 0) f |= 1 << (e - 1);
    if (distinct) f |= 1 << e;
    forbidden &= f;
    if (!forbidden) return 0;
  }
  return forbidden === -1 ? 0 : forbidden;
}

function setParams (instance, cells, pairs, houses) {
  const index = new Map(cells.map((c, i) => [c, i]));
  const adjacent = cells.map(() => new Set());
  instance.pairA = pairs.map((p) => index.get(p[0]));
  instance.pairB = pairs.map((p) => index.get(p[1]));
  instance.pairDistinct = pairs.map((p) => p[2] === true);
  pairs.forEach((p) => {
    adjacent[index.get(p[0])].add(index.get(p[1]));
    adjacent[index.get(p[1])].add(index.get(p[0]));
  });
  instance.houses = houses.map((h) => h.map((c) => index.get(c)));
  // closed[h][k]: bit j set <=> house cell j is house cell k or orthogonally adjacent to it
  instance.closed = instance.houses.map((h) => h.map((ck, k) => {
    let m = 0;
    h.forEach((cj, j) => {
      if (j === k || adjacent[ck].has(cj)) m |= 1 << j;
    });
    return m;
  }));
}

function* initialize (instance, puzzle) {
  // Lookup tables for the pair rule, indexed by candidate mask.
  let all = 0;
  for (const c of instance.cells) all |= puzzle.getCandidatesBitMask(c);
  let size = 1;
  while (size <= all) size <<= 1;
  if (size <= 1 << 16) {
    const distinct = new Int32Array(size);
    const plain = new Int32Array(size);
    for (let m = 0; m < size; m++) {
      distinct[m] = ncForbiddenNextTo(m, true);
      plain[m] = ncForbiddenNextTo(m, false);
    }
    instance.forbiddenDistinct = distinct;
    instance.forbiddenPlain = plain;
  }
  yield* update(instance, puzzle);
}

function validate (instance, puzzle) {
  const { cells, pairA, pairB } = instance;
  for (let p = 0; p < pairA.length; p++) {
    const ma = puzzle.getCandidatesBitMask(cells[pairA[p]]);
    const mb = puzzle.getCandidatesBitMask(cells[pairB[p]]);
    if ((ma & (ma - 1)) === 0 && (mb & (mb - 1)) === 0 && (ma === mb << 1 || mb === ma << 1)) return false;
  }
  return true;
}

function* update (instance, puzzle) {
  const { cells, pairA, pairB, pairDistinct, houses, closed } = instance;
  const tD = instance.forbiddenDistinct;
  const tP = instance.forbiddenPlain;
  const n = cells.length;
  const orig = new Array(n);
  const m = new Array(n);
  for (let i = 0; i < n; i++) orig[i] = m[i] = puzzle.getCandidatesBitMask(cells[i]);

  let broken = -1;
  let changed = true;
  while (changed && broken < 0) {
    changed = false;

    // 1. pair rule
    for (let p = 0; p < pairA.length; p++) {
      const a = pairA[p];
      const b = pairB[p];
      const dist = pairDistinct[p];
      const t = dist ? tD : tP;
      let ma = m[a];
      let mb = m[b];
      const fb = mb & (t ? t[ma] : ncForbiddenNextTo(ma, dist));
      if (fb) {
        mb &= ~fb;
        m[b] = mb;
        changed = true;
        if (!mb) { broken = b; break; }
      }
      const fa = ma & (t ? t[mb] : ncForbiddenNextTo(mb, dist));
      if (fa) {
        ma &= ~fa;
        m[a] = ma;
        changed = true;
        if (!ma) { broken = a; break; }
      }
    }
    if (broken >= 0) break;

    // 2. house rule and 3. naked singles
    for (let h = 0; h < houses.length && broken < 0; h++) {
      const house = houses[h];
      const cl = closed[h];
      const len = house.length;
      let union = 0;
      let singles = 0;
      for (let k = 0; k < len; k++) {
        const mk = m[house[k]];
        union |= mk;
        if ((mk & (mk - 1)) === 0) singles |= mk;
      }
      // naked singles: remove solved digits from the other cells of the house
      if (singles) {
        for (let k = 0; k < len; k++) {
          const i = house[k];
          const mk = m[i];
          if ((mk & (mk - 1)) !== 0 && (mk & singles)) {
            m[i] = mk & ~singles;
            changed = true;
            if (!m[i]) { broken = i; break; }
          }
        }
        if (broken >= 0) break;
      }
      // house rule
      for (let d = 0; union >> d; d++) {
        if (!((union >> d) & 1)) continue;
        let common = -1;
        for (let k = 0; k < len && common; k++) {
          if ((m[house[k]] >> d) & 1) common &= cl[k];
        }
        if (common <= 0) continue;
        const neighbours = (1 << (d + 1)) | (d > 0 ? 1 << (d - 1) : 0);
        for (let k = 0; k < len; k++) {
          if (!((common >> k) & 1)) continue;
          const i = house[k];
          const r = m[i] & neighbours;
          if (r) {
            m[i] &= ~r;
            changed = true;
            if (!m[i]) { broken = i; break; }
          }
        }
        if (broken >= 0) break;
      }
    }
  }

  if (broken >= 0) {
    // contradiction: empty the cell, the solver backtracks
    yield puzzle.removeCandidatesFromCell(SudokuDigitSet.from(ncDigitsOfMask(orig[broken])), cells[broken]);
    return;
  }
  for (let i = 0; i < n; i++) {
    if (m[i] !== orig[i]) {
      yield puzzle.removeCandidatesFromCell(SudokuDigitSet.from(ncDigitsOfMask(orig[i] & ~m[i])), cells[i]);
    }
  }
}
