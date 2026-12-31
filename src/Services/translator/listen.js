// Speech to text with the phone's own recogniser (Google on Android). Many
// phones send the audio to Google to turn it into text; some can do it on
// the phone for languages they have a voice-typing pack for. Android only:
// the iOS side isn't built yet, so nothing here loads there.
import {PermissionsAndroid, Platform} from 'react-native';
import {createLogger} from '../Logger';

const log = createLogger('Listen');

// Loaded lazily so iOS, where the native module isn't linked, never touches it.
let VoiceModule = null;
const voice = () => {
  if (Platform.OS !== 'android') {return null;}
  if (!VoiceModule) {
    const mod = require('@react-native-voice/voice');
    VoiceModule = mod.default || mod;
  }
  return VoiceModule;
};

/** True once the microphone may be used. */
export const askMicPermission = async ({title, message, ok}) => {
  if (Platform.OS !== 'android') {return false;}
  try {
    const res = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO, {
      title,
      message,
      buttonPositive: ok,
    });
    return res === PermissionsAndroid.RESULTS.GRANTED;
  } catch (e) {
    return false;
  }
};

export const speechAvailable = async () => {
  const V = voice();
  if (!V) {return false;}
  try {
    return !!(await V.isAvailable());
  } catch (e) {
    return false;
  }
};

/** Android "7/No match" style codes to what the screen says. */
export const speechErrorReason = error => {
  const text = String(error?.message || error?.code || error || '');
  const code = parseInt(text, 10);
  if (code === 6 || code === 7 || /no match|no speech|1110/i.test(text)) {return 'no_match';}
  if (code === 9 || /permission|denied|not authori/i.test(text)) {return 'permission';}
  if (code === 1 || code === 2 || code === 4 || /network|server/i.test(text)) {return 'network';}
  if (code === 12 || code === 13 || /language|locale/i.test(text)) {return 'language';}
  return 'failed';
};

// The voice library keeps whichever handler functions were set when it first
// started, so these stay fixed and pass each event to the current session.
// A session ends on its final result or an error, not when the person stops
// talking: Android sends "end of speech" before the result.
let session = 0;
let live = false;
let handlers = {};
let wired = false;

const finish = id => {
  if (id !== session) {return false;}
  live = false;
  return true;
};

const wire = V => {
  if (wired) {return;}
  wired = true;
  V.onSpeechPartialResults = e => {
    const h = handlers;
    if (h.id === session && live) {h.onPartial?.(e?.value?.[0] || '');}
  };
  V.onSpeechResults = e => {
    const h = handlers;
    if (finish(h.id)) {h.onFinal?.(e?.value?.[0] || '');}
  };
  V.onSpeechError = e => {
    const h = handlers;
    log.info('speech error', e?.error?.message || e?.error);
    if (finish(h.id)) {h.onError?.(speechErrorReason(e?.error));}
  };
};

/** True while a session is running (until its result or error arrives). */
export const isListening = () => live;

/**
 * Starts listening in `locale` (e.g. 'ru-RU'). Handlers: onPartial(text),
 * onFinal(text), onError(reason). Exactly one of onFinal / onError ends it,
 * unless cancelListening() ends it first, which calls neither.
 */
export const startListening = async (locale, {onPartial, onFinal, onError}) => {
  const V = voice();
  if (!V) {
    onError?.('failed');
    return false;
  }
  wire(V);
  if (live) {await cancelListening();}
  const id = ++session;
  handlers = {id, onPartial, onFinal, onError};
  live = true;
  try {
    await V.start(locale, {
      EXTRA_LANGUAGE_MODEL: 'LANGUAGE_MODEL_FREE_FORM',
      EXTRA_PARTIAL_RESULTS: true,
      EXTRA_MAX_RESULTS: 1,
    });
    return true;
  } catch (e) {
    if (finish(id)) {onError?.(speechErrorReason(e));}
    return false;
  }
};

/** Stop listening and keep what was heard: the final result still arrives. */
export const stopListening = async () => {
  const V = voice();
  if (!V || !live) {return;}
  try {
    await V.stop();
  } catch (e) {
    // not listening
  }
};

/** Stop listening and drop the session: no more events reach the screen. */
export const cancelListening = async () => {
  session++;
  live = false;
  const V = voice();
  if (!V) {return;}
  try {
    await V.cancel();
  } catch (e) {
    // not listening
  }
};

export const releaseListening = async () => {
  await cancelListening();
  const V = voice();
  if (!V) {return;}
  try {
    await V.destroy();
  } catch (e) {
    // nothing to release
  }
};
