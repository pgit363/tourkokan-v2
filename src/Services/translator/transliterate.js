// Marathi (Devanagari) into easy Latin letters, in the phrasebook's style
// ("Bas stand kuthe aahe?"), so a visitor can say a translated line aloud.
// Long vowels are doubled (aa, ee, oo) and the silent final "a" is dropped.

const CONSONANTS = {
  'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'n',
  'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ञ': 'n',
  'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n',
  'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n',
  'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm',
  'य': 'y', 'र': 'r', 'ल': 'l', 'व': 'v', 'श': 'sh',
  'ष': 'sh', 'स': 's', 'ह': 'h', 'ळ': 'l',
};
const VOWELS = {
  'अ': 'a', 'आ': 'aa', 'इ': 'i', 'ई': 'ee', 'उ': 'u', 'ऊ': 'oo',
  'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au', 'ऋ': 'ru', 'ॲ': 'a', 'ऑ': 'o',
};
const SIGNS = {
  'ा': 'aa', 'ि': 'i', 'ी': 'ee', 'ु': 'u', 'ू': 'oo', 'े': 'e',
  'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ृ': 'ru', 'ॅ': 'a', 'ॉ': 'o',
};
const SHORT_END = {aa: 'a', ee: 'i', oo: 'u'};
const HALANT = '्';
const NUKTA = '़';
const DIGITS = '०१२३४५६७८९';

const isDevanagari = ch => ch >= 'ऀ' && ch <= 'ॿ';

// One word into units: {c: 'k', v: 'a', implicit: true} or {v: 'aa'} or {raw}.
const unitsOf = word => {
  const units = [];
  for (let i = 0; i < word.length; i++) {
    const ch = word[i];
    if (ch === NUKTA) {continue;}
    if (CONSONANTS[ch]) {
      // ज्ञ is said "dny" in Marathi.
      if (ch === 'ज' && word[i + 1] === HALANT && word[i + 2] === 'ञ') {
        units.push({c: 'dny', v: 'a', implicit: true});
        i += 2;
        continue;
      }
      units.push({c: CONSONANTS[ch], v: 'a', implicit: true});
      continue;
    }
    const last = units[units.length - 1];
    if (SIGNS[ch] && last?.c !== undefined) {
      last.v = SIGNS[ch];
      last.implicit = false;
    } else if (ch === HALANT && last?.c !== undefined) {
      last.v = '';
      last.implicit = false;
      last.joined = true;
    } else if (VOWELS[ch]) {
      units.push({v: VOWELS[ch]});
    } else if (ch === 'ं' || ch === 'ँ') {
      units.push({nasal: true});
    } else if (ch === 'ः') {
      units.push({raw: 'h'});
    } else if (DIGITS.includes(ch)) {
      units.push({raw: String(DIGITS.indexOf(ch))});
    } else if (ch === '।' || ch === '॥') {
      units.push({raw: '.'});
    } else {
      units.push({raw: ch});
    }
  }
  return units;
};

const sounds = u => u.c !== undefined && u.v !== '';

const wordToLatin = (word, suffix) => {
  const units = unitsOf(word);
  const cons = units.filter(u => u.c !== undefined);
  if (!cons.length) {return units.map(u => u.raw ?? u.v ?? (u.nasal ? 'n' : '')).join('');}

  // Drop the silent final "a", except after a cluster (समुद्र → samudra).
  const lastIdx = units.length - 1 - [...units].reverse().findIndex(u => u.c !== undefined);
  const last = units[lastIdx];
  const beforeLast = units[lastIdx - 1];
  const onlyTrailing = units.slice(lastIdx + 1).every(u => u.raw !== undefined);
  if (last.implicit && onlyTrailing && !(beforeLast && beforeLast.joined) && cons.length > 1) {
    last.v = '';
  }
  // A middle "a" between two sounded syllables goes too (मालवण → maalvan).
  for (let i = lastIdx - 1; i > 0; i--) {
    const u = units[i];
    const prev = units[i - 1];
    const next = units[i + 1];
    if (u.implicit && prev && (prev.v || prev.c === undefined) && prev.raw === undefined &&
        !prev.joined && next && sounds(next)) {
      u.v = '';
    }
  }

  // Casual spelling shortens a long vowel at the end of a longer word
  // (पाणी → paani, किती → kiti), as the phrasebook writes them.
  const syllables = units.filter(u => u.v).length;
  const end = units[units.length - 1];
  // A case ending joined to a name (Malvan-ला) is short too.
  if ((syllables > 1 || suffix) && end && end.c !== undefined && SHORT_END[end.v]) {
    end.v = SHORT_END[end.v];
  }

  let out = '';
  units.forEach((u, i) => {
    if (u.nasal) {
      const next = units[i + 1];
      out += next && ['p', 'ph', 'b', 'bh', 'm'].includes(next.c) ? 'm' : 'n';
    } else if (u.raw !== undefined) {
      out += u.raw;
    } else {
      out += (u.c || '') + (u.v || '');
    }
  });
  return out;
};

/** Devanagari runs become Latin; anything else (names, digits, ₹) stays. */
export const transliterate = text => {
  const s = String(text || '');
  let out = '';
  let word = '';
  const flush = () => {
    if (word) {out += wordToLatin(word, out.endsWith('-'));}
    word = '';
  };
  for (const ch of s) {
    if (isDevanagari(ch) && ch !== '।' && ch !== '॥') {
      word += ch;
    } else {
      flush();
      out += ch === '।' || ch === '॥' ? '.' : ch;
    }
  }
  flush();
  return out.charAt(0).toUpperCase() + out.slice(1);
};
