// Reads phrases aloud with the phone's own voice (no network, no cost).
// Malvani is read with the Marathi voice: no phone ships a Malvani voice.
import {Platform} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Tts from 'react-native-tts';
import {createLogger} from '../Logger';

const log = createLogger('Speech');

let ready = null; // Promise<{ok, lang, voice, speed, pitch}>
let current = null; // "language|voice" the engine is set to now

export const VOICE_KEY = 'phrasebook.voice';
export const SPEED_KEY = 'phrasebook.speed';
export const PITCH_KEY = 'phrasebook.pitch';

// Speed as a multiple of the voice's normal pace. Slow is the default: a
// listener at a bus stand needs every word.
export const SPEEDS = [
  {key: 'slow', rate: 0.6},
  {key: 'medium', rate: 0.8},
  {key: 'normal', rate: 1.0},
];
// "Deeper" lowers the pitch: phones ship no male Marathi voice.
export const PITCHES = [
  {key: 'normal', pitch: 1.0},
  {key: 'deep', pitch: 0.7},
];
// The visitor's own language, read back to them.
const OTHER_RATE = 0.9;

// Sets the pace as a multiple of normal. Android takes the multiple as is
// (skipping the library's own 0–1 scale, where 0.5 meant normal and 0.8
// meant 2.2×); iOS counts 0.5 as normal.
const setRate = multiple =>
  Platform.OS === 'ios'
    ? Tts.setDefaultRate(0.5 * multiple)
    : Tts.setDefaultRate(multiple, true);

const isReader = v => !v.notInstalled && /^(mr|hi)/i.test(String(v.language || ''));

/** Marathi voices first, then Hindi (same script); on-phone before online. */
export const readerVoices = async () => {
  try {
    await Tts.getInitStatus();
    const list = (await Tts.voices()).filter(isReader).map(v => ({
      id: v.id,
      language: v.language,
      marathi: /^mr/i.test(v.language),
      network: !!v.networkConnectionRequired,
    }));
    return list.sort(
      (a, b) => b.marathi - a.marathi || a.network - b.network || a.id.localeCompare(b.id),
    );
  } catch (e) {
    return [];
  }
};

export const getVoiceSettings = async () => {
  const [[, voice], [, speed], [, pitch]] = await AsyncStorage.multiGet([VOICE_KEY, SPEED_KEY, PITCH_KEY]);
  return {
    voice: voice || null,
    speed: SPEEDS.some(x => x.key === speed) ? speed : 'slow',
    pitch: PITCHES.some(x => x.key === pitch) ? pitch : 'normal',
  };
};

/** Save any of {voice, speed, pitch}; the next line read uses them. */
export const saveVoiceSettings = async patch => {
  const pairs = [];
  if ('voice' in patch) {
    if (patch.voice) {pairs.push([VOICE_KEY, patch.voice]);} else {await AsyncStorage.removeItem(VOICE_KEY);}
  }
  if (patch.speed) {pairs.push([SPEED_KEY, patch.speed]);}
  if (patch.pitch) {pairs.push([PITCH_KEY, patch.pitch]);}
  if (pairs.length) {await AsyncStorage.multiSet(pairs);}
  ready = null;
  current = null;
};

const pickLanguage = voices => {
  if (voices.some(v => v.marathi)) {return 'mr-IN';}
  // Hindi uses the same script and reads Marathi understandably.
  if (voices.length) {return 'hi-IN';}
  return null;
};

/**
 * Resolves {ok: true, lang, voice, speed, pitch} or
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
      const voices = await readerVoices();
      const settings = await getVoiceSettings();
      const chosen = settings.voice && voices.find(v => v.id === settings.voice);
      const lang = chosen ? chosen.language : pickLanguage(voices);
      if (!lang) {return {ok: false, reason: 'no_voice'};}
      return {ok: true, lang, voice: chosen ? chosen.id : null, speed: settings.speed, pitch: settings.pitch};
    } catch (e) {
      log.warn('tts voice', e);
      return {ok: false, reason: 'no_voice'};
    }
  })();
  return ready;
};

const apply = async ({lang, voice, speed, pitch}) => {
  const key = `${lang}|${voice || ''}`;
  if (current !== key) {
    await Tts.setDefaultLanguage(lang);
    if (voice) {await Tts.setDefaultVoice(voice);}
    current = key;
  }
  setRate((SPEEDS.find(x => x.key === speed) || SPEEDS[0]).rate);
  Tts.setDefaultPitch((PITCHES.find(x => x.key === pitch) || PITCHES[0]).pitch);
};

/** Speak one line; returns the init result so callers can explain a failure. */
export const speak = async text => {
  const status = await initSpeech();
  if (!status.ok || !text) {return status;}
  try {
    await apply(status);
    Tts.stop();
    Tts.speak(String(text).replace(/_{2,}/g, ' '));
  } catch (e) {
    log.warn('tts speak', e);
  }
  return status;
};

/** Try a voice, speed and tone before saving them. */
export const previewVoice = async ({voice, speed, pitch}, text) => {
  try {
    await Tts.getInitStatus();
    const voices = await readerVoices();
    const v = voice && voices.find(x => x.id === voice);
    const lang = v ? v.language : pickLanguage(voices);
    if (!lang) {return false;}
    await apply({lang, voice: v ? v.id : null, speed, pitch});
    Tts.stop();
    Tts.speak(text);
    return true;
  } catch (e) {
    log.warn('tts preview', e);
    return false;
  }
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
