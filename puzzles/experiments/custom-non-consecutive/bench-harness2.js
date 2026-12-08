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
    // the button label may change to "Stop solving (Esc)" while solving
    const stop = [...doc().querySelectorAll('button')].find((b) => b.textContent.trim().startsWith('Stop solving'));
    if (stop) started = true;
    // finished = no stop button and a "took …s" line in the log (also catches solves faster than one poll)
    if (!stop && /took [\d,.]+s/.test(doc().body.innerText.split('Tools')[1] ?? '')) break;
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
