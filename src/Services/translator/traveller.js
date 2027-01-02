// The traveller's own language (Russian, German, Hindi…), shared by Kokan
// Budy's translator and its ready phrases, and the phrases' English lines
// translated into it on the phone. Translations are kept on the phone so each
// line is translated once.
import {useEffect, useState} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {MARATHI, deviceLanguage, languageByCode} from './languages';
import {translate, translatorSupported} from './translate';

export const LANG_KEY = 'translator.language';
const CACHE_KEY = 'translator.phrases.v1';

/** The traveller's language: the one they picked, else the phone's. */
export const getTravellerLanguage = async () => {
  if (!translatorSupported) {return 'en';}
  try {
    const saved = await AsyncStorage.getItem(LANG_KEY);
    if (saved && saved !== MARATHI && languageByCode(saved)) {return saved;}
  } catch (e) {
    // fall through to the phone's language
  }
  return deviceLanguage();
};

export const saveTravellerLanguage = code => AsyncStorage.setItem(LANG_KEY, code);

// ── Phrase lines in the traveller's language ───────────────────────────────

let cache = null; // {"ru|Where is the bus stand?": "Где автобусная станция?"}
let saveTimer = null;
const listeners = new Set();

const loadCache = async () => {
  if (cache) {return cache;}
  try {
    cache = JSON.parse((await AsyncStorage.getItem(CACHE_KEY)) || '{}') || {};
  } catch (e) {
    cache = {};
  }
  return cache;
};

const persist = () => {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    AsyncStorage.setItem(CACHE_KEY, JSON.stringify(cache)).catch(() => {});
  }, 500);
};

// One translation at a time: a screen of phrases asks for a dozen at once.
let queue = Promise.resolve();
const missingPacks = new Set(); // languages whose pack isn't on the phone
let generation = 0; // bumped when a pack arrives, so lines ask again

const translateLine = (lang, text) => {
  queue = queue.then(async () => {
    const key = `${lang}|${text}`;
    if (cache[key] || missingPacks.has(lang)) {return;}
    const res = await translate(text, 'en', lang);
    if (res.ok && res.text) {
      cache[key] = res.text;
      persist();
    } else if (res.reason === 'model_missing') {
      missingPacks.add(lang);
    }
    listeners.forEach(fn => fn());
  });
  return queue;
};

/** Call after the traveller downloads a language pack. */
export const packDownloaded = lang => {
  missingPacks.delete(lang);
  generation++;
  listeners.forEach(fn => fn());
};

/**
 * An English phrase line in the traveller's language. Returns
 * {text, translated, missingPack}: the English until the translation is in,
 * and missingPack when the language's pack still has to be downloaded.
 */
export const useTravellerLine = (lang, english) => {
  const [, setTick] = useState(0);
  useEffect(() => {
    const bump = () => setTick(n => n + 1);
    listeners.add(bump);
    return () => listeners.delete(bump);
  }, []);
  const needs = !!english && !!lang && lang !== 'en' && translatorSupported;
  const round = generation;
  useEffect(() => {
    if (!needs) {return;}
    loadCache().then(() => translateLine(lang, english));
  }, [needs, lang, english, round]);
  const hit = needs && cache ? cache[`${lang}|${english}`] : null;
  return {
    text: hit || english || '',
    translated: !!hit,
    missingPack: needs && !hit && missingPacks.has(lang),
  };
};

/** Cached translations for a language, for searching what's on screen. */
export const cachedLines = lang => {
  if (!cache || !lang || lang === 'en') {return {};}
  const prefix = `${lang}|`;
  const out = {};
  Object.keys(cache).forEach(k => {
    if (k.startsWith(prefix)) {out[k.slice(prefix.length)] = cache[k];}
  });
  return out;
};

/** For tests: forget everything kept in memory. */
export const resetTravellerCache = () => {
  cache = null;
  missingPacks.clear();
  queue = Promise.resolve();
};

/** The traveller's language for screens that only show it (null until read). */
export const useTravellerLanguage = () => {
  const [lang, setLang] = useState(null);
  useEffect(() => {
    let live = true;
    getTravellerLanguage().then(code => live && setLang(code));
    return () => {
      live = false;
    };
  }, []);
  return lang;
};
