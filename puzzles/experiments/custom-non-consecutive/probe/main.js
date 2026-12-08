const info = {};
try { info.digitSetStatics = Object.getOwnPropertyNames(SudokuDigitSet); } catch (e) { info.e1 = String(e); }
try { const s = SudokuDigitSet.from([4, 6]); info.setProto = Object.getOwnPropertyNames(Object.getPrototypeOf(s)); info.setOwn = Object.keys(s); info.setJSON = JSON.stringify(s); } catch (e) { info.e2 = String(e); }
try { info.puzzleProto = Object.getOwnPropertyNames(Object.getPrototypeOf(puzzle)); } catch (e) { info.e3 = String(e); }
try { info.allMask = helpers.digits.allDigitsMask; info.geom = Object.keys(helpers.geometry); } catch (e) { info.e4 = String(e); }
try { info.regions = puzzle.getRegions().length; } catch (e) { info.e5 = String(e); }
try { info.cellAt = [puzzle.getCellAt(1, 0), puzzle.getCellAt(0, 1)]; } catch (e) { info.e6 = String(e); }
console.log('PROBE main ' + JSON.stringify(info));
puzzle.addConstraintComponent(new PredefinedCandidatesComponent('given', SudokuDigitSet.from([5]), [0]));
puzzle.addConstraintComponent(new ProbeComponent('probe', [0, 1]));
