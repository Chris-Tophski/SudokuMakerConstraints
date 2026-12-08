#!/usr/bin/env node
// SudokuMaker puzzle URL tool (no dependencies).
//
//   node sudokumaker-url.mjs decode <url | file-with-url>            -> puzzle JSON on stdout
//   node sudokumaker-url.mjs build <template.json> [options]         -> URL on stdout
//       --main <file.js>                 main script of the first custom (type 1000) constraint
//       --component <Name>=<file.js>     component code (repeatable; replaces/adds by name)
//       --name <constraint name>         definition name of the custom constraint
//       --out <file>                     also write the URL to this file
//
// Compression is lz-string's compressToEncodedURIComponent (ported below, MIT, pieroxy).

import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const KEY = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+-$';
const REV = Object.fromEntries([...KEY].map((c, i) => [c, i]));
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

export function compressToEncodedURIComponent(input) {
  return compress(input, 6, (a) => KEY.charAt(a));
}

export function decompressFromEncodedURIComponent(input) {
  input = input.replace(/ /g, '+');
  return decompress(input.length, 32, (i) => REV[input.charAt(i)]);
}

function compress(text, bitsPerChar, toChar) {
  const dict = {};
  const toCreate = {};
  let w = '';
  let enlargeIn = 2;
  let dictSize = 3;
  let numBits = 2;
  const out = [];
  let val = 0;
  let pos = 0;

  const writeBits = (n, value) => {
    for (let i = 0; i < n; i++) {
      val = (val << 1) | (value & 1);
      if (pos === bitsPerChar - 1) {
        pos = 0;
        out.push(toChar(val));
        val = 0;
      } else {
        pos++;
      }
      value >>= 1;
    }
  };
  const decEnlarge = () => {
    enlargeIn--;
    if (enlargeIn === 0) {
      enlargeIn = Math.pow(2, numBits);
      numBits++;
    }
  };
  const emitW = () => {
    if (has(toCreate, w)) {
      const code = w.charCodeAt(0);
      if (code < 256) {
        writeBits(numBits, 0);
        writeBits(8, code);
      } else {
        writeBits(numBits, 1);
        writeBits(16, code);
      }
      decEnlarge();
      delete toCreate[w];
    } else {
      writeBits(numBits, dict[w]);
    }
    decEnlarge();
  };

  for (let ii = 0; ii < text.length; ii++) {
    const c = text.charAt(ii);
    if (!has(dict, c)) {
      dict[c] = dictSize++;
      toCreate[c] = true;
    }
    const wc = w + c;
    if (has(dict, wc)) {
      w = wc;
    } else {
      emitW();
      dict[wc] = dictSize++;
      w = String(c);
    }
  }
  if (w !== '') emitW();
  writeBits(numBits, 2);
  // flush
  for (;;) {
    val <<= 1;
    if (pos === bitsPerChar - 1) {
      out.push(toChar(val));
      break;
    }
    pos++;
  }
  return out.join('');
}

function decompress(length, resetValue, next) {
  const dictionary = [0, 1, 2];
  let enlargeIn = 4;
  let dictSize = 4;
  let numBits = 3;
  const result = [];
  const data = { val: next(0), position: resetValue, index: 1 };
  const read = (n) => {
    let bits = 0;
    const maxpower = Math.pow(2, n);
    let power = 1;
    while (power !== maxpower) {
      const resb = data.val & data.position;
      data.position >>= 1;
      if (data.position === 0) {
        data.position = resetValue;
        data.val = next(data.index++);
      }
      bits |= (resb > 0 ? 1 : 0) * power;
      power <<= 1;
    }
    return bits;
  };

  let c;
  switch (read(2)) {
    case 0: c = String.fromCharCode(read(8)); break;
    case 1: c = String.fromCharCode(read(16)); break;
    default: return '';
  }
  dictionary[3] = c;
  let w = c;
  result.push(c);
  for (;;) {
    if (data.index > length) return '';
    let cc = read(numBits);
    switch (cc) {
      case 0: dictionary[dictSize++] = String.fromCharCode(read(8)); cc = dictSize - 1; enlargeIn--; break;
      case 1: dictionary[dictSize++] = String.fromCharCode(read(16)); cc = dictSize - 1; enlargeIn--; break;
      case 2: return result.join('');
    }
    if (enlargeIn === 0) { enlargeIn = Math.pow(2, numBits); numBits++; }
    let entry;
    if (dictionary[cc]) entry = dictionary[cc];
    else if (cc === dictSize) entry = w + w.charAt(0);
    else return null;
    result.push(entry);
    dictionary[dictSize++] = w + entry.charAt(0);
    enlargeIn--;
    w = entry;
    if (enlargeIn === 0) { enlargeIn = Math.pow(2, numBits); numBits++; }
  }
}

export function extractParam(text) {
  const m = text.match(/[?&]puzzle=([^)\s&"'>]+)/);
  if (!m) throw new Error('no ?puzzle= parameter found');
  return decodeURIComponent(m[1]);
}

export function decodeUrl(text) {
  const json = decompressFromEncodedURIComponent(extractParam(text));
  if (!json) throw new Error('decompression failed');
  return JSON.parse(json);
}

export function encodeUrl(obj) {
  return 'https://sudokumaker.app/?puzzle=' + encodeURIComponent(compressToEncodedURIComponent(JSON.stringify(obj)));
}

function readArg(a) {
  return existsSync(a) ? readFileSync(a, 'utf8') : a;
}

function main(argv) {
  const [cmd, ...rest] = argv;
  if (cmd === 'decode') {
    process.stdout.write(JSON.stringify(decodeUrl(readArg(rest[0])), null, 2) + '\n');
    return;
  }
  if (cmd === 'build') {
    const puzzle = JSON.parse(readFileSync(rest[0], 'utf8'));
    let out = null;
    const custom = puzzle.puzzle.constraints.find((c) => c.type === 1000);
    for (let i = 1; i < rest.length; i++) {
      const opt = rest[i];
      const val = rest[++i];
      if (opt === '--out') { out = val; continue; }
      if (!custom) throw new Error('template has no custom (type 1000) constraint');
      const def = custom.definition;
      if (opt === '--main') def.backend = { type: 'code', code: readFileSync(val, 'utf8') };
      else if (opt === '--name') def.name = val;
      else if (opt === '--component') {
        const [name, file] = val.split('=');
        const code = readFileSync(file, 'utf8');
        const existing = def.components.find((c) => c.name === name);
        if (existing) existing.code = code;
        else def.components.push({ type: 'code', name, code });
      } else throw new Error('unknown option ' + opt);
    }
    const url = encodeUrl(puzzle);
    if (out) writeFileSync(out, url + '\n');
    process.stdout.write(url + '\n');
    return;
  }
  console.error('usage: decode <url|file> | build <template.json> [--main f] [--component Name=f] [--name n] [--out f]');
  process.exit(1);
}

if (process.argv[1]?.endsWith('sudokumaker-url.mjs')) {
  main(process.argv.slice(2));
}
