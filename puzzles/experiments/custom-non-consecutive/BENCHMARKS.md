# Non-consecutive constraint benchmarks

SudokuMaker v2026.11.08-800383e, solver "Find all solutions and valid candidates".
Settings: solution count limit 1, time limit 60 s per solution, no extra logical steps.
Times are the app's own "took" values. P1–P4 are unique puzzles (P1 from `versions/v2/custom_nonconsecutive.test.mjs --puzzle`, P2–P4 from `gen-puzzles.mjs 3 2024`, see `puzzles.json`).

## v1 — pair components (144) + house components (27)

Deterministic solving (non-deterministic solve off):

| Puzzle | Built-in (type 15) | v1 custom |
|---|---|---|
| Empty grid | 9.1 s | 10.0 s |
| P1 | 8.2 s | 0.8 s |
| P2 | 20.2 s | 4.4 s |
| P3 | 6.8 s | 8.3 s |
| P4 | 25.0 s | 9.3 s |
| Total | 69.3 s | 32.8 s |

Repeat runs: P1 8.8 / 1.0 s, P3 7.2 / 9.0 s.

Random solving (default, partial run, single samples): built-in 12.8–60 s (P1 hit the 60 s limit without a solution), custom 0.9–70 s.

## v2 — one global component (all 81 cells)

Same rules as v1 (pair rule + house rule), plus naked singles inside houses. One `update` call
reads all candidates, runs the rules to a fixed point on local bit masks (lookup tables for the pair
rule), then yields one removal per changed cell. Offline: identical search nodes as v1, ~160x fewer
component calls.

Deterministic solving, same settings as above. Each puzzle is unique; results from P5 on are compared
against the known solution (all correct), earlier ones were checked against the rules (all valid).

### Grids empty + P1–P4 (P1 from `versions/v2/custom_nonconsecutive.test.mjs --puzzle`, P2–P4 from `gen-puzzles.mjs 3 2024`, `puzzles.json`)

| Puzzle | Givens | Built-in (type 15) | v1 | v2 |
|---|---|---|---|---|
| Empty grid | 0 | 8.6 s | 9.9 s | 0.4 s |
| P1 | 6 | 8.3 s | 0.9 s | 0.1 s |
| P2 | 6 | 20.1 s | 4.4 s | 1.1 s |
| P3 | 7 | 7.0 s | 8.5 s | 0.0 s |
| P4 | 6 | 26.8 s | 9.5 s | 8.5 s |
| **Total** | | **70.8 s** | **33.2 s** | **10.1 s** |
| **Min** | | **7.0 s** | **0.9 s** | **0.0 s** |
| **Max** | | **26.8 s** | **9.9 s** | **8.5 s** |
| **Avg** | | **14.2 s** | **6.6 s** | **2.0 s** |

### Puzzles P5–P9 (`gen-puzzles.mjs 5 2025`, `puzzles2.json`)

| Puzzle | Givens | Built-in (type 15) | v1 | v2 |
|---|---|---|---|---|
| P5 | 7 | 2.6 s | 0.2 s | 1.2 s |
| P6 | 7 | 19.0 s | 4.6 s | 0.5 s |
| P7 | 7 | 8.7 s | 8.6 s | 0.5 s |
| P8 | 6 | 15.0 s | 3.6 s | 1.2 s |
| P9 | 8 | 4.5 s | 2.7 s | 0.7 s |
| **Total** | | **49.8 s** | **19.7 s** | **4.1 s** |
| **Min** | | **2.6 s** | **0.2 s** | **0.5 s** |
| **Max** | | **19.0 s** | **8.6 s** | **1.2 s** |
| **Avg** | | **10.0 s** | **3.9 s** | **0.8 s** |

### Puzzles P10–P14 (`gen-puzzles.mjs 5 2026`, `puzzles3.json`)

| Puzzle | Givens | Built-in (type 15) | v1 | v2 |
|---|---|---|---|---|
| P10 | 7 | 6.0 s | 2.1 s | 3.0 s |
| P11 | 7 | 2.2 s | 1.1 s | 0.3 s |
| P12 | 6 | 8.3 s | 5.6 s | 4.9 s |
| P13 | 6 | 5.2 s | 0.5 s | 1.1 s |
| P14 | 7 | 9.0 s | 1.6 s | 0.5 s |
| **Total** | | **30.7 s** | **10.9 s** | **9.8 s** |
| **Min** | | **2.2 s** | **0.5 s** | **0.3 s** |
| **Max** | | **9.0 s** | **5.6 s** | **4.9 s** |
| **Avg** | | **6.1 s** | **2.2 s** | **2.0 s** |

### All 15 grids (empty + P1–P14)

| | Built-in (type 15) | v1 | v2 |
|---|---|---|---|
| Total | 151.3 s | 63.8 s | 24.0 s |
| Min | 2.2 s | 0.2 s | 0.0 s |
| Max | 26.8 s | 9.9 s | 8.5 s |
| Avg | 10.1 s | 4.3 s | 1.6 s |
| Speed-up vs. built-in (total) | 1.0x | 2.4x | 6.3x |
| Fastest on | 0 / 15 | 3 / 15 | 12 / 15 |

Notes:
- v2 is slower than v1 on P5, P10 and P13. The pruning is identical, but v2 eliminates in a different
  order (whole fixed point per call, naked singles inside the component), which changes the
  deterministic solver's branching path.
- P11 built-in was re-run after a harness fix (the button label changes to "Stop solving (Esc)" while
  solving, which the first harness version mistook for "finished").

Offline search nodes to the first solution (v2, `versions/v2/custom_nonconsecutive.test.mjs` solver):
P1 4199, P2 18233, P3 3905, P4 22707, P5 21409, P6 23895, P7 28797, P8 18249, P9 10651,
P10 795, P11 2931, P12 21763, P13 9252, P14 4314.
Offline node counts and in-app times do not track closely (different branching order), so the
remaining in-app time is mostly search, not component overhead.
