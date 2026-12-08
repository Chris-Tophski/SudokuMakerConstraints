function snap (puzzle, tag) {
  const info = { tag };
  for (const c of [0, 1]) {
    try { info['mask' + c] = puzzle.getCandidatesBitMask(c); } catch (e) { info['maskErr' + c] = String(e); }
    try { info['cands' + c] = Array.from(puzzle.getCandidates(c)); } catch (e) { info['candErr' + c] = String(e); }
    try { info['has' + c] = puzzle.hasValue(c); info['val' + c] = puzzle.getValue(c); } catch (e) { info['valErr' + c] = String(e); }
  }
  try { info.filled = puzzle.getCellsAreFilled([0, 1]); } catch (e) { info.filledErr = String(e); }
  return info;
}

function* initialize (instance, puzzle) {
  const info = snap(puzzle, 'init');
  info.instanceKeys = Object.keys(instance);
  try { const ch = puzzle.removeCandidatesFromCell(SudokuDigitSet.from([9]), 1); info.change = String(ch && ch.constructor && ch.constructor.name) + ' ' + JSON.stringify(ch); } catch (e) { info.changeErr = String(e); }
  try { const ch = puzzle.removeCandidatesFromCell(SudokuDigitSet.from([]), 1); info.emptyChange = JSON.stringify(ch); } catch (e) { info.emptyErr = String(e); }
  try { const ch = puzzle.removeCandidatesFromCell(SudokuDigitSet.from([8]), 1); info.change8 = JSON.stringify(ch); } catch (e) { info.c8Err = String(e); }
  console.log('PROBE ' + JSON.stringify(info));
  yield puzzle.removeCandidatesFromCell(SudokuDigitSet.from([9]), 1);
}

function* update (instance, puzzle) {
  const info = snap(puzzle, 'update');
  console.log('PROBE ' + JSON.stringify(info));
  yield puzzle.stop('PROBE ' + JSON.stringify(info));
}
