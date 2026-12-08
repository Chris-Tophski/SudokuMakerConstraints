# Custom non-consecutive constraint: algorithm versions

Orthogonally adjacent cells must not contain consecutive digits (normal 9x9 Sudoku plus non-consecutive).

SudokuMaker's built-in non-consecutive constraint (type 15) only reports a contradiction once two
adjacent cells are already filled with consecutive digits. It removes candidates very late, so the solver has to find everything by trial and error. The custom constraint below removes candidates by logic in the components' `update`, so the solver needs far fewer guesses. Benchmarks: [BENCHMARKS.md](BENCHMARKS.md).

## Common basics

### Candidates as bit masks

`puzzle.getCandidatesBitMask(cell)` uses bit `d` for digit `d` (digits 1–9 give `0b1111111110` = 1022).
All rules work on these masks. Removals go back to the solver as
`puzzle.removeCandidatesFromCell(SudokuDigitSet.from(digits), cell)`, and only when a mask actually shrinks.

### Pairs and houses (main script)

- **Pairs:** built from coordinates with `puzzle.getCellAt(x, y)`: each cell with its right neighbour (if
  `x + 1 < w`) and the cell below (if `y + 1 < h`). That gives 144 pairs on 9x9, with no wrapping from the end
  of one row to the start of the next.
- **`distinct` flag per pair:** `puzzle.getCellsSeeEachOther([a, b])`. If the two cells see each other, they
  can't hold the same digit either, which makes the pair rule stronger. On 9x9 this is true for all 144
  pairs.
- **Houses:** all rows, all columns and `puzzle.getRegions()`, i.e. every group in which each digit appears
  exactly once (27 on 9x9).

### Rule 1: pair rule (arc consistency)

A candidate `d` stays in cell B only if its neighbour A still has a candidate `e` that allows it:
`|d - e| != 1`, and `e != d` if the cells see each other.

This is computed as a set operation. The digits forbidden next to A are the intersection, over all
candidates `e` of A, of `{e-1, e+1}`, plus `{e}` if `distinct`:

```
forbiddenNextTo(mask, distinct) = AND over e in mask of ( bit(e-1) | bit(e+1) | (distinct ? bit(e) : 0) )
remove from B: mask(B) & forbiddenNextTo(mask(A), distinct)     (and the same from B to A)
```

This single rule covers these cases from the draft:

| A's candidates | Removed from neighbour B |
|---|---|
| solved `d` | `d-1`, `d+1` (and `d`) |
| exactly `{d, d+1}` (cells see each other) | `d`, `d+1` |
| exactly `{d-1, d+1}` | `d` |
| exactly `{d-1, d, d+1}` (cells see each other) | `d` |

**Soundness:** whichever candidate A ends up with, it rules out every forbidden digit in B, so B can't
hold any of them.

### Rule 2: house rule

For a digit `d` and a house, let P be the cells of the house that can still hold `d`. If a cell X of
the house is in P or orthogonally adjacent to **every** cell of P, then X can be neither `d-1` nor `d+1`.
Either X is `d` itself, or `d` sits in a neighbour of X.

Per house and position `k`, the main work is a pre-computed "closed neighbourhood" mask `closed[k]`:
bit `j` is set if house cell `j` is cell `k` or orthogonally adjacent to it. The cells that qualify as X
are then

```
common = AND over k in P of closed[k]      (bit k set <=> house cell k qualifies as X)
```

and X loses `d-1` and `d+1`. This covers these cases from the draft:

| Cells of P | Removed (`d-1`, `d+1`) from |
|---|---|
| domino | both cells |
| two cells with one cell between them | the middle cell |
| three cells in a line | the middle cell |
| bent triomino | the corner cell |
| two diagonal cells of a 2x2 square | the two other cells |
| hidden single | the cell and its neighbours in the house |

**Soundness:** `d` must appear in the house, so it is in some cell of P, and every such cell is X or a
neighbour of X.

### Rule 3: naked singles (v2 only)

A solved digit is removed from the other cells of each of its houses. The solver does this itself as
well. v2 does it inside its own loop, so that chains of rules 1 and 2 can continue without a round trip
through the solver.

### Contradictions

`validate` returns false if two adjacent cells are both solved with consecutive digits. This is only a
safety net, because the pair rule already removes those candidates. In v2, a rule that empties a cell
yields a removal of all of that cell's remaining candidates, so the solver sees the empty cell and
backtracks.

## v1: one component per pair and per house

Files: [versions/v1/](versions/v1/). The pair and house components are unchanged in v2
([versions/v2/custom_nonconsecutive_pair.js](versions/v2/custom_nonconsecutive_pair.js),
[versions/v2/custom_nonconsecutive_house.js](versions/v2/custom_nonconsecutive_house.js)), where the v2 main
script runs them with `MODE = 'split'`.

- **`NonConsecutivePairComponent(name, [a, b], distinct)`**, 144 instances:
  - `update` applies rule 1 in both directions, one step only.
  - Once both cells are solved and fine, it removes itself (`puzzle.removeComponent(instance)`), so the
    solver no longer visits the pair.
- **`NonConsecutiveHouseComponent(name, houseCells, width)`**, 27 instances:
  - `setParams` computes the `closed` masks from x/y coordinates.
  - `update` applies rule 2 once for all digits.
- `initialize` runs `update` once in both, so givens take effect immediately.

**Behaviour:** each component does one step and yields. The solver then calls the affected
components again until nothing changes. That takes many component calls per solver step, and the
solver's own order decides which rule runs when.

## v2: one component for the whole grid (current)

Files: [versions/v2/](versions/v2/), mainly
[custom_nonconsecutive_global.js](versions/v2/custom_nonconsecutive_global.js) and
[custom_nonconsecutive_main.js](versions/v2/custom_nonconsecutive_main.js) with `MODE = 'global'`.

**`NonConsecutiveComponent(name, cells, pairs, houses)`**, a single instance whose affected cells are all 81 cells.

- **`setParams`** turns cell ids into indexes into `cells`. It stores pairs as three arrays
  (`pairA`, `pairB`, `pairDistinct`), and houses as index lists with their `closed` masks (adjacency
  taken from the pairs, not from coordinates).
- **`initialize`** builds two `Int32Array` lookup tables for `forbiddenNextTo(mask, distinct)` and
  `forbiddenNextTo(mask, plain)`. They are indexed by mask, with size the next power of two above the
  union of all candidate masks (1024 for 1–9, at most 2^16). It then runs `update`.
- **`update`:**
  1. Reads all 81 masks once into a local array (and keeps a copy of the originals).
  2. Repeats until nothing changes:
     - Rule 1 over all 144 pairs, using the lookup tables.
     - For every house: rule 3 (naked singles), then rule 2 for every digit.
     - If a cell becomes empty, it stops at once.
  3. Yields one `removeCandidatesFromCell` per changed cell (`original & ~new`). After a contradiction it
     yields the removal of the broken cell's remaining candidates instead.
- **`validate`:** one loop over all pairs.

**What changed compared with v1:**

- The same deductions are reached (offline the search trees have identical node counts, see below), but
  in one call instead of many: offline about 160x fewer component calls.
- The fixed point is computed on plain integers. Only the final differences go through the
  SudokuMaker API.
- Removals arrive in a different order than with v1. The solver therefore picks other cells to branch on,
  so single puzzles can be slower than with v1 (P5, P10, P13 in the benchmarks), although v2 is much
  faster overall.

## Baselines

Also built into the v2 [custom_nonconsecutive_main.js](versions/v2/custom_nonconsecutive_main.js) (set `MODE`):

- `'pairs'`: v1 pair components only, without house components.
- `'negdiff'`: SudokuMaker's own `NegativeDifferenceComponent(name, [1], a, b)` per pair.

The built-in type-15 constraint is generated by [build-puzzles.mjs](versions/v2/build-puzzles.mjs) (variant
`builtin`).

## Ideas for a later version

The remaining time on slow puzzles (P4, P12) is search depth, not component overhead. Further speed
would need stronger deductions, for example:

- Rule 2 across houses: a digit confined to cells in two houses.
- Chains: "every candidate of X rules out `d` in Y" over more than one link.
- 1 and 9 have only one consecutive neighbour each, which allows extra counting arguments at box
  edges.

## Files in this folder

General files:

| File | Purpose |
|---|---|
| `README.md` | the experiment's description (original draft) |
| `ALGORITHM.md` | this file |
| `BENCHMARKS.md` | benchmark results |
| `sudokumaker-url.mjs` | decode/encode SudokuMaker `?puzzle=` links (lz-string port, no dependencies) |
| `gen-puzzles.mjs` | generates minimal unique puzzles with solutions (`node gen-puzzles.mjs <count> <seed>`, uses the v2 solver) |
| `draft.json`, `draft.md` | the decoded draft puzzle, used as the template |
| `puzzles.json`, `puzzles2.json`, `puzzles3.json` | benchmark puzzles P2–P4, P5–P9, P10–P14 with solutions |
| `bench-harness.js`, `bench-harness2.js` | in-page benchmark harness for sudokumaker.app |
| `probe/` | throwaway API probes from development |

Per version, in `versions/v1/` and `versions/v2/`:

| File | Purpose |
|---|---|
| `custom_nonconsecutive_main.js` | main script of the custom constraint |
| `custom_nonconsecutive_pair.js`, `custom_nonconsecutive_house.js` | v1 components (unchanged in v2) |
| `custom_nonconsecutive_global.js` | v2 only: component `NonConsecutiveComponent` |
| `custom_nonconsecutive.test.mjs` | offline tests: mock `puzzle` API, rule unit tests, soundness, timing (`node versions/v2/custom_nonconsecutive.test.mjs`) |
| `build-puzzles.mjs` | builds `custom_nonconsecutive_url.txt` from `../../draft.json` and the component files |
| `custom_nonconsecutive_url.txt` | SudokuMaker links (v2: empty grid, v2 and built-in for P1–P14) |
