import {Platform} from 'react-native';
import Tts from 'react-native-tts';
import {isYesNoQuestion} from '../src/Screens/Phrasebook/PhraseCardScreen';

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

// What Google's engine reports on the test tablet: Hindi voices only.
const TABLET = [
  {id: 'hi-IN-language', language: 'hi-IN'},
  {id: 'hi-in-x-hia-local', language: 'hi-IN'},
  {id: 'hi-in-x-hic-local', language: 'hi-IN'},
  {id: 'hi-in-x-hid-local', language: 'hi-IN'},
  {id: 'hi-in-x-hie-local', language: 'hi-IN'},
  {id: 'hi-in-x-hid-network', language: 'hi-IN', networkConnectionRequired: true},
  {id: 'iw-il-x-heb-local', language: 'iw-IL'},
];

// speech.js remembers its voice for the app's life; load it fresh each time.
const load = () => {
  let mod;
  jest.isolateModules(() => {
    mod = require('../src/Services/phrasebook/speech');
  });
  return mod;
};

const realOS = Platform.OS;
beforeEach(() => {
  Platform.OS = 'android';
  jest.clearAllMocks();
  Tts.voices.mockResolvedValue(TABLET);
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

describe('the fixed voice', () => {
  test('is Google male voice 1, at a medium pace (0.8x, sent to Android as is), normal pitch', async () => {
    const {speak} = load();
    const status = await speak('नमस्कार');
    expect(status).toEqual({ok: true, lang: 'hi-IN', voice: 'hi-in-x-hid-local', pitch: 1.0});
    expect(Tts.setDefaultLanguage).toHaveBeenLastCalledWith('hi-IN');
    expect(Tts.setDefaultVoice).toHaveBeenLastCalledWith('hi-in-x-hid-local');
    expect(Tts.setDefaultRate).toHaveBeenLastCalledWith(0.8, true);
    expect(Tts.setDefaultPitch).toHaveBeenLastCalledWith(1.0);
    expect(Tts.speak).toHaveBeenLastCalledWith('नमस्कार');
  });

  test('male voice 2 when voice 1 is missing, and the on-phone copy before the online one', () => {
    const {pickVoice} = load();
    const without1 = TABLET.filter(v => v.id !== 'hi-in-x-hid-local');
    expect(pickVoice(without1).voice).toBe('hi-in-x-hie-local');
    const onlyOnline = TABLET.filter(v => !/hid-local|hie-local/.test(v.id));
    expect(pickVoice(onlyOnline).voice).toBe('hi-in-x-hid-network');
  });

  test('skips a voice whose data is not downloaded', () => {
    const {pickVoice} = load();
    const voices = [
      {id: 'hi-in-x-hid-local', language: 'hi-IN', notInstalled: true},
      {id: 'hi-in-x-hie-local', language: 'hi-IN'},
    ];
    expect(pickVoice(voices).voice).toBe('hi-in-x-hie-local');
  });

  test('with no male voice, the Marathi voice is read a little deeper', () => {
    const {pickVoice} = load();
    expect(pickVoice([{id: 'mr-in-x-mrf-local', language: 'mr-IN'}])).toEqual({
      lang: 'mr-IN',
      voice: null,
      pitch: 0.8,
    });
    expect(pickVoice([{id: 'en-us-x-sfg-local', language: 'en-US'}])).toBeNull();
  });

  test('iOS counts 0.5 as normal, so medium is 0.4', async () => {
    Platform.OS = 'ios';
    const {speak} = load();
    await speak('नमस्कार');
    expect(Tts.setDefaultRate).toHaveBeenLastCalledWith(0.4);
  });

  test('a phone with no Marathi or Hindi voice says so', async () => {
    Tts.voices.mockResolvedValue([{id: 'en-us-x-sfg-local', language: 'en-US'}]);
    const {speak} = load();
    expect(await speak('नमस्कार')).toEqual({ok: false, reason: 'no_voice'});
    expect(Tts.speak).not.toHaveBeenCalled();
  });

  test('a reply in Hebrew finds the voice Android names "iw", at 0.9x and normal pitch', async () => {
    const {speakIn, speak} = load();
    expect(await speakIn('שלום', 'he-IL')).toEqual({ok: true, lang: 'iw-IL'});
    expect(Tts.setDefaultRate).toHaveBeenLastCalledWith(0.9, true);
    // Back to Marathi: the male voice is set again.
    await speak('नमस्कार');
    expect(Tts.setDefaultVoice).toHaveBeenLastCalledWith('hi-in-x-hid-local');
    expect(Tts.setDefaultRate).toHaveBeenLastCalledWith(0.8, true);
  });
});
