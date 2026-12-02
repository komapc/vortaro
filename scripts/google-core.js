// Which word pages Google is asked to index (issue #192).
//
// Google has kept the whole lipu.dev domain at ~0 impressions since 10-28 and
// leaves even the homepages "Crawled - currently not indexed": a site-level
// quality call on a new domain that exposed ~52k programmatic word pages. Every
// non-thin word page outside a small core now carries
// <meta name="googlebot" content="noindex,follow">; Bing and Yandex still see
// all of them (Bing indexes them and keeps growing).
//
// The core is the most frequent Ido lemmas in Ido Wikipedia
// (google-core-io.json, built by scripts/build-google-core.js) plus the
// homepage core vocabulary, and on the eo-io side the page of each kept Ido
// word's primary translation plus the homepage core vocabulary.

// Ido is fully regular, so inflected tokens map back to dictionary lemmas with
// a handful of suffix rules: verb forms (-as/-is/-os/-us/-ez, the -ir/-or
// infinitives and the participles) -> -ar, noun plural -i -> -o. Lemma
// candidates come before the raw token, so "esas" counts for "esar" even if a
// participle like "evante" is itself a headword.
const VERB_SUFFIXES = ['anta', 'inta', 'onta', 'ata', 'ita', 'ota', 'ante', 'inte', 'onte',
  'as', 'is', 'os', 'us', 'ez', 'ir', 'or'];

function lemmaCandidates(token) {
  const out = [];
  for (const suf of VERB_SUFFIXES) {
    if (token.length > suf.length + 1 && token.endsWith(suf)) {
      out.push(token.slice(0, -suf.length) + 'ar');
    }
  }
  if (token.length > 2 && token.endsWith('i')) {
    out.push(token.slice(0, -1) + 'o');
  }
  out.push(token);
  return out;
}

// items: [{token, count, lower?}] (Ido Wikipedia token counts).
// isLemma(word) -> true when word is an indexable io-eo headword.
// Returns lemmas sorted by summed frequency, most frequent first.
function rankLemmas(items, isLemma) {
  const counts = new Map();
  for (const it of items) {
    const token = String(it.token || '');
    if (!/^\p{Ll}/u.test(token)) {
      continue; // capitalised = names, not vocabulary
    }
    const n = Number(it.lower ?? it.count) || 0;
    const lemma = lemmaCandidates(token).find(isLemma);
    if (lemma) {
      counts.set(lemma, (counts.get(lemma) || 0) + n);
    }
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
    .map(([w]) => w);
}

// Only lowercase single words that are not thin can be in the core.
const isCoreCandidate = (headword, data) => !!data && !data.t
  && !/\s/.test(headword) && /^\p{Ll}/u.test(headword);

// Frequent Wikipedia tokens that are dictionary noise rather than Ido words:
// foreign words and abbreviations (von, in, km, ex) have no paradigm, and
// English "the" slipped in as an adverb.
const NOT_IDO = new Set(['the']);
const isFrequencyCandidate = (headword, data) => isCoreCandidate(headword, data)
  && (data.m || []).length > 0 && !NOT_IDO.has(headword);

// Some Esperanto headwords are inflected verb forms (elektas, nomis) that the
// extractor took over as glosses; an Esperanto verb lemma ends in -i.
const isEoVerbForm = (headword, data) => (data.m || []).some((m) => m.includes('vblex'))
  && !headword.endsWith('i');

module.exports = { lemmaCandidates, rankLemmas, isCoreCandidate, isFrequencyCandidate, isEoVerbForm };
