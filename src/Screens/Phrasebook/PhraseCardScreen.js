import React, {useEffect, useRef, useState} from 'react';
import {View, Text, TouchableOpacity, StyleSheet, ScrollView} from 'react-native';
import {SystemBars} from 'react-native-edge-to-edge';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {useKeepAwake} from '@sayem314/react-native-keep-awake';
import Ionicons from 'react-native-vector-icons/Ionicons';
import {useTranslation} from 'react-i18next';
import {backPage, useGoBackHandler} from '../../Services/CommonMethods';
import {scaleFontSizes} from '../../Services/responsive';
import {cardText, formatTimeMr, phraseById, renderPhrase} from '../../Services/phrasebook/phrases';
import {addToHistory, setConfirmed} from '../../Services/phrasebook/history';
import {speak, stopSpeaking} from '../../Services/phrasebook/speech';
import {useTravellerLanguage, useTravellerLine} from '../../Services/translator/traveller';
import {C} from './theme';

/**
 * Full-screen card to show the other person. The screen stays on.
 * Params: kind ('phrase' | 'answer' | 'text'), phraseId, dialect,
 *         line + detail (kind 'text': a translated line and what was said),
 *         values {place, amount, time (ISO)}, historyId (reopened from Recent).
 */
// Where, when, how much… can't be answered with हो / नाही. (का alone is the
// yes/no question word: "बरोबर आहे का?")
const WH_WORDS = /(^|[\s,"'(])(कुठे|कुठं|कुठून|कुठल्या|कधी|केव्हा|किती|काय|कोण|कोणी|कुणी|कोणाला|कुणाला|कोणता|कोणती|कोणते|कोणत्या|कसा|कशी|कसे|कसं|कशाला|कशासाठी)/;
export const isYesNoQuestion = line =>
  /[?？]\s*$/.test(String(line || '')) && !WH_WORDS.test(String(line));

const PhraseCardScreen = ({navigation, route}) => {
  useKeepAwake();
  const {t} = useTranslation();
  const insets = useSafeAreaInsets();
  useGoBackHandler(navigation);

  const p = route?.params || {};
  const phrase = phraseById(p.phraseId);
  const dialect = p.dialect === 'mal' ? 'mal' : 'mr';
  const values = p.values || {};
  const isAnswer = p.kind === 'answer';
  const isText = p.kind === 'text' && !!p.line;
  const words = cardText(dialect);
  const r = phrase ? renderPhrase(phrase, dialect, values) : null;
  const time = values.time ? new Date(values.time) : null;
  const place = values.place
    ? typeof values.place === 'string' ? values.place : values.place.mr || values.place.en
    : '';
  const lang = useTravellerLanguage();
  const meaning = useTravellerLine(lang, r?.en || '');
  const isRight = useTravellerLine(lang, t('PHRASE_CARD.IS_RIGHT_EN'));
  const asksYesNo = isAnswer || !!phrase?.ask || (isText && isYesNoQuestion(p.line));

  const [answer, setAnswer] = useState(null); // true | false | null
  const historyId = useRef(p.historyId || null);

  useEffect(() => {
    if ((!phrase && !isText) || p.historyId) {return;}
    addToHistory(
      isText
        ? {kind: 'text', line: p.line, detail: p.detail || '', lang: p.lang}
        : {kind: isAnswer ? 'answer' : 'phrase', phraseId: phrase.id, dialect, values},
    ).then(id => {
      historyId.current = id;
    });
    return stopSpeaking;
    // Saved once, when the card is first shown.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const spoken = isText
    ? p.line
    : isAnswer
    ? [place, values.amount && `${values.amount.replace(/[₹,]/g, '')} ${words.rupees}`, time && formatTimeMr(time), words.isRight]
        .filter(Boolean)
        .join(', ')
    : r?.line;

  const reply = yes => {
    setAnswer(yes);
    if (historyId.current) {setConfirmed(historyId.current, yes);}
  };

  if (!phrase && !isText) {
    return (
      <View style={[s.root, {paddingTop: insets.top + 40}]}>
        <Text style={s.en}>{t('PHRASEBOOK.NO_RESULTS')}</Text>
      </View>
    );
  }

  return (
    <View style={[s.root, {paddingTop: insets.top + 10, paddingBottom: insets.bottom + 16}]}>
      <SystemBars style="dark" />
      <View style={s.top}>
        <TouchableOpacity
          style={s.closeBtn}
          onPress={() => backPage(navigation)}
          accessibilityRole="button"
          accessibilityLabel={t('PHRASE_CARD.CLOSE')}>
          <Ionicons name="close" size={22} color={C.ink} />
        </TouchableOpacity>
        <Text style={s.screenOn}>{t('PHRASE_CARD.SCREEN_ON')}</Text>
        <TouchableOpacity
          style={s.playBtn}
          onPress={() => speak(spoken)}
          accessibilityRole="button"
          accessibilityLabel={t('PHRASEBOOK.PLAY')}>
          <Ionicons name="volume-high" size={20} color={C.white} />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={s.middle}>
        <Text style={s.read}>{words.pleaseRead} · {t('PHRASE_CARD.FOR_THEM')}</Text>
        {isText ? (
          <>
            <Text style={s.phrase}>{p.line}</Text>
            <View style={s.rule} />
            {!!p.detail && <Text style={s.en}>{p.detail}</Text>}
          </>
        ) : isAnswer ? (
          <>
            {!!place && <Text style={s.place}>{place}</Text>}
            {!!values.amount && (
              <Text style={s.amount} adjustsFontSizeToFit numberOfLines={1}>{values.amount}</Text>
            )}
            {!!time && <Text style={s.time}>{formatTimeMr(time)}</Text>}
            <View style={s.rule} />
            <Text style={s.question}>{words.isRight}</Text>
            <Text style={s.en}>{isRight.text}</Text>
          </>
        ) : (
          <>
            <Text style={s.phrase}>{r.line}</Text>
            <View style={s.rule} />
            <Text style={s.en}>{meaning.text}</Text>
          </>
        )}
      </ScrollView>

      <View style={s.bottom}>
        {answer === true && (
          <View style={s.okBanner} accessibilityLiveRegion="polite">
            <Text style={s.okText}>{t('PHRASE_CARD.CONFIRMED')}</Text>
          </View>
        )}
        {answer === false && (
          <TouchableOpacity style={s.noBanner} onPress={() => backPage(navigation)} accessibilityRole="button">
            <Text style={s.noText}>{t('PHRASE_CARD.NOT_RIGHT')}</Text>
          </TouchableOpacity>
        )}
        {asksYesNo && (
          <View style={s.answers}>
            <TouchableOpacity style={s.yesBtn} onPress={() => reply(true)} accessibilityRole="button">
              <Text style={s.yesText} numberOfLines={1} adjustsFontSizeToFit>{words.yes}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={s.noBtn} onPress={() => reply(false)} accessibilityRole="button">
              <Text style={s.noBtnText} numberOfLines={1} adjustsFontSizeToFit>{words.no}</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
    </View>
  );
};

const s = StyleSheet.create(scaleFontSizes({
  root: {flex: 1, backgroundColor: C.white},
  top: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16},
  closeBtn: {width: 44, height: 44, borderRadius: 22, backgroundColor: '#EEF1F2', alignItems: 'center', justifyContent: 'center'},
  screenOn: {fontSize: 13, fontWeight: '500', color: '#4A555C'},
  playBtn: {width: 44, height: 44, borderRadius: 22, backgroundColor: C.oceanDeep, alignItems: 'center', justifyContent: 'center'},
  middle: {flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, paddingVertical: 16, gap: 6},
  read: {fontSize: 16, fontWeight: '500', color: '#4A555C', textAlign: 'center'},
  place: {fontSize: 34, fontWeight: '800', color: '#0B1418', marginTop: 10, textAlign: 'center'},
  amount: {fontSize: 96, fontWeight: '900', color: '#0B1418', letterSpacing: -2},
  time: {fontSize: 40, fontWeight: '800', color: '#0B1418'},
  rule: {width: 64, height: 4, borderRadius: 2, backgroundColor: C.gold, marginTop: 14, marginBottom: 10},
  question: {fontSize: 32, fontWeight: '800', color: C.oceanDeep, textAlign: 'center'},
  phrase: {fontSize: 40, fontWeight: '800', color: '#0B1418', textAlign: 'center', lineHeight: 56},
  en: {fontSize: 15, color: '#4A555C', textAlign: 'center'},
  bottom: {paddingHorizontal: 16, gap: 12},
  okBanner: {backgroundColor: C.okTint, borderRadius: 14, padding: 14},
  okText: {fontSize: 15, fontWeight: '600', color: C.okInk, textAlign: 'center'},
  noBanner: {backgroundColor: C.noTint, borderRadius: 14, padding: 14},
  noText: {fontSize: 15, fontWeight: '600', color: C.noInk, textAlign: 'center'},
  answers: {flexDirection: 'row', gap: 12},
  yesBtn: {flex: 3, height: 76, borderRadius: 18, backgroundColor: C.okGreen, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8},
  yesText: {fontSize: 28, fontWeight: '800', color: C.white},
  noBtn: {
    flex: 2, height: 76, borderRadius: 18, borderWidth: 3, borderColor: '#0B1418', backgroundColor: C.white,
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8,
  },
  noBtnText: {fontSize: 28, fontWeight: '800', color: '#0B1418'},
}));

export default PhraseCardScreen;
