import {Platform} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Tts from 'react-native-tts';
import {isYesNoQuestion} from '../src/Screens/Phrasebook/PhraseCardScreen';
import {
  getVoiceSettings,
  previewVoice,
  readerVoices,
  saveVoiceSettings,
  speak,
  speakIn,
} from '../src/Services/phrasebook/speech';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('react-native-tts', () => ({
  getInitStatus: jest.fn(() => Promise.resolve('success')),
  voices: jest.fn(),
  setDefaultLanguage: jest.fn(() => Promise.resolve()),
  setDefaultVoice: jest.fn(() => Promise.resolve()),
  setDefaultRate: jest.fn(() => Promise.resolve()),
  setDefaultPitch: jest.fn(() => Promise.resolve()),
  speak: jest.fn(),
  stop: jest.fn(),
  requestInstallData: jest.fn(),
}));
jest.mock('@sayem314/react-native-keep-awake', () => ({useKeepAwake: jest.fn()}));
jest.mock('react-native-edge-to-edge', () => ({SystemBars: () => null}));
jest.mock('react-native-vector-icons/Ionicons', () => 'Ionicons');
jest.mock('react-i18next', () => ({useTranslation: () => ({t: k => k})}));
jest.mock('../src/Services/CommonMethods', () => ({backPage: jest.fn(), useGoBackHandler: jest.fn()}));

const VOICES = [
  {id: 'hi-in-x-hic-local', language: 'hi-IN'},
  {id: 'mr-in-x-mrf-network', language: 'mr-IN', networkConnectionRequired: true},
  {id: 'mr-in-x-mrf-local', language: 'mr-IN'},
  {id: 'iw-il-x-heb-local', language: 'iw-IL'},
  {id: 'mr-in-x-missing', language: 'mr-IN', notInstalled: true},
  {id: 'en-us-x-sfg-local', language: 'en-US'},
];

const realOS = Platform.OS;
beforeEach(async () => {
  Platform.OS = 'android';
  await AsyncStorage.clear();
  jest.clearAllMocks();
  Tts.voices.mockResolvedValue(VOICES);
  await saveVoiceSettings({voice: null}); // resets the cached voice choice
});
afterAll(() => {
  Platform.OS = realOS;
});

describe('yes / no buttons on a translated card', () => {
  test.each([
    ['हे बरोबर आहे का?', true],
    ['ही बस मालवणला जाते का?', true],
    ['मालवणची बस कुठे आहे?', false],
    ['तिकीट किती आहे?', false],
    ['पुढची बस कधी सुटते?', false],
    ['तुमचं नाव काय आहे?', false],
    ['मला मालवणला जायचं आहे.', false],
  ])('%s → %s', (line, expected) => {
    expect(isYesNoQuestion(line)).toBe(expected);
  });
});

describe('voice choice', () => {
  test('lists installed Marathi voices first, on-phone before online, then Hindi', async () => {
    const list = await readerVoices();
    expect(list.map(v => v.id)).toEqual(['mr-in-x-mrf-local', 'mr-in-x-mrf-network', 'hi-in-x-hic-local']);
  });

  test('slow is the default: 0.6× of normal, sent to Android as a plain multiple', async () => {
    expect((await getVoiceSettings()).speed).toBe('slow');
    await speak('नमस्कार');
    expect(Tts.setDefaultRate).toHaveBeenLastCalledWith(0.6, true);
    expect(Tts.setDefaultPitch).toHaveBeenLastCalledWith(1.0);
    expect(Tts.setDefaultLanguage).toHaveBeenLastCalledWith('mr-IN');
  });

  test('iOS counts 0.5 as normal', async () => {
    Platform.OS = 'ios';
    await saveVoiceSettings({speed: 'normal'});
    await speak('नमस्कार');
    expect(Tts.setDefaultRate).toHaveBeenLastCalledWith(0.5);
  });

  test('a chosen voice, speed and deeper tone are remembered and used', async () => {
    await saveVoiceSettings({voice: 'hi-in-x-hic-local', speed: 'medium', pitch: 'deep'});
    await speak('नमस्कार');
    expect(Tts.setDefaultLanguage).toHaveBeenLastCalledWith('hi-IN');
    expect(Tts.setDefaultVoice).toHaveBeenLastCalledWith('hi-in-x-hic-local');
    expect(Tts.setDefaultRate).toHaveBeenLastCalledWith(0.8, true);
    expect(Tts.setDefaultPitch).toHaveBeenLastCalledWith(0.7);
  });

  test('a saved voice that is no longer on the phone falls back to Marathi', async () => {
    await saveVoiceSettings({voice: 'mr-in-x-gone'});
    await speak('नमस्कार');
    expect(Tts.setDefaultLanguage).toHaveBeenLastCalledWith('mr-IN');
    expect(Tts.setDefaultVoice).not.toHaveBeenCalled();
  });

  test('preview plays without saving', async () => {
    await previewVoice({voice: 'hi-in-x-hic-local', speed: 'normal', pitch: 'deep'}, 'नमस्कार');
    expect(Tts.speak).toHaveBeenLastCalledWith('नमस्कार');
    expect((await getVoiceSettings()).voice).toBeNull();
  });

  test('a reply in Hebrew finds the voice Android names "iw"', async () => {
    const res = await speakIn('שלום', 'he-IL');
    expect(res).toEqual({ok: true, lang: 'iw-IL'});
    expect(Tts.setDefaultRate).toHaveBeenLastCalledWith(0.9, true);
  });
});
