// Custom non-consecutive constraint: orthogonally adjacent cells must not contain consecutive digits.
//
// MODE:
//   'global'   - v2: one NonConsecutiveComponent for the whole grid (default)
//   'split'    - v1: NonConsecutivePairComponent per adjacent pair + NonConsecutiveHouseComponent per house
//   'pairs'    - v1 pair components only (to compare)
//   'negdiff'  - built-in NegativeDifferenceComponent per adjacent pair (baseline to compare)
const MODE = 'global';

const w = puzzle.spec.size.width;
const h = puzzle.spec.size.height;

function seeEachOther (a, b) {
  try {
    return puzzle.getCellsSeeEachOther([a, b]) === true;
  } catch (e) {
    return false;
  }
}

function pairName (a, b) {
  try {
    return 'Non-consecutive ' + helpers.naming.getCellsDescription([a, b]);
  } catch (e) {
    return 'Non-consecutive ' + a + '/' + b;
  }
}

// orthogonally adjacent pairs, built from coordinates (no wrapping across rows)
const pairs = [];
for (let y = 0; y < h; y++) {
  for (let x = 0; x < w; x++) {
    const c = puzzle.getCellAt(x, y);
    if (x + 1 < w) pairs.push([c, puzzle.getCellAt(x + 1, y)]);
    if (y + 1 < h) pairs.push([c, puzzle.getCellAt(x, y + 1)]);
  }
}

// houses in which every digit appears exactly once (normal Sudoku: rows, columns, regions)
const houses = [];
for (let y = 0; y < h; y++) houses.push({ name: 'row ' + (y + 1), cells: [...Array(w).keys()].map((x) => puzzle.getCellAt(x, y)) });
for (let x = 0; x < w; x++) houses.push({ name: 'column ' + (x + 1), cells: [...Array(h).keys()].map((y) => puzzle.getCellAt(x, y)) });
puzzle.getRegions().forEach((cells, i) => houses.push({ name: 'region ' + (i + 1), cells }));

let distinctCount = 0;
if (MODE === 'global') {
  const allCells = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) allCells.push(puzzle.getCellAt(x, y));
  const pairsWithDistinct = pairs.map(([a, b]) => {
    const distinct = seeEachOther(a, b);
    if (distinct) distinctCount++;
    return [a, b, distinct];
  });
  puzzle.addConstraintComponent(new NonConsecutiveComponent('Non-consecutive', allCells, pairsWithDistinct, houses.map((x) => x.cells)));
} else {
  for (const [a, b] of pairs) {
    if (MODE === 'negdiff') {
      puzzle.addConstraintComponent(new NegativeDifferenceComponent(pairName(a, b), [1], a, b));
    } else {
      const distinct = seeEachOther(a, b);
      if (distinct) distinctCount++;
      puzzle.addConstraintComponent(new NonConsecutivePairComponent(pairName(a, b), [a, b], distinct));
    }
  }
  if (MODE === 'split') {
    for (const house of houses) {
      puzzle.addConstraintComponent(new NonConsecutiveHouseComponent('Non-consecutive in ' + house.name, house.cells, w));
    }
  }
}

console.log('[non-consecutive] mode=' + MODE + ', pairs=' + pairs.length + ', distinct pairs=' + distinctCount);
