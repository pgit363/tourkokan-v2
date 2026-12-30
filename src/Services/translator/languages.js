// Languages a visitor can speak or type in. Each is translated on the phone
// by Google ML Kit (code) and heard by the phone's speech recogniser (speech).
// Marathi is the other side of every conversation; Malvani has no machine
// translation anywhere, so it stays in the phrasebook.
import {I18nManager, NativeModules, Platform} from 'react-native';

export const MARATHI = 'mr';

export const LANGUAGES = [
  {code: 'en', speech: 'en-IN', native: 'English', en: 'English', mr: 'इंग्रजी'},
  {code: 'hi', speech: 'hi-IN', native: 'हिन्दी', en: 'Hindi', mr: 'हिंदी'},
  {code: 'ru', speech: 'ru-RU', native: 'Русский', en: 'Russian', mr: 'रशियन'},
  {code: 'de', speech: 'de-DE', native: 'Deutsch', en: 'German', mr: 'जर्मन'},
  {code: 'fr', speech: 'fr-FR', native: 'Français', en: 'French', mr: 'फ्रेंच'},
  {code: 'es', speech: 'es-ES', native: 'Español', en: 'Spanish', mr: 'स्पॅनिश'},
  {code: 'it', speech: 'it-IT', native: 'Italiano', en: 'Italian', mr: 'इटालियन'},
  {code: 'he', speech: 'he-IL', native: 'עברית', en: 'Hebrew', mr: 'हिब्रू'},
  {code: 'nl', speech: 'nl-NL', native: 'Nederlands', en: 'Dutch', mr: 'डच'},
  {code: 'pt', speech: 'pt-PT', native: 'Português', en: 'Portuguese', mr: 'पोर्तुगीज'},
  {code: 'pl', speech: 'pl-PL', native: 'Polski', en: 'Polish', mr: 'पोलिश'},
  {code: 'uk', speech: 'uk-UA', native: 'Українська', en: 'Ukrainian', mr: 'युक्रेनियन'},
  {code: 'sv', speech: 'sv-SE', native: 'Svenska', en: 'Swedish', mr: 'स्वीडिश'},
  {code: 'ja', speech: 'ja-JP', native: '日本語', en: 'Japanese', mr: 'जपानी'},
  {code: 'ko', speech: 'ko-KR', native: '한국어', en: 'Korean', mr: 'कोरियन'},
  {code: 'zh', speech: 'zh-CN', native: '中文', en: 'Chinese', mr: 'चिनी'},
  {code: 'ar', speech: 'ar-SA', native: 'العربية', en: 'Arabic', mr: 'अरबी'},
  {code: 'tr', speech: 'tr-TR', native: 'Türkçe', en: 'Turkish', mr: 'तुर्की'},
  {code: 'gu', speech: 'gu-IN', native: 'ગુજરાતી', en: 'Gujarati', mr: 'गुजराती'},
  {code: 'kn', speech: 'kn-IN', native: 'ಕನ್ನಡ', en: 'Kannada', mr: 'कन्नड'},
  {code: 'ta', speech: 'ta-IN', native: 'தமிழ்', en: 'Tamil', mr: 'तमिळ'},
  {code: 'te', speech: 'te-IN', native: 'తెలుగు', en: 'Telugu', mr: 'तेलुगू'},
  {code: 'bn', speech: 'bn-IN', native: 'বাংলা', en: 'Bengali', mr: 'बंगाली'},
  {code: 'ur', speech: 'ur-IN', native: 'اردو', en: 'Urdu', mr: 'उर्दू'},
];

const MARATHI_ENTRY = {code: MARATHI, speech: 'mr-IN', native: 'मराठी', en: 'Marathi', mr: 'मराठी'};

export const languageByCode = code =>
  code === MARATHI ? MARATHI_ENTRY : LANGUAGES.find(l => l.code === code) || null;

/** The language's name in the app's language ('en' or 'mr'). */
export const languageName = (code, uiLang) => {
  const l = languageByCode(code);
  if (!l) {return code;}
  return uiLang === 'mr' ? l.mr : l.en;
};

export const speechLocale = code => languageByCode(code)?.speech || 'en-IN';

/** The phone's language as a code from the list, else English. */
export const deviceLanguage = () => {
  let tag = '';
  try {
    tag = Intl.DateTimeFormat().resolvedOptions().locale || '';
  } catch (e) {
    tag = '';
  }
  if (!tag) {
    tag =
      Platform.OS === 'ios'
        ? NativeModules.SettingsManager?.settings?.AppleLocale || ''
        : I18nManager.getConstants?.().localeIdentifier || '';
  }
  return pickLanguage(tag);
};

/** 'ru_RU' / 'ru-RU' / 'iw' → a listed code; Marathi or unknown → 'en'. */
export const pickLanguage = tag => {
  let base = String(tag || '').toLowerCase().split(/[-_]/)[0];
  if (base === 'iw') {base = 'he';}
  return LANGUAGES.some(l => l.code === base) ? base : 'en';
};
