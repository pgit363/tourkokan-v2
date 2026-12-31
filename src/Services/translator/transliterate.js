// Marathi (Devanagari) into easy Latin letters, in the phrasebook's style
// ("Bas stand kuthe aahe?"), so a visitor can say a translated line aloud.
// Long vowels are doubled (aa, ee, oo) and the silent final "a" is dropped.

const CONSONANTS = {
  'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'n',
  'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'zh', 'ञ': 'n',
  'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n',
  'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n',
  'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm',
  'य': 'y', 'र': 'r', 'ल': 'l', 'व': 'v', 'श': 'sh',
  'ष': 'sh', 'स': 's', 'ह': 'h', 'ळ': 'l', 'ऱ': 'r',
  // Letters written with a dot (nukta) as one character.
  'क़': 'k', 'ख़': 'kh', 'ग़': 'g', 'ज़': 'z', 'ड़': 'd', 'ढ़': 'dh', 'फ़': 'f', 'य़': 'y',
};
// A dot under a plain letter changes its sound the same way.
const NUKTA_OF = {'ज': 'z', 'फ': 'f', 'क': 'k', 'ख': 'kh', 'ग': 'g', 'ड': 'd', 'ढ': 'dh'};
// Common words the rules below would misread.
const WORDS = {
  'कृपया': 'krupaya', 'रुपये': 'rupaye', 'रुपया': 'rupaya', 'रुपयांना': 'rupayaanna',
};
const JOINERS = '\u200c\u200d'; // zero-width (non-)joiner: invisible, kept inside a word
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
    if (ch === NUKTA || JOINERS.includes(ch)) {continue;}
    if (CONSONANTS[ch]) {
      // ज्ञ is said "dny" in Marathi.
      if (ch === 'ज' && word[i + 1] === HALANT && word[i + 2] === 'ञ') {
        units.push({c: 'dny', v: 'a', implicit: true});
        i += 2;
        continue;
      }
      const nukta = word[i + 1] === NUKTA && NUKTA_OF[ch];
      units.push({c: nukta || CONSONANTS[ch], v: 'a', implicit: true, k: ch});
      continue;
    }
    const last = units[units.length - 1];
    if (SIGNS[ch] && last?.c !== undefined) {
      last.v = SIGNS[ch];
      last.implicit = false;
    } else if (SIGNS[ch] && last?.v) {
      // अ‍ॅ, अ‍ॉ: the sign only shades the vowel already written.
      last.v = SIGNS[ch];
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
    } else if (!isDevanagari(ch)) {
      units.push({raw: ch});
    }
    // Any other Devanagari mark has no Latin spelling: leave it out.
  }
  return units;
};

const sounds = u => u.c !== undefined && u.v !== '';

const wordToLatin = (word, suffix) => {
  if (WORDS[word]) {return WORDS[word];}
  const units = unitsOf(word);
  const cons = units.filter(u => u.c !== undefined);
  if (!cons.length) {return units.map(u => u.raw ?? u.v ?? (u.nasal ? 'n' : '')).join('');}
  const syllablesAtStart = units.filter(u => u.c !== undefined || u.v).length;

  const lastIdx = units.length - 1 - [...units].reverse().findIndex(u => u.c !== undefined);
  const last = units[lastIdx];
  const beforeLast = units[lastIdx - 1];
  const tail = units.slice(lastIdx + 1);
  // A nasal on the last "a" is said as a short "a" (होतं → hota, थोडं → thoda).
  const softEnd = last.implicit && tail.length && tail[0].nasal &&
    tail.slice(1).every(u => u.raw !== undefined || u.c === 'y');
  if (softEnd) {tail[0].silent = true;}
  // …and before a final य (बुडतंय → budtay).
  if (last.c === 'y' && last.implicit && units[lastIdx - 1]?.nasal && units[lastIdx - 2]?.implicit) {
    units[lastIdx - 1].silent = true;
  }
  // Drop the silent final "a" (एक → ek, मालवण → maalvan), except after a
  // cluster (समुद्र → samudra) unless that cluster is one doubled letter
  // (रद्द → radd).
  const onlyTrailing = tail.every(u => u.raw !== undefined);
  const geminate = beforeLast?.joined && beforeLast.k === last.k;
  if (last.implicit && onlyTrailing && (!beforeLast?.joined || geminate) && syllablesAtStart > 1) {
    last.v = '';
  }
  // A middle "a" between two sounded syllables goes too (मालवण → maalvan,
  // तुमच्या → tumchya).
  const soundsNext = i => {
    const next = units[i + 1];
    if (!next) {return false;}
    if (sounds(next)) {return true;}
    // Before a consonant joined to य (च्या, म्या) the "a" goes; before other
    // clusters it stays (नमस्कार → namaskaar, सुरक्षित → surakshit).
    return !!next.joined && units[i + 2]?.c === 'y' && sounds(units[i + 2]);
  };
  for (let i = lastIdx - 1; i > 0; i--) {
    const u = units[i];
    const prev = units[i - 1];
    if (u.implicit && prev && (prev.v || prev.c === undefined) && prev.raw === undefined &&
        !prev.joined && soundsNext(i)) {
      u.v = '';
    }
  }

  // Casual spelling writes a final "aa" short (का → ka, आला → aala), and a
  // final "ee"/"oo" short in a longer word (पाणी → paani, किती → kiti).
  const syllables = units.filter(u => u.v).length;
  const end = units[units.length - 1];
  // A case ending joined to a name (Malvan-ला) is short too.
  if (end && end.c !== undefined && SHORT_END[end.v] &&
      (end.v === 'aa' || syllables > 1 || suffix)) {
    end.v = SHORT_END[end.v];
  }

  let out = '';
  units.forEach((u, i) => {
    if (u.nasal && u.silent) {
      // said as the vowel before it
    } else if (u.nasal) {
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
    if ((isDevanagari(ch) && ch !== '।' && ch !== '॥') || (word && JOINERS.includes(ch))) {
      word += ch;
    } else {
      flush();
      out += ch === '।' || ch === '॥' ? '.' : ch;
    }
  }
  flush();
  return out.charAt(0).toUpperCase() + out.slice(1);
};
