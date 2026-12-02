#!/usr/bin/env node
// Rebuilds scripts/google-core-io.json: the Ido lemmas whose io-eo pages Google
// is asked to index (see scripts/google-core.js, issue #192).
//
// Usage (after `node generate_seo.js`, which writes the seo/ shards):
//   node scripts/build-google-core.js <io_wiki_frequency.json> [count=500]
//
// The frequency file is apertium-dev's extractor/work/io_wiki_frequency.json
// (token counts from the Ido Wikipedia dump, built by
// extractor/scripts/build_frequency_io_wiki.py). It is 22 MB and lives outside
// this repo, so CI uses the committed list and never runs this script.
const fs = require('fs');
const path = require('path');
const { rankLemmas, isFrequencyCandidate } = require('./google-core');

const [freqPath, countArg] = process.argv.slice(2);
if (!freqPath) {
  console.error('usage: node scripts/build-google-core.js <io_wiki_frequency.json> [count=500]');
  process.exit(1);
}
const count = Number(countArg || 500);

const seoDir = path.join(__dirname, '..', 'seo');
if (!fs.existsSync(seoDir)) {
  console.error('seo/ is missing: run `node generate_seo.js` first');
  process.exit(1);
}
const io = {};
for (const f of fs.readdirSync(seoDir)) {
  if (f.endsWith('.json') && !f.startsWith('eo-')) Object.assign(io, JSON.parse(fs.readFileSync(path.join(seoDir, f), 'utf8')));
}

const { items } = JSON.parse(fs.readFileSync(freqPath, 'utf8'));
const words = rankLemmas(items, (w) => isFrequencyCandidate(w, io[w])).slice(0, count);

const out = path.join(__dirname, 'google-core-io.json');
fs.writeFileSync(out, JSON.stringify({
  about: 'Most frequent Ido lemmas in Ido Wikipedia; their io-eo pages stay indexable for Google (issue #192). Rebuild: scripts/build-google-core.js',
  source: path.basename(freqPath),
  built: new Date().toISOString().slice(0, 10),
  words,
}, null, 1) + '\n');
console.log(`✅ ${words.length} Ido lemmas written to ${path.relative(process.cwd(), out)}`);
