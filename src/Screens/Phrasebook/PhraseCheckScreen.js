import React, {useCallback, useMemo, useState} from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Platform,
} from 'react-native';
import {KeyboardAwareScrollView} from 'react-native-keyboard-aware-scroll-view';
import DateTimePicker from '@react-native-community/datetimepicker';
import {SystemBars} from 'react-native-edge-to-edge';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import Ionicons from 'react-native-vector-icons/Ionicons';
import {useTranslation} from 'react-i18next';
import STRING from '../../Services/Constants/STRINGS';
import {backPage, useGoBackHandler} from '../../Services/CommonMethods';
import {scaleFontSizes} from '../../Services/responsive';
import {
  cardText,
  formatAmount,
  formatTimeEn,
  formatTimeMr,
  phraseById,
  renderPhrase,
} from '../../Services/phrasebook/phrases';
import {speak} from '../../Services/phrasebook/speech';
import {useTravellerLanguage, useTravellerLine} from '../../Services/translator/traveller';
import {C} from './theme';

/**
 * "Check what you heard": fill the phrase's blank, ask, type the answer
 * (fare or time), then show it back full screen to be confirmed.
 * Params: phraseId, dialect, place ({en, mr} or null).
 */
const PhraseCheckScreen = ({navigation, route}) => {
  const {t} = useTranslation();
  const insets = useSafeAreaInsets();
  useGoBackHandler(navigation);

  const phrase = phraseById(route?.params?.phraseId);
  const dialect = route?.params?.dialect === 'mal' ? 'mal' : 'mr';
  const known = route?.params?.place || null;
  const knownText = known ? known.mr || known.en || '' : '';

  const [placeText, setPlaceText] = useState(knownText);
  const [amount, setAmount] = useState('');
  const [time, setTime] = useState(null);
  const [picking, setPicking] = useState(false);

  // Keep the app's own {en, mr} names unless the traveller retyped the place.
  const place = placeText.trim() === knownText && known ? known : placeText.trim();
  const values = useMemo(() => ({place}), [place]);
  const asked = phrase ? renderPhrase(phrase, dialect, values) : null;
  // What the question means, in the traveller's own language.
  const askedMeaning = useTravellerLine(useTravellerLanguage(), asked?.en || '');

  const needsPlace = !!phrase?.slots?.includes('place');
  const card = phrase?.card || null;
  const timeOptional = card === 'fare' && phrase?.cat === 'bus';
  const showTime = card === 'time' || timeOptional;
  const amountText = formatAmount(amount);

  const ready =
    (!needsPlace || !!placeText.trim()) &&
    (card !== 'fare' || !!amountText) &&
    (card !== 'time' || !!time);

  const placeShown =
    typeof place === 'string' ? place : (place && (place.mr || place.en)) || '';
  const words = cardText(dialect);

  const onTime = useCallback((event, picked) => {
    if (Platform.OS === 'android') {setPicking(false);}
    if (event?.type === 'dismissed') {return;}
    if (picked) {setTime(picked);}
  }, []);

  const show = () => {
    if (!ready || !phrase) {return;}
    navigation.navigate(STRING.SCREEN.PHRASE_CARD, {
      kind: card ? 'answer' : 'phrase',
      phraseId: phrase.id,
      dialect,
      values: {
        place: needsPlace ? place : null,
        amount: card === 'fare' ? amountText : null,
        time: time ? time.toISOString() : null,
      },
    });
  };

  if (!phrase) {
    return (
      <View style={[s.root, {paddingTop: insets.top + 40}]}>
        <Text style={s.empty}>{t('PHRASEBOOK.NO_RESULTS')}</Text>
      </View>
    );
  }

  const title =
    card === 'fare' ? t('PHRASE_CHECK.TITLE_FARE')
      : card === 'time' ? t('PHRASE_CHECK.TITLE_TIME')
        : t('PHRASE_CHECK.TITLE_PLACE');

  return (
    <View style={s.root}>
      <SystemBars style="light" />
      <View style={[s.header, {paddingTop: insets.top + 10}]}>
        <TouchableOpacity
          style={s.iconBtn}
          onPress={() => backPage(navigation)}
          accessibilityRole="button"
          accessibilityLabel={t('PHRASEBOOK.BACK')}>
          <Ionicons name="arrow-back" size={20} color={C.white} />
        </TouchableOpacity>
        <View style={{flex: 1}}>
          <Text style={s.title}>{title}</Text>
          <Text style={s.subtitle}>
            {t(`PHRASEBOOK.CAT.${phrase.cat}`)} · {t(dialect === 'mal' ? 'PHRASEBOOK.DIALECT_MAL' : 'PHRASEBOOK.DIALECT_MR')}
          </Text>
        </View>
      </View>

      <KeyboardAwareScrollView
        contentContainerStyle={[s.body, {paddingBottom: insets.bottom + 24}]}
        keyboardShouldPersistTaps="handled"
        enableOnAndroid>
        <View style={s.askCard}>
          <View style={{flex: 1, gap: 4}}>
            <Text style={s.step}>{t('PHRASE_CHECK.STEP_ASK')}</Text>
            <Text style={s.askLine}>{asked.line}</Text>
            <Text style={s.askEn}>{askedMeaning.text}</Text>
          </View>
          <TouchableOpacity
            style={[s.playBig, asked.open && s.playBigOff]}
            onPress={() => speak(asked.line)}
            disabled={asked.open}
            accessibilityRole="button"
            accessibilityLabel={t('PHRASEBOOK.PLAY')}
            accessibilityHint={asked.open ? t('PHRASEBOOK.FILL_BLANK_FIRST') : undefined}
            accessibilityState={{disabled: asked.open}}>
            <Ionicons name="volume-high" size={22} color={C.white} />
          </TouchableOpacity>
        </View>

        <View style={{gap: 12}}>
          <Text style={s.step}>
            {card ? t('PHRASE_CHECK.STEP_TYPE') : t('PHRASE_CHECK.STEP_PLACE')}
          </Text>
          {needsPlace && (
            <View style={s.field}>
              <Text style={s.label}>{t('PHRASE_CHECK.FIELD_PLACE')}</Text>
              <TextInput
                value={placeText}
                onChangeText={setPlaceText}
                placeholder={t('PHRASE_CHECK.PLACE_HINT')}
                placeholderTextColor={C.textLight}
                style={s.input}
                accessibilityLabel={t('PHRASE_CHECK.FIELD_PLACE')}
              />
            </View>
          )}
          {(card === 'fare' || showTime) && (
            <View style={s.row}>
              {card === 'fare' && (
                <View style={[s.field, {flex: 1}]}>
                  <Text style={s.label}>{t('PHRASE_CHECK.FIELD_FARE')}</Text>
                  <TextInput
                    value={amount}
                    onChangeText={setAmount}
                    keyboardType="number-pad"
                    placeholder="₹"
                    placeholderTextColor={C.textLight}
                    style={[s.input, s.inputStrong]}
                    accessibilityLabel={t('PHRASE_CHECK.FIELD_FARE')}
                    maxLength={7}
                  />
                </View>
              )}
              {showTime && (
                <View style={[s.field, {flex: 1}]}>
                  <Text style={s.label}>
                    {timeOptional ? t('PHRASE_CHECK.FIELD_TIME_OPTIONAL') : t('PHRASE_CHECK.FIELD_TIME')}
                  </Text>
                  <TouchableOpacity
                    style={[s.input, s.timeBtn]}
                    onPress={() => setPicking(true)}
                    accessibilityRole="button"
                    accessibilityLabel={t('PHRASE_CHECK.PICK_TIME')}>
                    <Text style={[s.timeText, !time && {color: C.textLight}]}>
                      {time ? formatTimeEn(time) : t('PHRASE_CHECK.PICK_TIME')}
                    </Text>
                    <Ionicons name="time-outline" size={18} color={C.oceanMid} />
                  </TouchableOpacity>
                </View>
              )}
            </View>
          )}
          {picking && (
            <DateTimePicker
              value={time || new Date()}
              mode="time"
              display={Platform.OS === 'ios' ? 'spinner' : 'default'}
              onChange={onTime}
            />
          )}
          {picking && Platform.OS === 'ios' && (
            <TouchableOpacity style={s.doneBtn} onPress={() => setPicking(false)} accessibilityRole="button">
              <Text style={s.doneText}>{t('PHRASE_CHECK.DONE')}</Text>
            </TouchableOpacity>
          )}
        </View>

        <View style={{gap: 8}}>
          <Text style={s.step}>{t('PHRASE_CHECK.STEP_SHOW')}</Text>
          <View style={s.preview}>
            {card ? (
              <>
                {!!placeShown && <Text style={s.previewPlace}>{placeShown}</Text>}
                <Text style={s.previewBig}>
                  {[amountText, time ? formatTimeMr(time) : ''].filter(Boolean).join(' · ') || '—'}
                </Text>
                <Text style={s.previewQ}>{words.isRight}</Text>
              </>
            ) : (
              <Text style={s.previewLine}>{asked.line}</Text>
            )}
          </View>
        </View>

        <TouchableOpacity
          style={[s.showBtn, !ready && s.showBtnOff]}
          onPress={show}
          disabled={!ready}
          accessibilityRole="button"
          accessibilityState={{disabled: !ready}}>
          <Ionicons name="expand" size={20} color={C.ink} />
          <Text style={s.showText}>{t('PHRASE_CHECK.SHOW_BUTTON')}</Text>
        </TouchableOpacity>
        <Text style={s.note}>
          {ready ? t('PHRASE_CHECK.SAVED_NOTE') : card === 'fare' ? t('PHRASE_CHECK.NEED_FARE')
            : card === 'time' ? t('PHRASE_CHECK.NEED_TIME') : t('PHRASE_CHECK.NEED_PLACE')}
        </Text>
      </KeyboardAwareScrollView>
    </View>
  );
};

const s = StyleSheet.create(scaleFontSizes({
  root: {flex: 1, backgroundColor: C.cream},
  header: {backgroundColor: C.oceanDeep, paddingHorizontal: 16, paddingBottom: 16, flexDirection: 'row', alignItems: 'center', gap: 12},
  iconBtn: {
    width: 44, height: 44, borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center',
  },
  title: {fontSize: 22, fontWeight: '700', color: C.white},
  subtitle: {fontSize: 13, color: C.headerSub, marginTop: 2},
  body: {padding: 16, gap: 18},
  step: {fontSize: 12, fontWeight: '600', letterSpacing: 0.8, textTransform: 'uppercase', color: C.textLight},
  askCard: {
    backgroundColor: C.white, borderWidth: 1, borderColor: C.border, borderRadius: 16,
    padding: 16, flexDirection: 'row', alignItems: 'center', gap: 12,
  },
  askLine: {fontSize: 20, fontWeight: '700', color: C.ink, lineHeight: 28},
  askEn: {fontSize: 13, color: C.textLight},
  playBig: {width: 48, height: 48, borderRadius: 24, backgroundColor: C.oceanDeep, alignItems: 'center', justifyContent: 'center'},
  playBigOff: {opacity: 0.35},
  row: {flexDirection: 'row', gap: 12},
  field: {gap: 6},
  label: {fontSize: 13, fontWeight: '500', color: '#2D3A42'},
  input: {
    height: 50, borderWidth: 1, borderColor: '#D9E3E5', borderRadius: 12, paddingHorizontal: 14,
    fontSize: 16, color: C.ink, backgroundColor: C.white,
  },
  inputStrong: {borderWidth: 2, borderColor: C.oceanMid, fontSize: 20, fontWeight: '700'},
  timeBtn: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between'},
  timeText: {fontSize: 16, color: C.ink},
  doneBtn: {alignSelf: 'flex-end', paddingHorizontal: 16, minHeight: 44, justifyContent: 'center'},
  doneText: {fontSize: 15, fontWeight: '700', color: C.oceanMid},
  preview: {
    backgroundColor: C.white, borderWidth: 2, borderStyle: 'dashed', borderColor: '#C9C2B4',
    borderRadius: 16, padding: 16, alignItems: 'center', gap: 6,
  },
  previewPlace: {fontSize: 15, fontWeight: '500', color: '#2D3A42'},
  previewBig: {fontSize: 30, fontWeight: '800', color: C.ink, textAlign: 'center'},
  previewQ: {fontSize: 17, fontWeight: '700', color: C.oceanMid},
  previewLine: {fontSize: 22, fontWeight: '700', color: C.ink, textAlign: 'center', lineHeight: 32},
  showBtn: {
    height: 56, borderRadius: 16, backgroundColor: C.gold,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10,
  },
  showBtnOff: {opacity: 0.45},
  showText: {fontSize: 17, fontWeight: '700', color: C.ink},
  note: {fontSize: 13, color: C.textLight, textAlign: 'center', lineHeight: 18},
  empty: {textAlign: 'center', color: C.textLight, fontSize: 14},
}));

export default PhraseCheckScreen;
