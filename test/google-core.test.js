const fs = require('fs');
const path = require('path');
const { lemmaCandidates, rankLemmas, isCoreCandidate, isFrequencyCandidate, isEoVerbForm } = require('../scripts/google-core');

describe('lemmaCandidates', () => {
  test.each([
    ['esas', 'esar'], ['esis', 'esar'], ['esos', 'esar'], ['esus', 'esar'], ['esez', 'esar'],
    ['evante', 'evar'], ['naskinta', 'naskar'], ['konstruktita', 'konstruktar'],
    ['habitanti', 'habitanto'], ['urbo', 'urbo'], ['la', 'la'],
  ])('%s -> %s', (token, lemma) => {
    expect(lemmaCandidates(token)).toContain(lemma);
  });

  test('lemma candidates come before the raw token', () => {
    const c = lemmaCandidates('evante');
    expect(c.indexOf('evar')).toBeLessThan(c.indexOf('evante'));
    expect(c[c.length - 1]).toBe('evante');
  });

  test('short tokens are not stripped to nothing', () => {
    expect(lemmaCandidates('is')).toEqual(['is']);
    expect(lemmaCandidates('ri')).toEqual(['ri']);
  });
});

describe('rankLemmas', () => {
  const lemmas = new Set(['esar', 'evar', 'evante', 'urbo', 'la']);
  const isLemma = (w) => lemmas.has(w);

  test('sums inflected forms into the lemma and sorts by frequency', () => {
    const items = [
      { token: 'la', count: 50 },
      { token: 'esas', count: 30 }, { token: 'esis', count: 30 },
      { token: 'urbi', count: 10 }, { token: 'urbo', count: 5 },
    ];
    expect(rankLemmas(items, isLemma)).toEqual(['esar', 'la', 'urbo']);
  });

  test('an inflected headword counts for its lemma, not for itself', () => {
    expect(rankLemmas([{ token: 'evante', count: 9 }], isLemma)).toEqual(['evar']);
  });

  test('uses the lowercase count when present and skips capitalised tokens', () => {
    const items = [{ token: 'la', count: 100, lower: 1 }, { token: 'urbo', count: 2 }, { token: 'Esar', count: 999 }];
    expect(rankLemmas(items, isLemma)).toEqual(['urbo', 'la']);
  });
});

describe('isCoreCandidate', () => {
  test.each([
    ['urbo', { e: ['urbo'] }, true],
    ['urbo', undefined, false],
    ['Parizo', { e: ['Parizo'] }, false],
    ['ronda tablo', { e: ['ronda tablo'] }, false],
    ['urbo', { e: ['urbo'], t: 1 }, false],
  ])('%s %j -> %s', (w, data, expected) => {
    expect(isCoreCandidate(w, data)).toBe(expected);
  });
});

describe('isFrequencyCandidate', () => {
  test.each([
    ['urbo', { e: ['urbo'], m: ['o__n'] }, true],
    ['von', { e: ['von'], m: [] }, false], // foreign word, no paradigm
    ['km', { e: ['kilometro'] }, false],
    ['the', { e: ['the'], m: ['e__adv'] }, false],
    ['urbo', { e: ['urbo'], m: ['o__n'], t: 1 }, false],
  ])('%s %j -> %s', (w, data, expected) => {
    expect(isFrequencyCandidate(w, data)).toBe(expected);
  });
});

describe('isEoVerbForm', () => {
  test.each([
    ['elektas', { m: ['ar__vblex'] }, true],
    ['nomis', { m: ['ar__vblex'] }, true],
    ['havi', { m: ['ar__vblex'] }, false],
    ['ĝis', { m: ['__ij'] }, false],
    ['domo', { m: ['o__n'] }, false],
    ['kiu', {}, false],
  ])('%s %j -> %s', (w, data, expected) => {
    expect(isEoVerbForm(w, data)).toBe(expected);
  });
});

describe('scripts/google-core-io.json', () => {
  const file = JSON.parse(fs.readFileSync(path.join(__dirname, '../scripts/google-core-io.json'), 'utf8'));

  test('holds a few hundred unique lowercase single words', () => {
    expect(file.words.length).toBeGreaterThanOrEqual(200);
    expect(file.words.length).toBeLessThanOrEqual(1000);
    expect(new Set(file.words).size).toBe(file.words.length);
    for (const w of file.words) expect(w).toMatch(/^\p{Ll}\S*$/u);
  });

  test('starts with the most frequent Ido words', () => {
    expect(file.words.slice(0, 10)).toEqual(expect.arrayContaining(['la', 'di', 'esar', 'en']));
  });
});
