// Custom non-consecutive constraint: orthogonally adjacent cells must not contain consecutive digits.
//
// MODE:
//   'custom'   - NonConsecutivePairComponent per adjacent pair + NonConsecutiveHouseComponent per house
//   'pairs'    - only the pair components (to compare)
//   'negdiff'  - built-in NegativeDifferenceComponent per adjacent pair (baseline to compare)
const MODE = 'custom';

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

let distinctCount = 0;
for (const [a, b] of pairs) {
  if (MODE === 'negdiff') {
    puzzle.addConstraintComponent(new NegativeDifferenceComponent(pairName(a, b), [1], a, b));
  } else {
    const distinct = seeEachOther(a, b);
    if (distinct) distinctCount++;
    puzzle.addConstraintComponent(new NonConsecutivePairComponent(pairName(a, b), [a, b], distinct));
  }
}

if (MODE === 'custom') {
  const houses = [];
  for (let y = 0; y < h; y++) houses.push({ name: 'row ' + (y + 1), cells: [...Array(w).keys()].map((x) => puzzle.getCellAt(x, y)) });
  for (let x = 0; x < w; x++) houses.push({ name: 'column ' + (x + 1), cells: [...Array(h).keys()].map((y) => puzzle.getCellAt(x, y)) });
  puzzle.getRegions().forEach((cells, i) => houses.push({ name: 'region ' + (i + 1), cells }));
  for (const house of houses) {
    puzzle.addConstraintComponent(new NonConsecutiveHouseComponent('Non-consecutive in ' + house.name, house.cells, w));
  }
}

console.log('[non-consecutive] mode=' + MODE + ', pairs=' + pairs.length + ', distinct pairs=' + distinctCount);
