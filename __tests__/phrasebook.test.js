jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

import DATA from '../src/Assets/phrasebook/phrases.json';
import {
  BLANK,
  fillLine,
  renderPhrase,
  hasOpenBlank,
  searchPhrases,
  formatAmount,
  formatTimeMr,
  formatTimeEn,
  marathiDayPart,
  phraseById,
} from '../src/Services/phrasebook/phrases';
import {
  addToHistory,
  getHistory,
  setConfirmed,
  clearHistory,
  HISTORY_LIMIT,
  getDialect,
  saveDialect,
} from '../src/Services/phrasebook/history';

const slotsIn = s => (String(s).match(/\{([a-z]+)\}/g) || []).map(x => x.slice(1, -1)).sort();

describe('phrase file', () => {
  const cats = DATA.categories.map(c => c.code);

  test('no line leaves a vowel sign loose when its blank is empty', () => {
    for (const p of DATA.phrases) {
      for (const d of ['mr', 'mal']) {
        expect([p.id, fillLine(p.text[d], {}, d)]).not.toEqual([p.id, expect.stringMatching(/_[\u093E-\u094D]/)]);
      }
    }
  });

  test('every phrase is complete and in a known category', () => {
    expect(DATA.phrases.length).toBeGreaterThanOrEqual(100);
    for (const p of DATA.phrases) {
      expect(cats).toContain(p.cat);
      for (const k of ['en', 'mr', 'mal']) {expect(p.text[k]).toEqual(expect.any(String));}
      for (const k of ['mr', 'mal']) {expect(p.say[k]).toEqual(expect.any(String));}
      expect(p.text.mr).toMatch(/[ऀ-ॿ]/);
      expect(p.text.mal).toMatch(/[ऀ-ॿ]/);
      expect(p.say.mr).not.toMatch(/[ऀ-ॿ]/);
    }
  });

  test('ids are unique', () => {
    const ids = DATA.phrases.map(p => p.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  test('slot markers match the declared slots in every line', () => {
    for (const p of DATA.phrases) {
      const want = (p.slots || []).slice().sort();
      for (const line of [p.text.en, p.text.mr, p.text.mal, p.say.mr, p.say.mal]) {
        expect([p.id, slotsIn(line)]).toEqual([p.id, want]);
      }
    }
  });

  test('cards are only fare or time', () => {
    for (const p of DATA.phrases) {
      if (p.card) {expect(['fare', 'time']).toContain(p.card);}
    }
  });

  test('every category has phrases', () => {
    for (const c of cats) {expect(DATA.phrases.some(p => p.cat === c)).toBe(true);}
  });
});

describe('fillLine', () => {
  test('shows a blank for an empty slot', () => {
    expect(fillLine('ही बस {place}ला जाते का?', {}, 'mr')).toBe(`ही बस ${BLANK}ला जाते का?`);
    expect(fillLine('ही गाडी {place}ाक जाता काय?', {}, 'mal')).toBe(`ही गाडी ${BLANK}-क जाता काय?`);
  });

  test('uses the Marathi name in Devanagari lines and the English name elsewhere', () => {
    const v = {place: {en: 'Malvan', mr: 'मालवण'}};
    expect(fillLine('ही बस {place}ला जाते का?', v, 'mr')).toBe('ही बस मालवणला जाते का?');
    expect(fillLine('ही गाडी {place}ाक जाता काय?', v, 'mal')).toBe('ही गाडी मालवणाक जाता काय?');
    expect(fillLine('Hee bas {place}-la jaate ka?', v, 'say')).toBe('Hee bas Malvan-la jaate ka?');
    expect(fillLine('Does this bus go to {place}?', v, 'en')).toBe('Does this bus go to Malvan?');
  });

  test('typed Latin text gets a hyphen and loses a vowel sign it cannot carry', () => {
    expect(fillLine('ही बस {place}ला जाते का?', {place: 'Malvan'}, 'mr')).toBe('ही बस Malvan-ला जाते का?');
    expect(fillLine('ही गाडी {place}ाक जाता काय?', {place: 'Malvan'}, 'mal')).toBe('ही गाडी Malvan-क जाता काय?');
  });

  test('typed Marathi text is used everywhere', () => {
    expect(fillLine('Where is {place}?', {place: 'देवगड'}, 'en')).toBe('Where is देवगड?');
  });

  test('renderPhrase picks the dialect and falls back to Marathi', () => {
    const p = phraseById('bus_stand');
    expect(renderPhrase(p, 'mal').line).toBe(p.text.mal);
    expect(renderPhrase(p, 'xx').line).toBe(p.text.mr);
  });
});

describe('searchPhrases', () => {
  test('finds by English, keyword, Marathi and pronunciation', () => {
    expect(searchPhrases('toilet').map(p => p.id)).toContain('food_toilet');
    expect(searchPhrases('upi').length).toBeGreaterThan(0);
    expect(searchPhrases('तिकीट').map(p => p.id)).toContain('bus_fare');
    expect(searchPhrases('kuthe').length).toBeGreaterThan(3);
  });

  test('every word must match; empty query returns all', () => {
    expect(searchPhrases('bus zzzz')).toEqual([]);
    expect(searchPhrases('  ').length).toBe(DATA.phrases.length);
  });
});

describe('fares and times', () => {
  test('formatAmount groups the Indian way', () => {
    expect(formatAmount('120')).toBe('₹120');
    expect(formatAmount('1250')).toBe('₹1,250');
    expect(formatAmount('125000')).toBe('₹1,25,000');
    expect(formatAmount('₹ 85')).toBe('₹85');
    expect(formatAmount('')).toBe('');
    expect(formatAmount('0')).toBe('');
    expect(formatAmount('abc')).toBe('');
  });

  test('marathiDayPart', () => {
    expect(marathiDayPart(6)).toBe('सकाळी');
    expect(marathiDayPart(12)).toBe('दुपारी');
    expect(marathiDayPart(16)).toBe('दुपारी');
    expect(marathiDayPart(18)).toBe('संध्याकाळी');
    expect(marathiDayPart(21)).toBe('रात्री');
    expect(marathiDayPart(2)).toBe('रात्री');
  });

  test('times in Marathi and English', () => {
    const d = new Date(2026, 11, 30, 16, 15);
    expect(formatTimeMr(d)).toBe('दुपारी 4:15');
    expect(formatTimeEn(d)).toBe('4:15 PM');
    expect(formatTimeEn(new Date(2026, 11, 30, 0, 5))).toBe('12:05 AM');
    expect(formatTimeMr(new Date(2026, 11, 30, 12, 0))).toBe('दुपारी 12:00');
    expect(formatTimeMr(null)).toBe('');
  });
});

describe('history', () => {
  beforeEach(() => clearHistory());

  test('keeps the newest 15, newest first', async () => {
    for (let i = 0; i < HISTORY_LIMIT + 3; i++) {await addToHistory({phraseId: `p${i}`});}
    const list = await getHistory();
    expect(list).toHaveLength(HISTORY_LIMIT);
    expect(list[0].phraseId).toBe(`p${HISTORY_LIMIT + 2}`);
    expect(list[0].confirmed).toBeNull();
  });

  test('records the answer on one card only', async () => {
    const a = await addToHistory({phraseId: 'a'});
    await addToHistory({phraseId: 'b'});
    await setConfirmed(a, true);
    const list = await getHistory();
    expect(list.find(e => e.id === a).confirmed).toBe(true);
    expect(list.find(e => e.phraseId === 'b').confirmed).toBeNull();
  });

  test('remembers the dialect, Marathi by default', async () => {
    expect(await getDialect()).toBe('mr');
    await saveDialect('mal');
    expect(await getDialect()).toBe('mal');
    await saveDialect('nonsense');
    expect(await getDialect()).toBe('mr');
  });
});

describe('blanks', () => {
  test('a line with an empty blank is open, and closed once it is filled', () => {
    expect(hasOpenBlank('{place}ला बस कधी आहे?', {})).toBe(true);
    expect(hasOpenBlank('{place}ला बस कधी आहे?', {place: ''})).toBe(true);
    expect(hasOpenBlank('{place}ला बस कधी आहे?', {place: 'Malvan'})).toBe(false);
    expect(hasOpenBlank('{place}ला बस कधी आहे?', {place: {en: 'Malvan', mr: 'मालवण'}})).toBe(false);
    expect(hasOpenBlank('नमस्कार', {})).toBe(false);
  });

  test('renderPhrase says when its line is open', () => {
    const p = {text: {en: 'Bus to {place}?', mr: '{place}ला बस?', mal: '{place}क बस?'}, say: {mr: '{place}la bas?', mal: '{place}ka bas?'}};
    expect(renderPhrase(p, 'mr', {}).open).toBe(true);
    expect(renderPhrase(p, 'mal', {place: 'Kudal'}).open).toBe(false);
  });
});
