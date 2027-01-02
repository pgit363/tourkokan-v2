// The offline phrasebook: phrases ship inside the app (src/Assets/phrasebook),
// so every screen here works with no signal.
import DATA from '../../Assets/phrasebook/phrases.json';

export const DIALECTS = ['mr', 'mal'];
export const BLANK = '____';

const DEVANAGARI = /[ऀ-ॿ]/;
const DEPENDENT_SIGN = /^[ा-्]/; // vowel signs and virama

export const hasDevanagari = s => DEVANAGARI.test(String(s || ''));

export const phrasebookVersion = () => DATA.version;
export const categories = () => DATA.categories;
export const allPhrases = () => DATA.phrases;
export const phraseById = id => DATA.phrases.find(p => p.id === id) || null;
export const phrasesIn = cat => DATA.phrases.filter(p => p.cat === cat);

// A slot value is either typed text or {en, mr} from a place the app knows.
const pick = (value, script) => {
  if (value == null) {return '';}
  if (typeof value === 'string') {return value.trim();}
  const v = script === 'latin' ? value.en || value.mr : value.mr || value.en;
  return String(v || '').trim();
};

/**
 * Fill {slot} markers in one line.
 * lang: 'en' | 'say' (Latin script) or 'mr' | 'mal' (Devanagari).
 * Empty slots show a blank (hyphenated before a vowel sign). A Latin value inside a Devanagari line gets a
 * hyphen before the Marathi suffix ("Malvan-ला"), dropping a vowel sign that
 * can't sit on a Latin letter.
 */
export const fillLine = (template, values = {}, lang = 'mr') => {
  const latin = lang === 'en' || lang === 'say';
  let out = '';
  let rest = String(template || '');
  const re = /\{([a-z]+)\}/;
  let m = rest.match(re);
  while (m) {
    out += rest.slice(0, m.index);
    rest = rest.slice(m.index + m[0].length);
    const v = pick(values[m[1]], latin ? 'latin' : 'deva');
    if (!v && !latin && DEPENDENT_SIGN.test(rest)) {
      // A vowel sign can't sit on the blank's underscores either.
      out += BLANK + '-';
      rest = rest.replace(DEPENDENT_SIGN, '');
    } else if (!v) {
      out += BLANK;
    } else if (!latin && !hasDevanagari(v) && hasDevanagari(rest.charAt(0))) {
      out += v + '-';
      rest = rest.replace(DEPENDENT_SIGN, '');
    } else {
      out += v;
    }
    m = rest.match(re);
  }
  return out + rest;
};

/** The phrase as shown for a dialect: {en, line, say}. */
/** Whether a line still has a {slot} with nothing filled into it. */
export const hasOpenBlank = (template, values = {}) =>
  [...String(template || '').matchAll(/\{([a-z]+)\}/g)].some(
    m => !pick(values[m[1]], 'deva'),
  );

export const renderPhrase = (phrase, dialect = 'mr', values = {}) => {
  const d = DIALECTS.includes(dialect) ? dialect : 'mr';
  return {
    en: fillLine(phrase.text.en, values, 'en'),
    line: fillLine(phrase.text[d], values, d),
    say: fillLine(phrase.say[d], values, 'say'),
    // A line with a blank is not read aloud: the voice would skip the gap.
    open: hasOpenBlank(phrase.text[d], values),
  };
};

const norm = s => String(s || '').toLowerCase().normalize('NFC').trim();

/** Search English, both dialects, pronunciations and keywords. */
export const searchPhrases = (query, list = DATA.phrases) => {
  const q = norm(query);
  if (!q) {return list;}
  return list.filter(p => {
    const hay = [
      p.text.en, p.text.mr, p.text.mal, p.say.mr, p.say.mal,
      ...(p.keywords || []),
    ].map(norm).join(' \u0001 ');
    return q.split(/\s+/).every(word => hay.includes(word));
  });
};

// ── Fares and times for the card ────────────────────────────────────────────

/** "₹1,250" with Indian digit grouping; '' for anything not a positive number. */
export const formatAmount = raw => {
  const n = Number(String(raw ?? '').replace(/[^\d.]/g, ''));
  if (!Number.isFinite(n) || n <= 0) {return '';}
  const [int, dec] = String(Math.round(n * 100) / 100).split('.');
  const last3 = int.slice(-3);
  const head = int.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return '₹' + (head ? head + ',' + last3 : last3) + (dec ? '.' + dec : '');
};

const hm = date => {
  const h = date.getHours();
  const m = String(date.getMinutes()).padStart(2, '0');
  return {h, m, h12: h % 12 === 0 ? 12 : h % 12};
};

/** Marathi part of day, the way people say times aloud. */
export const marathiDayPart = hours => {
  if (hours >= 5 && hours < 12) {return 'सकाळी';}
  if (hours >= 12 && hours < 17) {return 'दुपारी';}
  if (hours >= 17 && hours < 20) {return 'संध्याकाळी';}
  return 'रात्री';
};

export const formatTimeMr = date => {
  if (!(date instanceof Date) || isNaN(date)) {return '';}
  const {h, m, h12} = hm(date);
  return `${marathiDayPart(h)} ${h12}:${m}`;
};

export const formatTimeEn = date => {
  if (!(date instanceof Date) || isNaN(date)) {return '';}
  const {h, m, h12} = hm(date);
  return `${h12}:${m} ${h < 12 ? 'AM' : 'PM'}`;
};

/** Words on the full-screen card itself, in the dialect being spoken. */
export const cardText = dialect => DATA.cardText[dialect === 'mal' ? 'mal' : 'mr'];
