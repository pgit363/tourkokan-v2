import React from 'react';
import {Platform, Text} from 'react-native';
import renderer, {act} from 'react-test-renderer';
import AsyncStorage from '@react-native-async-storage/async-storage';
import TranslateText from '@react-native-ml-kit/translate-text';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
jest.mock('@react-native-ml-kit/translate-text', () => ({translate: jest.fn()}));

// Kokan Budy translates on Android only; load the module as an Android phone.
const realOS = Platform.OS;
let mod;
beforeAll(() => {
  Platform.OS = 'android';
  // Required here, not imported, so it loads after the phone is Android.
  mod = require('../src/Services/translator/traveller');
});
afterAll(() => {
  Platform.OS = realOS;
});
beforeEach(async () => {
  await AsyncStorage.clear();
  TranslateText.translate.mockReset();
  mod.resetTravellerCache();
});

const flush = () => act(() => new Promise(r => setTimeout(r, 0)));

const Line = ({lang, text}) => {
  const line = mod.useTravellerLine(lang, text);
  return <Text>{`${line.text}|${line.translated}|${line.missingPack}`}</Text>;
};
const shown = tree => tree.root.findByType(Text).props.children;

describe('the traveller language', () => {
  test('is the one they picked, never Marathi', async () => {
    await mod.saveTravellerLanguage('ru');
    expect(await mod.getTravellerLanguage()).toBe('ru');
    await AsyncStorage.setItem(mod.LANG_KEY, 'mr');
    expect(await mod.getTravellerLanguage()).not.toBe('mr');
    await AsyncStorage.setItem(mod.LANG_KEY, 'xx');
    expect(await mod.getTravellerLanguage()).not.toBe('xx');
  });
});

describe('a phrase line in the traveller language', () => {
  test('shows the English, then the translation, and keeps it for next time', async () => {
    TranslateText.translate.mockResolvedValue('Где автобусная станция?');
    let tree;
    await act(async () => {
      tree = renderer.create(<Line lang="ru" text="Where is the bus stand?" />);
    });
    await flush();
    expect(shown(tree)).toBe('Где автобусная станция?|true|false');
    expect(TranslateText.translate).toHaveBeenCalledWith(
      expect.objectContaining({text: 'Where is the bus stand?', sourceLanguage: 'en', targetLanguage: 'ru'}),
    );
    // Search can use what is already translated.
    expect(mod.cachedLines('ru')).toEqual({'Where is the bus stand?': 'Где автобусная станция?'});
    // A second line on screen with the same text is not translated again.
    await act(async () => {
      renderer.create(<Line lang="ru" text="Where is the bus stand?" />);
    });
    await flush();
    expect(TranslateText.translate).toHaveBeenCalledTimes(1);
  });

  test('stays English when the language pack is not downloaded, and says so', async () => {
    TranslateText.translate.mockRejectedValue(new Error('Model not downloaded'));
    let tree;
    await act(async () => {
      tree = renderer.create(<Line lang="de" text="How much is the ticket?" />);
    });
    await flush();
    expect(shown(tree)).toBe('How much is the ticket?|false|true');
    // Once the pack is downloaded, the line is translated.
    TranslateText.translate.mockResolvedValue('Wie viel kostet die Fahrkarte?');
    await act(async () => {
      mod.packDownloaded('de');
    });
    await flush();
    expect(shown(tree)).toBe('Wie viel kostet die Fahrkarte?|true|false');
  });

  test('English needs no translation', async () => {
    let tree;
    await act(async () => {
      tree = renderer.create(<Line lang="en" text="Where is the toilet?" />);
    });
    await flush();
    expect(shown(tree)).toBe('Where is the toilet?|false|false');
    expect(TranslateText.translate).not.toHaveBeenCalled();
  });
});
