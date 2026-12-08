// Generates unique non-consecutive puzzles (minimal givens) with the offline solver.
//   node gen-puzzles.mjs <count> <seed>   -> JSON array of {givens, solution}
import { solve, newState, makePuzzle, mulberry32, digitsOf } from './versions/v2/custom_nonconsecutive.test.mjs';
const count = Number(process.argv[2] ?? 3), seed = Number(process.argv[3] ?? 2024);
const rng = mulberry32(seed);
const out = [];
for (let i = 0; i < count; i++) {
  let sol;
  solve(newState('global'), {}, 1, (g) => { sol = g; }, rng);
  const givens = makePuzzle(sol, rng);
  out.push({ givens, solution: sol.map((m) => digitsOf(m)[0]).join('') });
}
console.log(JSON.stringify(out));
