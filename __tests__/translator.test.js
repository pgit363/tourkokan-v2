import {Platform} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import TranslateText from '@react-native-ml-kit/translate-text';
import {transliterate} from '../src/Services/translator/transliterate';
import {
  LANGUAGES,
  languageByCode,
  languageName,
  pickLanguage,
  speechLocale,
} from '../src/Services/translator/languages';
import {downloadModels, missingModels, translate} from '../src/Services/translator/translate';
import {speechErrorReason} from '../src/Services/translator/listen';
import {addToHistory, getHistory} from '../src/Services/phrasebook/history';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@react-native-ml-kit/translate-text', () => ({translate: jest.fn()}));
jest.mock('@react-native-voice/voice', () => ({}));
// The history screen pulls in navigation and UI; only its describer is tested.
jest.mock('react-native-edge-to-edge', () => ({SystemBars: () => null}));
jest.mock('react-native-vector-icons/Ionicons', () => 'Ionicons');
jest.mock('@react-navigation/native', () => ({useFocusEffect: jest.fn()}));
jest.mock('react-i18next', () => ({useTranslation: () => ({t: k => k})}));
jest.mock('../src/Services/CommonMethods', () => ({backPage: jest.fn(), useGoBackHandler: jest.fn()}));

// The translator runs on Android only; the tests play an Android phone.
const realOS = Platform.OS;
beforeAll(() => {
  Platform.OS = 'android';
});
afterAll(() => {
  Platform.OS = realOS;
});

beforeEach(async () => {
  await AsyncStorage.clear();
  TranslateText.translate.mockReset();
});

describe('transliterate', () => {
  test.each([
    ['बस स्टँड कुठे आहे?', 'Bas stand kuthe aahe?'],
    ['मालवणची बस कुठे आहे?', 'Maalvanchi bas kuthe aahe?'],
    ['पुढची बस किती वाजता सुटते?', 'Pudhchi bas kiti vaajta sutte?'],
    ['समुद्र किनारा', 'Samudra kinaara'],
    ['ज्ञान', 'Dnyaan'],
    ['संध्याकाळ', 'Sandhyaakaal'],
    ['मला पाणी हवे आहे', 'Mala paani have aahe'],
    ['तिकीट ₹१२० आहे।', 'Tikeet ₹120 aahe.'],
    ['Malvan-ला', 'Malvan-la'],
    // One-consonant words lose the silent "a" too; आत and आता stay apart.
    ['एक तिकीट द्या', 'Ek tikeet dya'],
    ['आज', 'Aaj'],
    ['आत', 'Aat'],
    ['आता', 'Aata'],
    // A nasal on the last "a" is said as "a".
    ['माझं नाव', 'Maazha naav'],
    ['होतं', 'Hota'],
    ['बुडतंय', 'Budtay'],
    ['मंदिर', 'Mandir'],
    ['शंभर', 'Shambhar'],
    // ऱ, dotted letters and the zero-width joiner in अ‍ॅ.
    ['दुसऱ्या', 'Dusrya'],
    ['ज़रा', 'Zara'],
    ['फ़ोन', 'Fon'],
    ['अ‍ॅलर्जी', 'Alarji'],
    // Clusters: a doubled letter, च्य, and clusters that keep the "a".
    ['रद्द', 'Radd'],
    ['तुमच्या', 'Tumchya'],
    ['नमस्कार', 'Namaskaar'],
    ['सुरक्षित', 'Surakshit'],
    ['कृपया', 'Krupaya'],
  ])('%s', (mr, latin) => {
    expect(transliterate(mr)).toBe(latin);
  });

  test('never leaves Devanagari in the Latin line', () => {
    const lines = require('../src/Assets/phrasebook/phrases.json').phrases.map(p => p.text.mr);
    lines.forEach(line => expect(transliterate(line)).not.toMatch(/[\u0900-\u097F]/));
  });

  test('leaves non-Devanagari text alone', () => {
    expect(transliterate('Bus 42')).toBe('Bus 42');
    expect(transliterate('')).toBe('');
  });
});

describe('languages', () => {
  test('every language has a code, a speech locale and three names', () => {
    for (const l of LANGUAGES) {
      expect(l.code).toMatch(/^[a-z]{2}$/);
      expect(l.speech).toMatch(/^[a-z]{2}-[A-Z]{2}$/);
      expect(l.native && l.en && l.mr).toBeTruthy();
    }
    expect(new Set(LANGUAGES.map(l => l.code)).size).toBe(LANGUAGES.length);
    expect(LANGUAGES.some(l => l.code === 'mr')).toBe(false);
  });

  test('phone locales map to a listed language, else English', () => {
    expect(pickLanguage('ru_RU')).toBe('ru');
    expect(pickLanguage('de-AT')).toBe('de');
    expect(pickLanguage('iw-IL')).toBe('he');
    expect(pickLanguage('mr-IN')).toBe('en');
    expect(pickLanguage('xx')).toBe('en');
    expect(pickLanguage(undefined)).toBe('en');
  });

  test('names follow the app language; Marathi is known', () => {
    expect(languageName('ru', 'en')).toBe('Russian');
    expect(languageName('ru', 'mr')).toBe('रशियन');
    expect(languageByCode('mr').native).toBe('मराठी');
    expect(speechLocale('mr')).toBe('mr-IN');
    expect(speechLocale('zz')).toBe('en-IN');
  });
});

describe('translate', () => {
  test('translates without downloading, and remembers the packs', async () => {
    TranslateText.translate.mockResolvedValue('मालवणची बस कुठे आहे?');
    expect(await missingModels('ru', 'mr')).toEqual(['ru', 'mr']);
    const res = await translate(' Где автобус до Малвана? ', 'ru', 'mr');
    expect(res).toEqual({ok: true, text: 'मालवणची बस कुठे आहे?'});
    expect(TranslateText.translate).toHaveBeenCalledWith({
      text: 'Где автобус до Малвана?',
      sourceLanguage: 'ru',
      targetLanguage: 'mr',
      downloadModelIfNeeded: false,
    });
    await new Promise(r => setTimeout(r, 0));
    expect(await missingModels('ru', 'mr')).toEqual([]);
    expect(await missingModels('en', 'mr')).toEqual([]);
  });

  test('a missing pack is reported, not downloaded', async () => {
    TranslateText.translate.mockRejectedValue(new Error('Translation model not downloaded'));
    expect(await translate('Hello', 'en', 'mr')).toEqual({ok: false, reason: 'model_missing'});
  });

  test('other failures, empty text and same language', async () => {
    TranslateText.translate.mockRejectedValue(new Error('boom'));
    expect(await translate('Hello', 'de', 'mr')).toEqual({ok: false, reason: 'failed'});
    expect(await translate('   ', 'de', 'mr')).toEqual({ok: true, text: ''});
    expect(await translate('नमस्कार', 'mr', 'mr')).toEqual({ok: true, text: 'नमस्कार'});
  });

  test('download fetches each pack except English', async () => {
    TranslateText.translate.mockResolvedValue('x');
    expect(await downloadModels(['en', 'ru', 'mr'])).toBe(true);
    expect(TranslateText.translate).toHaveBeenCalledTimes(2);
    expect(TranslateText.translate.mock.calls.map(c => c[0].targetLanguage)).toEqual(['ru', 'mr']);
    expect(TranslateText.translate.mock.calls[0][0].downloadModelIfNeeded).toBe(true);
    expect(await missingModels('ru', 'mr')).toEqual([]);
  });

  test('a failed download says so', async () => {
    TranslateText.translate.mockRejectedValue(new Error('offline'));
    expect(await downloadModels(['ru'])).toBe(false);
  });
});

describe('speech errors', () => {
  test.each([
    ['7/No match', 'no_match'],
    ['6/No speech input', 'no_match'],
    ['9/Insufficient permissions', 'permission'],
    ['2/Network error', 'network'],
    ['13/Language not supported', 'language'],
    ['5/Client side error', 'failed'],
  ])('%s', (message, reason) => {
    expect(speechErrorReason({message})).toBe(reason);
  });
});

describe('recent cards', () => {
  test('a translated card is kept and described', async () => {
    const {describeEntry} = require('../src/Screens/Phrasebook/PhraseHistoryScreen');
    await addToHistory({kind: 'text', line: 'मालवणची बस कुठे आहे?', detail: 'Где автобус?', lang: 'ru'});
    const [entry] = await getHistory();
    expect(describeEntry(entry)).toEqual({
      cat: 'translate',
      line: 'मालवणची बस कुठे आहे?',
      detail: 'Где автобус?',
    });
    expect(describeEntry({kind: 'text'})).toBeNull();
  });
});
