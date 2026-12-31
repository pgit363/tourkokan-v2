// Translation on the phone with Google ML Kit: free, and offline once the two
// language packs (about 30 MB each) are on the phone. English is built in.
// ML Kit can't say which packs are present, so the app keeps its own record
// and trusts a failed translation over it. Android only for now: the
// library has no working iOS side, so nothing here loads there.
import {Platform} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {createLogger} from '../Logger';

let Native = null;
const engine = () => {
  if (Platform.OS !== 'android') {return null;}
  if (!Native) {
    const mod = require('@react-native-ml-kit/translate-text');
    Native = mod.default || mod;
  }
  return Native;
};

/** Whether this phone can translate at all (Android today). */
export const translatorSupported = Platform.OS === 'android';

const log = createLogger('Translate');
export const MODELS_KEY = 'translator.models.v1';

const readModels = async () => {
  try {
    const list = JSON.parse((await AsyncStorage.getItem(MODELS_KEY)) || '[]');
    return new Set(Array.isArray(list) ? list : []);
  } catch (e) {
    return new Set();
  }
};

const markModels = async (codes, present) => {
  const set = await readModels();
  codes.forEach(c => (present ? set.add(c) : set.delete(c)));
  await AsyncStorage.setItem(MODELS_KEY, JSON.stringify([...set]));
};

/** Language packs still to download for this pair (English needs none). */
export const missingModels = async (from, to) => {
  const set = await readModels();
  return [...new Set([from, to])].filter(c => c !== 'en' && !set.has(c));
};

const looksLikeMissingModel = e =>
  /model|download/i.test(String(e?.message || e?.userInfo?.message || e || ''));

/**
 * Resolves {ok: true, text} or {ok: false, reason: 'model_missing' | 'failed'}.
 * Never downloads: that waits for the person to agree.
 */
export const translate = async (text, from, to) => {
  const input = String(text || '').trim();
  if (!input) {return {ok: true, text: ''};}
  if (from === to) {return {ok: true, text: input};}
  const TranslateText = engine();
  if (!TranslateText) {return {ok: false, reason: 'failed'};}
  try {
    const out = await TranslateText.translate({
      text: input,
      sourceLanguage: from,
      targetLanguage: to,
      downloadModelIfNeeded: false,
    });
    await markModels([from, to].filter(c => c !== 'en'), true);
    return {ok: true, text: String(out || '')};
  } catch (e) {
    if (looksLikeMissingModel(e)) {
      await markModels([from, to].filter(c => c !== 'en'), false);
      return {ok: false, reason: 'model_missing'};
    }
    log.warn('translate', e?.message || e);
    return {ok: false, reason: 'failed'};
  }
};

/** Downloads each pack (through English); resolves true when all are in. */
export const downloadModels = async codes => {
  const TranslateText = engine();
  if (!TranslateText) {return false;}
  try {
    for (const code of codes.filter(c => c !== 'en')) {
      await TranslateText.translate({
        text: 'hello',
        sourceLanguage: 'en',
        targetLanguage: code,
        downloadModelIfNeeded: true,
      });
      await markModels([code], true);
    }
    return true;
  } catch (e) {
    log.warn('download', e?.message || e);
    return false;
  }
};
