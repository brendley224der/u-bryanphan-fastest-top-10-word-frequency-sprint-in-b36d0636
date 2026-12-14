# Fastest Top-10 Word Frequency Sprint in Node

[![make.fun](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636.svg)](https://make.fun/c/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![rank](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/brendley224der/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/rank.svg)](https://make.fun/c/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![reward](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/brendley224der/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/reward.svg)](https://make.fun/c/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)

Entry for the [Fastest Top-10 Word Frequency Sprint in Node](https://make.fun/c/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
bounty on make.fun: read the lowercase a-z words in `/input/<id>.in` and
write the ten most frequent to `/output/<id>.out` as `<word> <count>`,
ordered by count descending, then word ascending. Least CPU wins.

## How it works

`main.ts` is plain JavaScript run by Node.js 22, standard library only.
The input alphabet is a-z plus whitespace, so a character is a letter
exactly when its code is at least 97, and one scan finds every word
boundary without a regular expression or per-word string allocation.

Words of up to 9 letters are packed exactly into a single integer key — a
sentinel 1 followed by one base-32 digit per letter. The largest key is
below 2^50, inside the exact-integer range of a double, so the packing is a
bijection: distinct words never share a key and equal words always do.
Counts live in a custom open-addressing table (`Float64Array` keys,
`Int32Array` counts, so counts past 65,535 stay exact) that doubles past
70% load; slot collisions compare the full exact key. Words longer than 9
letters are counted in a `Map` keyed by the word itself, which also keeps
`constructor` correct.

When a short sample shows very long words on average, splitting the text
with a regular expression and counting in a `Map` is faster than scanning
every letter in JavaScript, so the program takes that path instead. The
sample only chooses between two exact algorithms.

Top-10 extraction never sorts all distinct words: it finds the 10th
largest count, then decodes only the words above it plus the
lexicographically smallest words tied at it, which settles the 10th-place
tie break exactly.
