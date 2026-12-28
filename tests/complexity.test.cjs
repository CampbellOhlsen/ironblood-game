'use strict';

// Part A complexity guard: every named function in the shipped JavaScript and
// the Worker stays under 10 decisions (1 + if/for/while/case/catch + && || ?).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');

function stripCode(src) {
  let out = '';
  let i = 0;
  while (i < src.length) {
    const c = src[i], n = src[i + 1];
    if (c === '/' && n === '/') {
      while (i < src.length && src[i] !== '\n') i++;
      continue;
    }
    if (c === '/' && n === '*') {
      i += 2;
      while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) i++;
      i += 2;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') {
      const q = c;
      i++;
      while (i < src.length) {
        if (src[i] === '\\') { i += 2; continue; }
        if (src[i] === q) { i++; break; }
        i++;
      }
      out += '""';
      continue;
    }
    out += c;
    i++;
  }
  return out;
}

function findFunctions(src) {
  const re = /^[ \t]*(?:async\s+)?function\s+([A-Za-z0-9_$]+)\s*\(/gm;
  const found = [];
  let m;
  while ((m = re.exec(src))) {
    const open = src.indexOf('{', m.index + m[0].length - 1);
    if (open < 0) continue;
    let depth = 0, end = -1, q = null, esc = false, line = false, block = false;
    for (let j = open; j < src.length; j++) {
      const c = src[j], n = src[j + 1] || '';
      if (line) { if (c === '\n') line = false; continue; }
      if (block) { if (c === '*' && n === '/') { block = false; j++; } continue; }
      if (q) {
        if (esc) esc = false;
        else if (c === '\\') esc = true;
        else if (c === q) q = null;
        continue;
      }
      if (c === '/' && n === '/') { line = true; j++; continue; }
      if (c === '/' && n === '*') { block = true; j++; continue; }
      if (c === '"' || c === "'" || c === '`') { q = c; continue; }
      if (c === '{') depth++;
      else if (c === '}') {
        depth--;
        if (depth === 0) { end = j + 1; break; }
      }
    }
    if (end < 0) continue;
    const body = stripCode(src.slice(m.index, end));
    const decisions = 1 +
      (body.match(/\b(?:if|for|while|case|catch)\b/g) || []).length +
      (body.match(/&&|\|\||\?/g) || []).length;
    found.push({ name: m[1], decisions, line: src.slice(0, m.index).split('\n').length });
  }
  return found;
}

test('every named function in js/*.js and presence/worker.js stays under 10 decisions', () => {
  const jsDir = path.join(root, 'js');
  // enemysprites.js is generated data only, with no named functions.
  const files = fs.readdirSync(jsDir).filter((f) => f.endsWith('.js') && f !== 'enemysprites.js').sort().map((f) => 'js/' + f);
  files.push('presence/worker.js');
  const over = [];
  let total = 0;
  for (const file of files) {
    const funcs = findFunctions(fs.readFileSync(path.join(root, file), 'utf8'));
    assert.ok(funcs.length > 0, file + ' has named functions');
    total += funcs.length;
    for (const f of funcs) if (f.decisions >= 10) over.push(file + ':' + f.line + ' ' + f.name + '=' + f.decisions);
  }
  assert.ok(total > 400, 'scanned all shipped JS functions (' + total + ')');
  assert.deepEqual(over, [], 'functions at 10+ decisions remain: ' + over.join(', '));
});
