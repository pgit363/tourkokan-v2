// Speech to text with the phone's own recogniser (Google on Android, Apple on
// iOS). Offline when the phone has that language's voice-typing pack; many
// phones need internet for Marathi.
import {PermissionsAndroid, Platform} from 'react-native';
import Voice from '@react-native-voice/voice';
import {createLogger} from '../Logger';

const log = createLogger('Listen');

/** True once the microphone may be used (iOS asks on first start). */
export const askMicPermission = async ({title, message, ok}) => {
  if (Platform.OS !== 'android') {return true;}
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
  try {
    return !!(await Voice.isAvailable());
  } catch (e) {
    return false;
  }
};

/** Android "7/No match" style codes, and iOS messages, to what the screen says. */
export const speechErrorReason = error => {
  const text = String(error?.message || error?.code || error || '');
  const code = parseInt(text, 10);
  if (code === 6 || code === 7 || /no match|no speech|1110/i.test(text)) {return 'no_match';}
  if (code === 9 || /permission|denied|not authori/i.test(text)) {return 'permission';}
  if (code === 1 || code === 2 || code === 4 || /network|server/i.test(text)) {return 'network';}
  if (code === 12 || code === 13 || /language|locale/i.test(text)) {return 'language';}
  return 'failed';
};

/**
 * Starts listening in `locale` (e.g. 'ru-RU'). Handlers: onPartial(text),
 * onFinal(text), onError(reason), onEnd().
 */
export const startListening = async (locale, {onPartial, onFinal, onError, onEnd}) => {
  Voice.onSpeechPartialResults = e => onPartial?.(e?.value?.[0] || '');
  Voice.onSpeechResults = e => onFinal?.(e?.value?.[0] || '');
  Voice.onSpeechError = e => {
    log.info('speech error', e?.error?.message || e?.error);
    onError?.(speechErrorReason(e?.error));
  };
  Voice.onSpeechEnd = () => onEnd?.();
  try {
    await Voice.start(locale, {
      EXTRA_LANGUAGE_MODEL: 'LANGUAGE_MODEL_FREE_FORM',
      EXTRA_PARTIAL_RESULTS: true,
      EXTRA_MAX_RESULTS: 1,
    });
    return true;
  } catch (e) {
    onError?.(speechErrorReason(e));
    return false;
  }
};

export const stopListening = async () => {
  try {
    await Voice.stop();
  } catch (e) {
    // not listening
  }
};

export const releaseListening = async () => {
  try {
    await Voice.destroy();
  } catch (e) {
    // nothing to release
  }
  Voice.removeAllListeners();
};
