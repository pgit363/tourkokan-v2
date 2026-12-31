// Reads phrases aloud with the phone's own voice (no network, no cost).
// Malvani is read with the Marathi voice: no phone ships a Malvani voice.
import {Platform} from 'react-native';
import Tts from 'react-native-tts';
import {createLogger} from '../Logger';

const log = createLogger('Speech');

let ready = null; // Promise<{ok, lang}>
let current = null; // the language the voice is set to now

// Well below the engine's normal pace: Google's Marathi voice runs fast,
// and a listener at a bus stand needs every word. (Android counts 1.0 as
// normal, iOS 0.5, so 0.3 is slow on both.)
const MARATHI_RATE = 0.3;
const OTHER_RATE = Platform.OS === 'ios' ? 0.42 : 0.8;

const pickLanguage = voices => {
  const langs = (voices || [])
    .filter(v => !v.notInstalled)
    .map(v => String(v.language || '').toLowerCase());
  if (langs.some(l => l.startsWith('mr'))) {return 'mr-IN';}
  // Hindi uses the same script and reads Marathi understandably.
  if (langs.some(l => l.startsWith('hi'))) {return 'hi-IN';}
  return null;
};

/** Resolves {ok: true, lang} or {ok: false, reason: 'no_engine' | 'no_voice'}. */
export const initSpeech = () => {
  if (ready) {return ready;}
  ready = (async () => {
    try {
      await Tts.getInitStatus();
    } catch (e) {
      log.warn('tts init', e?.code || e);
      return {ok: false, reason: 'no_engine'};
    }
    try {
      const lang = pickLanguage(await Tts.voices());
      if (!lang) {return {ok: false, reason: 'no_voice'};}
      await Tts.setDefaultLanguage(lang);
      current = lang;
      Tts.setDefaultRate(MARATHI_RATE);
      return {ok: true, lang};
    } catch (e) {
      log.warn('tts voice', e);
      return {ok: false, reason: 'no_voice'};
    }
  })();
  return ready;
};

/** Speak one line; returns the init result so callers can explain a failure. */
export const speak = async text => {
  const status = await initSpeech();
  if (!status.ok || !text) {return status;}
  try {
    if (current !== status.lang) {
      await Tts.setDefaultLanguage(status.lang);
      current = status.lang;
    }
    Tts.setDefaultRate(MARATHI_RATE);
    Tts.stop();
    Tts.speak(String(text).replace(/_{2,}/g, ' '));
  } catch (e) {
    log.warn('tts speak', e);
  }
  return status;
};

/**
 * Speak in another language, e.g. 'ru-RU' for a visitor's reply. Resolves
 * {ok: true, lang} or {ok: false, reason: 'no_engine' | 'no_voice'}.
 */
export const speakIn = async (text, locale) => {
  if (String(locale).toLowerCase().startsWith('mr')) {return speak(text);}
  try {
    await Tts.getInitStatus();
  } catch (e) {
    return {ok: false, reason: 'no_engine'};
  }
  try {
    const base = String(locale).toLowerCase().split('-')[0];
    const voice = (await Tts.voices()).find(
      v => !v.notInstalled && String(v.language || '').toLowerCase().startsWith(base),
    );
    if (!voice) {return {ok: false, reason: 'no_voice'};}
    if (current !== voice.language) {
      await Tts.setDefaultLanguage(voice.language);
      current = voice.language;
    }
    Tts.setDefaultRate(OTHER_RATE);
    Tts.stop();
    if (text) {Tts.speak(String(text));}
    return {ok: true, lang: voice.language};
  } catch (e) {
    log.warn('tts speakIn', e);
    return {ok: false, reason: 'no_voice'};
  }
};

export const stopSpeaking = () => {
  try {
    Tts.stop();
  } catch (e) {
    // nothing to stop
  }
};

/** Android only: opens the system screen to download voice data. */
export const canInstallVoice = Platform.OS === 'android';
export const installVoice = () => {
  ready = null;
  try {
    Tts.requestInstallData();
  } catch (e) {
    log.warn('tts install', e);
  }
};
