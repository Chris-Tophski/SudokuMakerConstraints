/*
 * Component "NonConsecutivePairComponent"
 *
 * Usage: puzzle.addConstraintComponent(new NonConsecutivePairComponent('NAME', [cellA, cellB], distinct))
 *   distinct: true if the two cells see each other (e.g. same row/column)
 *
 * The two (orthogonally adjacent) cells must not contain consecutive digits.
 *
 * update() keeps both cells arc consistent: a candidate d stays in one cell only
 * if the other cell still has a candidate e with |d - e| != 1 (and e != d when
 * the two cells see each other). This one rule covers:
 *   - solved digit d                   -> remove d-1, d+1 from the neighbour
 *   - only candidates {d, d+1}         -> remove d, d+1 from the neighbour (cells see each other)
 *   - only candidates {d-1, d+1}       -> remove d from the neighbour
 *   - only candidates {d-1, d, d+1}    -> remove d from the neighbour (cells see each other)
 *
 * Candidates are handled as bit masks: bit d set <=> digit d is a candidate.
 * By ChrisTophski (with Claude).
 */

function ncpDigitsOfMask (mask) {
  const digits = [];
  for (let d = 0; mask >> d; d++) {
    if ((mask >> d) & 1) digits.push(d);
  }
  return digits;
}

// Digits that are impossible next to a cell whose candidates are `mask`:
// the intersection over all candidates e of {e-1, e+1} (plus e itself if the
// cells see each other).
function ncpForbiddenNextTo (mask, distinct) {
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

function ncpIsSingle (mask) {
  return mask !== 0 && (mask & (mask - 1)) === 0;
}

function* initialize (instance, puzzle) {
  yield* update(instance, puzzle);
}

function validate (instance, puzzle) {
  const [a, b] = instance.cells;
  const ma = puzzle.getCandidatesBitMask(a);
  const mb = puzzle.getCandidatesBitMask(b);
  if (!ncpIsSingle(ma) || !ncpIsSingle(mb)) return true;
  // consecutive <=> masks are neighbouring bits
  return ma !== mb << 1 && mb !== ma << 1;
}

function* update (instance, puzzle) {
  const [a, b] = instance.cells;
  const ma = puzzle.getCandidatesBitMask(a);
  const mb = puzzle.getCandidatesBitMask(b);
  if (!ma || !mb) return;

  // Set by the main script: true if the two cells see each other (same row or
  // column in a normal Sudoku), so they cannot hold the same digit either.
  const distinct = instance.distinct;

  const removeFromB = mb & ncpForbiddenNextTo(ma, distinct);
  const removeFromA = ma & ncpForbiddenNextTo(mb, distinct);

  if (removeFromB) {
    yield puzzle.removeCandidatesFromCell(SudokuDigitSet.from(ncpDigitsOfMask(removeFromB)), b);
  }
  if (removeFromA) {
    yield puzzle.removeCandidatesFromCell(SudokuDigitSet.from(ncpDigitsOfMask(removeFromA)), a);
  }

  // Both cells solved and fine: nothing left to do for this pair.
  if (!removeFromA && !removeFromB && ncpIsSingle(ma) && ncpIsSingle(mb)) {
    yield puzzle.removeComponent(instance);
  }
}

function setParams (instance, cells, distinct) {
  instance.distinct = distinct === true;
}
