// Builds the SudokuMaker URLs for the custom non-consecutive constraint.
//   node build-puzzles.mjs   -> writes custom_nonconsecutive_url.txt
import { readFileSync, writeFileSync } from 'node:fs';
import { encodeUrl } from '../../sudokumaker-url.mjs';

const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
const draft = JSON.parse(read('../../draft.json'));
const generated = JSON.parse(read('../../puzzles.json'));
const generated2 = JSON.parse(read('../../puzzles2.json'));
const generated3 = JSON.parse(read('../../puzzles3.json'));

const PUZZLES = {
  P1: { 11: 4, 16: 9, 23: 9, 24: 6, 30: 4, 63: 2 }, // from custom_nonconsecutive.test.mjs --puzzle
  P2: generated[0].givens,
  P3: generated[1].givens,
  P4: generated[2].givens,
  ...Object.fromEntries(generated2.map((p, i) => ['P' + (i + 5), p.givens])), // gen-puzzles.mjs 5 2025
  ...Object.fromEntries(generated3.map((p, i) => ['P' + (i + 10), p.givens])), // gen-puzzles.mjs 5 2026
};

// variant: 'global' (v2, default), 'split' (v1), 'builtin' (SudokuMaker's own non-consecutive, type 15)
function build (title, variant, givens) {
  const p = structuredClone(draft);
  p.puzzle.name = title;
  p.puzzle.cells = p.puzzle.cells.map((_, i) => (i in givens ? { given: true, value: givens[i] } : {}));
  if (variant === 'builtin') {
    p.puzzle.constraints = p.puzzle.constraints.filter((c) => c.type !== 1000).concat([{ type: 15 }]);
    return encodeUrl(p);
  }
  const custom = p.puzzle.constraints.find((c) => c.type === 1000);
  const components = variant === 'split'
    ? [
        { type: 'code', name: 'NonConsecutivePairComponent', code: read('./custom_nonconsecutive_pair.js') },
        { type: 'code', name: 'NonConsecutiveHouseComponent', code: read('./custom_nonconsecutive_house.js') },
      ]
    : [{ type: 'code', name: 'NonConsecutiveComponent', code: read('./custom_nonconsecutive_global.js') }];
  custom.definition = {
    name: 'Non-consecutive (custom)',
    input: [],
    backend: { type: 'code', code: read('./custom_nonconsecutive_main.js').replace(/const MODE = '[a-z]+';/, `const MODE = '${variant}';`) },
    components,
  };
  return encodeUrl(p);
}

const urls = [
  ['Empty grid, v2 custom', build('NC v2 - empty', 'global', {})],
  ...Object.entries(PUZZLES).map(([k, g]) => [`${k}, v2 custom`, build(`NC v2 - ${k}`, 'global', g)]),
  ...Object.entries(PUZZLES).map(([k, g]) => [`${k}, built-in non-consecutive`, build(`NC built-in - ${k}`, 'builtin', g)]),
];
writeFileSync(new URL('./custom_nonconsecutive_url.txt', import.meta.url), urls.map(([t, u]) => `${t}\n${u}\n`).join('\n'));
for (const [t, u] of urls) console.log(t + ': ' + u.length + ' chars');
