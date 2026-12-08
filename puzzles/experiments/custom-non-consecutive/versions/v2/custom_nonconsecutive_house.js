/*
 * Component "NonConsecutiveHouseComponent"
 *
 * Usage: puzzle.addConstraintComponent(new NonConsecutiveHouseComponent('NAME', houseCells, gridWidth))
 *
 * houseCells: the cells of a row, column or region, in which every digit appears exactly once.
 *
 * For every digit d, let P be the cells of the house that can still hold d.
 * A cell X of the house that is in P or orthogonally adjacent to EVERY cell of P
 * can be neither d-1 nor d+1: either X is d itself, or d is in a neighbour of X.
 *
 * This covers:
 *   - domino that is the only place for d          -> remove d±1 from both cells
 *   - two cells with one cell between them          -> remove d±1 from the middle cell
 *   - three cells in a line                         -> remove d±1 from the middle cell
 *   - bent triomino                                 -> remove d±1 from the corner cell
 *   - two diagonal cells of a 2x2 square            -> remove d±1 from the two other cells
 *   - hidden single                                 -> remove d±1 from its neighbours in the house
 *
 * Candidates are handled as bit masks: bit d set <=> digit d is a candidate.
 * By ChrisTophski (with Claude).
 */

function nchDigitsOfMask (mask) {
  const digits = [];
  for (let d = 0; mask >> d; d++) {
    if ((mask >> d) & 1) digits.push(d);
  }
  return digits;
}

function setParams (instance, cells, width) {
  // closed[i]: bit j set <=> house cell j is house cell i or orthogonally adjacent to it
  const closed = cells.map((ci) => {
    const xi = ci % width;
    const yi = Math.floor(ci / width);
    let m = 0;
    cells.forEach((cj, j) => {
      const dist = Math.abs(cj % width - xi) + Math.abs(Math.floor(cj / width) - yi);
      if (dist <= 1) m |= 1 << j;
    });
    return m;
  });
  instance.closed = closed;
}

function* initialize (instance, puzzle) {
  yield* update(instance, puzzle);
}

function* update (instance, puzzle) {
  const { cells, closed } = instance;
  const n = cells.length;
  const masks = new Array(n);
  let union = 0;
  for (let i = 0; i < n; i++) {
    masks[i] = puzzle.getCandidatesBitMask(cells[i]);
    union |= masks[i];
  }

  const removals = new Array(n).fill(0);
  let any = false;
  for (let d = 0; union >> d; d++) {
    if (!((union >> d) & 1)) continue;
    let common = -1;
    for (let i = 0; i < n && common; i++) {
      if ((masks[i] >> d) & 1) common &= closed[i];
    }
    if (!common || common === -1) continue;
    let neighbours = 1 << (d + 1);
    if (d > 0) neighbours |= 1 << (d - 1);
    for (let i = 0; i < n; i++) {
      if ((common >> i) & 1) {
        const r = masks[i] & neighbours;
        if (r) {
          removals[i] |= r;
          any = true;
        }
      }
    }
  }
  if (!any) return;

  for (let i = 0; i < n; i++) {
    if (removals[i]) {
      yield puzzle.removeCandidatesFromCell(SudokuDigitSet.from(nchDigitsOfMask(removals[i])), cells[i]);
    }
  }
}
