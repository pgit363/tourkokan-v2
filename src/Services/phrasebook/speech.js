// Reads Kokan Budy's Marathi aloud with the phone's own voice (no network, no
// cost). The voice is fixed, not a setting: Google's male Hindi voice, which
// reads Devanagari Marathi clearly, at a medium pace. Phones ship only a
// female Marathi voice. Malvani is read the same way: no phone has Malvani.
import {Platform} from 'react-native';
import Tts from 'react-native-tts';
import {createLogger} from '../Logger';

const log = createLogger('Speech');

let ready = null; // Promise<{ok, lang, voice, pitch}>
let current = null; // "language|voice" the engine is set to now

// Google's Hindi male voices 1 and 2, on the phone first, then online.
const MALE_VOICES = ['hi-in-x-hid-local', 'hi-in-x-hie-local', 'hi-in-x-hid-network', 'hi-in-x-hie-network'];
// Medium pace: 0.8 of the voice's normal speed.
const SPEED = 0.8;
// With no male voice on the phone, the female voice is read a little deeper.
const FALLBACK_PITCH = 0.8;
// The visitor's own language, read back to them.
const OTHER_RATE = 0.9;

// Sets the pace as a multiple of normal. Android takes the multiple as is
// (skipping the library's own 0–1 scale, where 0.5 meant normal and 0.8
// meant 2.2×); iOS counts 0.5 as normal.
const setRate = multiple =>
  Platform.OS === 'ios'
    ? Tts.setDefaultRate(0.5 * multiple)
    : Tts.setDefaultRate(multiple, true);

/** The voice Kokan Budy reads with on this phone, or null if it has none. */
export const pickVoice = voices => {
  const installed = (voices || []).filter(v => !v.notInstalled);
  for (const id of MALE_VOICES) {
    const v = installed.find(x => String(x.id || '').toLowerCase() === id);
    if (v) {return {lang: v.language, voice: v.id, pitch: 1.0};}
  }
  const lang = l => installed.some(v => String(v.language || '').toLowerCase().startsWith(l));
  if (lang('mr')) {return {lang: 'mr-IN', voice: null, pitch: FALLBACK_PITCH};}
  // Hindi uses the same script and reads Marathi understandably.
  if (lang('hi')) {return {lang: 'hi-IN', voice: null, pitch: FALLBACK_PITCH};}
  return null;
};

/**
 * Resolves {ok: true, lang, voice, pitch} or
 * {ok: false, reason: 'no_engine' | 'no_voice'}.
 */
export const initSpeech = () => {
  if (ready) {return ready;}
  ready = (async () => {
    try {
      await Tts.getInitStatus();
    } catch (e) {
      log.warn('tts init', e?.code || e);
      ready = null;
      return {ok: false, reason: 'no_engine'};
    }
    try {
      const chosen = pickVoice(await Tts.voices());
      if (!chosen) {return {ok: false, reason: 'no_voice'};}
      return {ok: true, ...chosen};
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
    const key = `${status.lang}|${status.voice || ''}`;
    if (current !== key) {
      await Tts.setDefaultLanguage(status.lang);
      if (status.voice) {await Tts.setDefaultVoice(status.voice);}
      current = key;
    }
    setRate(SPEED);
    Tts.setDefaultPitch(status.pitch);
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
    // Android still names Hebrew by its old code, "iw".
    const bases = base === 'he' ? ['he', 'iw'] : [base];
    const voice = (await Tts.voices()).find(v => {
      const l = String(v.language || '').toLowerCase();
      return !v.notInstalled && bases.some(b => l.startsWith(b));
    });
    if (!voice) {return {ok: false, reason: 'no_voice'};}
    if (current !== voice.language) {
      await Tts.setDefaultLanguage(voice.language);
      current = voice.language;
    }
    setRate(OTHER_RATE);
    Tts.setDefaultPitch(1.0);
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
