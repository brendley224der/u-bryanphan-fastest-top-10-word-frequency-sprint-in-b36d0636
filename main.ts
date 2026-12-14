// Fastest Top-10 Word Frequency Sprint in Node.
//
// Reads the only file in /input (lowercase a-z words separated by
// whitespace) and writes the ten most frequent words to /output/<id>.out,
// one per line as "<word> <count>", ordered by count descending and then
// word ascending in byte order. Fewer than ten distinct words: all of them.
//
// Method
// ------
// The input alphabet is only a-z plus whitespace (space, tab, LF, CR), so a
// character is a letter exactly when its code is >= 97. One left-to-right
// scan finds word boundaries; no regular expression and no per-word string
// allocation on the main path.
//
// Words of up to 9 letters are packed exactly into one integer key: a
// sentinel 1 followed by one base-32 digit per letter (a=1 .. z=26). The
// largest such key is below 32^10 = 2^50, well inside the exact-integer
// range of a double, so distinct short words always get distinct keys and
// equal words always get the same key -- the packing is a bijection, not a
// hash, so no word comparison is ever needed for them. Counts live in a
// custom open-addressing table (Float64Array keys, Int32Array counts, so
// counts far past 65,535 are exact) that doubles whenever it passes 70%
// load. Only the low 32 bits of the key are mixed to pick a slot; slot
// collisions are resolved by comparing the full exact key.
//
// Words longer than 9 letters (rare outside the long-word test) are counted
// in a Map keyed by the word itself, which also keeps words like
// "constructor" correct.
//
// If a short sample of the file shows very long words on average, slicing
// words out with a regular expression and counting them in a Map is faster
// than scanning every letter in JavaScript, so that path is used instead.
// The sample only chooses between two exact algorithms; both count every
// word in the whole file.
//
// Top-10 extraction never sorts all distinct words. It first finds the 10th
// largest count T, then decodes only words counted more than T times (at
// most nine of them) plus, among words counted exactly T times, the
// lexicographically smallest ones needed to fill the ten places. That gives
// the exact tie break at the 10th place without decoding the rest.

const fs = require('fs');

// Insert [word, count] into `top`, kept sorted by count desc, word asc,
// truncated to ten entries.
function insertTop(top, word, count) {
  if (top.length === 10) {
    const last = top[9];
    if (count < last[1] || (count === last[1] && word > last[0])) return;
  }
  let pos = top.length < 10 ? top.length : 9;
  while (pos > 0) {
    const prev = top[pos - 1];
    if (count > prev[1] || (count === prev[1] && word < prev[0])) pos--;
    else break;
  }
  top.splice(pos, 0, [word, count]);
  if (top.length > 10) top.length = 10;
}

function finish(top) {
  let out = '';
  for (let i = 0; i < top.length; i++) out += top[i][0] + ' ' + top[i][1] + '\n';
  return out;
}

// Inverse of the base-32 packing described above.
function decodeKey(key) {
  let word = '';
  while (key > 1) {
    const digit = key % 32;
    word = String.fromCharCode(96 + digit) + word;
    key = (key - digit) / 32;
  }
  return word;
}

// Exact counting for long-word inputs: split in C++ and count in a Map.
function solveBySplit(s) {
  const counts = new Map();
  const words = s.split(/[^a-z]+/);
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (w) counts.set(w, (counts.get(w) || 0) + 1);
  }
  const top = [];
  for (const [w, c] of counts) insertTop(top, w, c);
  return finish(top);
}

// Exact counting for ordinary inputs: packed-key table plus a Map for the
// occasional word longer than 9 letters.
function solveByPacking(s) {
  const n = s.length;
  let cap = 1024;
  while (cap < n / 8) cap *= 2;
  let mask = cap - 1;
  let keys = new Float64Array(cap);
  let cnts = new Int32Array(cap);
  let occ = new Int32Array(cap); // occupied slot indices, in insert order
  let distinct = 0;
  const longCounts = new Map();

  let i = 0;
  while (i < n) {
    while (i < n && s.charCodeAt(i) < 97) i++; // skip whitespace
    const start = i;
    let key = 1;
    while (i < n) {
      const c = s.charCodeAt(i);
      if (c < 97) break;
      if (i - start < 10) key = key * 32 + (c - 96); // pack first 10 letters
      i++;
    }
    const len = i - start;
    if (len === 0) break;
    if (len <= 9) {
      let h = Math.imul(key | 0, 2654435761);
      h ^= h >>> 16;
      let idx = h & mask;
      for (;;) {
        const k = keys[idx];
        if (k === key) {
          cnts[idx]++;
          break;
        }
        if (k === 0) {
          keys[idx] = key;
          cnts[idx] = 1;
          occ[distinct++] = idx;
          if (distinct > cap * 0.7) {
            // Grow: rehash every occupied slot into a table twice as big.
            const oldKeys = keys, oldCnts = cnts, oldOcc = occ, oldDistinct = distinct;
            cap *= 2;
            mask = cap - 1;
            keys = new Float64Array(cap);
            cnts = new Int32Array(cap);
            occ = new Int32Array(cap);
            distinct = 0;
            for (let j = 0; j < oldDistinct; j++) {
              const oi = oldOcc[j];
              const kk = oldKeys[oi];
              let hh = Math.imul(kk | 0, 2654435761);
              hh ^= hh >>> 16;
              let ii = hh & mask;
              while (cnts[ii]) ii = (ii + 1) & mask;
              keys[ii] = kk;
              cnts[ii] = oldCnts[oi];
              occ[distinct++] = ii;
            }
          }
          break;
        }
        idx = (idx + 1) & mask;
      }
    } else {
      const w = s.slice(start, i);
      longCounts.set(w, (longCounts.get(w) || 0) + 1);
    }
  }

  const top = [];
  if (distinct + longCounts.size <= 10) {
    for (let j = 0; j < distinct; j++) {
      const idx = occ[j];
      insertTop(top, decodeKey(keys[idx]), cnts[idx]);
    }
    for (const [w, c] of longCounts) insertTop(top, w, c);
    return finish(top);
  }

  // The ten largest counts, descending; the last one is the threshold T.
  const topCounts = [];
  const noteCount = (c) => {
    if (topCounts.length === 10 && c <= topCounts[9]) return;
    let pos = topCounts.length < 10 ? topCounts.length : 9;
    while (pos > 0 && c > topCounts[pos - 1]) pos--;
    topCounts.splice(pos, 0, c);
    if (topCounts.length > 10) topCounts.length = 10;
  };
  for (let j = 0; j < distinct; j++) noteCount(cnts[occ[j]]);
  for (const c of longCounts.values()) noteCount(c);

  const threshold = topCounts[9];
  let above = 0;
  for (const c of topCounts) if (c > threshold) above++;
  const need = 10 - above; // places filled from words counted exactly T times
  const tied = []; // the `need` lexicographically smallest such words

  const consider = (word, c) => {
    if (c > threshold) {
      insertTop(top, word, c);
    } else if (c === threshold) {
      if (tied.length === need && word > tied[need - 1]) return;
      let pos = tied.length < need ? tied.length : need - 1;
      while (pos > 0 && word < tied[pos - 1]) pos--;
      tied.splice(pos, 0, word);
      if (tied.length > need) tied.length = need;
    }
  };
  for (let j = 0; j < distinct; j++) {
    const idx = occ[j];
    const c = cnts[idx];
    if (c >= threshold) consider(decodeKey(keys[idx]), c);
  }
  for (const [w, c] of longCounts) if (c >= threshold) consider(w, c);
  for (const w of tied) insertTop(top, w, threshold);
  return finish(top);
}

function solve(s) {
  // Sample the head of the file: with very long words on average the
  // split-and-Map path wins; otherwise the packed-key scan does.
  const m = Math.min(s.length, 4096);
  let letters = 0;
  let words = 0;
  let inWord = false;
  for (let i = 0; i < m; i++) {
    if (s.charCodeAt(i) > 96) {
      letters++;
      if (!inWord) {
        words++;
        inWord = true;
      }
    } else {
      inWord = false;
    }
  }
  if (words > 0 && letters / words > 12) return solveBySplit(s);
  return solveByPacking(s);
}

// The grader mounts the case at /input and /output and names those
// directories in the environment; fall back to the mount points themselves.
const inputDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const name = fs.readdirSync(inputDir)[0];
const text = fs.readFileSync(inputDir + '/' + name, 'latin1');
fs.writeFileSync(outputDir + '/' + name.slice(0, -2) + 'out', solve(text));
