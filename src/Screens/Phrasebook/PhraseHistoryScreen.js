import React, {useCallback, useState} from 'react';
import {View, Text, TouchableOpacity, SectionList, StyleSheet, Alert} from 'react-native';
import {SystemBars} from 'react-native-edge-to-edge';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {useFocusEffect} from '@react-navigation/native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import {useTranslation} from 'react-i18next';
import STRING from '../../Services/Constants/STRINGS';
import {backPage, useGoBackHandler} from '../../Services/CommonMethods';
import {scaleFontSizes} from '../../Services/responsive';
import {categories, formatTimeEn, formatTimeMr, phraseById, renderPhrase} from '../../Services/phrasebook/phrases';
import {clearHistory, getHistory} from '../../Services/phrasebook/history';
import {useTravellerLanguage, useTravellerLine} from '../../Services/translator/traveller';
import {C, CATEGORY_TINT} from './theme';

const dayKey = d => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

/** One saved card as list text: {line, detail}. */
export const describeEntry = entry => {
  if (entry.kind === 'text') {
    return entry.line ? {cat: 'translate', line: entry.line, detail: entry.detail || ''} : null;
  }
  const phrase = phraseById(entry.phraseId);
  if (!phrase) {return null;}
  const v = entry.values || {};
  const r = renderPhrase(phrase, entry.dialect, v);
  if (entry.kind !== 'answer') {return {phrase, cat: phrase.cat, line: r.line, detail: r.en};}
  const place = v.place ? (typeof v.place === 'string' ? v.place : v.place.mr || v.place.en) : '';
  const time = v.time ? new Date(v.time) : null;
  return {
    phrase,
    cat: phrase.cat,
    line: [place, v.amount, time && formatTimeMr(time)].filter(Boolean).join(' · ') || r.line,
    detail: r.en,
  };
};

/** A saved phrase's meaning in the traveller's language (typed text stays as typed). */
const Detail = ({entry, text, lang}) => {
  const line = useTravellerLine(entry.kind === 'text' ? null : lang, text);
  return <Text style={s.detail} numberOfLines={1}>{line.text}</Text>;
};

const PhraseHistoryScreen = ({navigation}) => {
  const {t} = useTranslation();
  const lang = useTravellerLanguage();
  const insets = useSafeAreaInsets();
  useGoBackHandler(navigation);
  const [list, setList] = useState([]);

  useFocusEffect(
    useCallback(() => {
      getHistory().then(setList);
    }, []),
  );

  const now = new Date();
  const today = dayKey(now);
  const yesterday = dayKey(new Date(now.getTime() - 86400000));
  const groups = {today: [], yesterday: [], earlier: []};
  list.forEach(e => {
    const k = dayKey(new Date(e.at));
    (k === today ? groups.today : k === yesterday ? groups.yesterday : groups.earlier).push(e);
  });
  const sections = [
    {key: 'today', title: t('PHRASE_HISTORY.TODAY'), data: groups.today},
    {key: 'yesterday', title: t('PHRASE_HISTORY.YESTERDAY'), data: groups.yesterday},
    {key: 'earlier', title: t('PHRASE_HISTORY.EARLIER'), data: groups.earlier},
  ].filter(x => x.data.length);

  const icons = {
    ...Object.fromEntries(categories().map(c => [c.code, c.icon])),
    translate: 'language-outline',
  };

  const confirmClear = () =>
    Alert.alert(t('PHRASE_HISTORY.CLEAR_TITLE'), t('PHRASE_HISTORY.CLEAR_BODY'), [
      {text: t('PHRASE_HISTORY.CANCEL'), style: 'cancel'},
      {
        text: t('PHRASE_HISTORY.CLEAR'),
        style: 'destructive',
        onPress: () => clearHistory().then(() => setList([])),
      },
    ]);

  const renderItem = ({item}) => {
    const d = describeEntry(item);
    if (!d) {return null;}
    const tone = CATEGORY_TINT[d.cat] || CATEGORY_TINT.directions;
    return (
      <TouchableOpacity
        style={s.row}
        onPress={() =>
          navigation.navigate(STRING.SCREEN.PHRASE_CARD, {
            kind: item.kind,
            phraseId: item.phraseId,
            dialect: item.dialect,
            values: item.values,
            line: item.line,
            detail: item.detail,
            lang: item.lang,
            historyId: item.id,
          })
        }
        accessibilityRole="button">
        <View style={[s.tile, {backgroundColor: tone.tint}]}>
          <Ionicons name={icons[d.cat] || 'chatbubble-outline'} size={22} color={tone.ink} />
        </View>
        <View style={s.rowText}>
          <Text style={s.line} numberOfLines={1}>{d.line}</Text>
          <Detail entry={item} text={d.detail} lang={lang} />
        </View>
        <View style={s.meta}>
          <Text style={s.time}>{formatTimeEn(new Date(item.at))}</Text>
          {item.confirmed === true && (
            <Text style={s.chip}>{t('PHRASE_HISTORY.CONFIRMED')}</Text>
          )}
        </View>
      </TouchableOpacity>
    );
  };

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
          <Text style={s.title}>{t('PHRASE_HISTORY.TITLE')}</Text>
          <Text style={s.subtitle}>{t('PHRASE_HISTORY.SUBTITLE')}</Text>
        </View>
      </View>
      <SectionList
        sections={sections}
        keyExtractor={e => e.id}
        renderItem={renderItem}
        renderSectionHeader={({section}) => <Text style={s.section}>{section.title}</Text>}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={[s.list, {paddingBottom: insets.bottom + 24}]}
        ListEmptyComponent={
          <View style={s.empty}>
            <Ionicons name="albums-outline" size={36} color={C.textLight} />
            <Text style={s.emptyText}>{t('PHRASE_HISTORY.EMPTY')}</Text>
          </View>
        }
        ListFooterComponent={
          list.length ? (
            <TouchableOpacity style={s.clear} onPress={confirmClear} accessibilityRole="button">
              <Text style={s.clearText}>{t('PHRASE_HISTORY.CLEAR')}</Text>
            </TouchableOpacity>
          ) : null
        }
      />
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
  list: {padding: 16, gap: 10},
  section: {fontSize: 12, fontWeight: '600', letterSpacing: 0.8, textTransform: 'uppercase', color: C.textLight, marginTop: 8, marginBottom: 2},
  row: {
    backgroundColor: C.white, borderWidth: 1, borderColor: C.border, borderRadius: 16,
    paddingVertical: 12, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 12,
  },
  tile: {width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center'},
  rowText: {flex: 1, gap: 3},
  line: {fontSize: 16, fontWeight: '700', color: C.ink},
  detail: {fontSize: 13, color: C.textLight},
  meta: {alignItems: 'flex-end', gap: 4},
  time: {fontSize: 12, color: C.textLight},
  chip: {
    fontSize: 11, fontWeight: '700', color: C.okInk, backgroundColor: C.okTint,
    borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2, overflow: 'hidden',
  },
  empty: {alignItems: 'center', gap: 10, marginTop: 60, paddingHorizontal: 32},
  emptyText: {fontSize: 14, color: C.textLight, textAlign: 'center', lineHeight: 20},
  clear: {marginTop: 12, minHeight: 44, alignItems: 'center', justifyContent: 'center'},
  clearText: {fontSize: 15, fontWeight: '600', color: C.noInk},
}));

export default PhraseHistoryScreen;
