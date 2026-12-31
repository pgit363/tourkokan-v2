import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
  View,
  Text,
  TextInput,
  FlatList,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
} from 'react-native';
import {SystemBars} from 'react-native-edge-to-edge';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import Ionicons from 'react-native-vector-icons/Ionicons';
import {useTranslation} from 'react-i18next';
import STRING from '../../Services/Constants/STRINGS';
import {backPage, useGoBackHandler} from '../../Services/CommonMethods';
import {scaleFontSizes} from '../../Services/responsive';
import {
  allPhrases,
  categories,
  phrasesIn,
  renderPhrase,
  searchPhrases,
} from '../../Services/phrasebook/phrases';
import {getDialect, saveDialect} from '../../Services/phrasebook/history';
import {speak, canInstallVoice, installVoice} from '../../Services/phrasebook/speech';
import {translatorSupported} from '../../Services/translator/translate';
import {C} from './theme';
import VoiceSettings from './VoiceSettings';

/**
 * The offline phrasebook. Params (all optional):
 *  - cat:   category code to open on ('bus', 'food', …)
 *  - place: {en, mr} filled into phrases with a {place} blank
 */
const PhrasebookScreen = ({navigation, route}) => {
  const {t} = useTranslation();
  const insets = useSafeAreaInsets();
  useGoBackHandler(navigation);

  const place = route?.params?.place || null;
  const [cat, setCat] = useState(route?.params?.cat || 'bus');
  const [dialect, setDialect] = useState('mr');
  const [query, setQuery] = useState('');
  const [voiceIssue, setVoiceIssue] = useState(null);
  const [voiceOpen, setVoiceOpen] = useState(false);

  useEffect(() => {
    getDialect().then(setDialect);
  }, []);

  const chooseDialect = useCallback(d => {
    setDialect(d);
    saveDialect(d);
  }, []);

  const values = useMemo(() => (place ? {place} : {}), [place]);
  const searching = query.trim().length > 0;
  const list = useMemo(
    () => (searching ? searchPhrases(query, allPhrases()) : phrasesIn(cat)),
    [searching, query, cat],
  );

  const play = useCallback(
    async line => {
      const status = await speak(line);
      setVoiceIssue(status.ok ? null : status.reason);
    },
    [],
  );

  const open = useCallback(
    phrase => {
      if (phrase.slots || phrase.card) {
        navigation.navigate(STRING.SCREEN.PHRASE_CHECK, {phraseId: phrase.id, dialect, place});
      } else {
        navigation.navigate(STRING.SCREEN.PHRASE_CARD, {kind: 'phrase', phraseId: phrase.id, dialect});
      }
    },
    [navigation, dialect, place],
  );

  const renderItem = ({item}) => {
    const r = renderPhrase(item, dialect, values);
    return (
      <View style={s.card}>
        <View style={s.cardText}>
          <Text style={s.en}>{r.en}</Text>
          <Text style={s.line}>{r.line}</Text>
          <Text style={s.say}>{r.say}</Text>
        </View>
        <View style={s.cardActions}>
          <TouchableOpacity
            style={s.playBtn}
            onPress={() => play(r.line)}
            accessibilityRole="button"
            accessibilityLabel={t('PHRASEBOOK.PLAY')}>
            <Ionicons name="volume-high-outline" size={20} color={C.oceanDeep} />
          </TouchableOpacity>
          <TouchableOpacity
            style={s.showBtn}
            onPress={() => open(item)}
            accessibilityRole="button"
            accessibilityLabel={t('PHRASEBOOK.SHOW')}>
            <Ionicons name="expand-outline" size={18} color={C.oceanDeep} />
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  const header = (
    <View style={s.body}>
      {voiceIssue && (
        <View style={s.voiceBanner}>
          <Ionicons name="volume-mute-outline" size={18} color={C.noInk} />
          <Text style={s.voiceText}>
            {voiceIssue === 'no_engine' || !canInstallVoice
              ? t('PHRASEBOOK.VOICE_MISSING_SETTINGS')
              : t('PHRASEBOOK.VOICE_MISSING')}
          </Text>
          {canInstallVoice && (
            <TouchableOpacity onPress={installVoice} style={s.voiceBtn} accessibilityRole="button">
              <Text style={s.voiceBtnText}>{t('PHRASEBOOK.VOICE_INSTALL')}</Text>
            </TouchableOpacity>
          )}
        </View>
      )}
      {/* The translator is Android only for now (see react-native.config.js). */}
      {translatorSupported && (
      <TouchableOpacity
        style={s.translateBar}
        onPress={() => navigation.navigate(STRING.SCREEN.TRANSLATE)}
        accessibilityRole="button">
        <View style={s.translateIcon}>
          <Ionicons name="mic" size={20} color={C.ink} />
        </View>
        <View style={s.translateText}>
          <Text style={s.translateTitle}>{t('PHRASEBOOK.TRANSLATE_BAR')}</Text>
          <Text style={s.translateSub} numberOfLines={1}>{t('PHRASEBOOK.TRANSLATE_BAR_SUB')}</Text>
        </View>
        <Ionicons name="chevron-forward" size={20} color={C.white} />
      </TouchableOpacity>
      )}
      <View style={s.search}>
        <Ionicons name="search-outline" size={20} color={C.oceanMid} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={t('PHRASEBOOK.SEARCH')}
          placeholderTextColor={C.textLight}
          style={s.searchInput}
          accessibilityLabel={t('PHRASEBOOK.SEARCH')}
          returnKeyType="search"
        />
        {searching && (
          <TouchableOpacity onPress={() => setQuery('')} accessibilityLabel={t('PHRASEBOOK.CLEAR_SEARCH')}>
            <Ionicons name="close-circle" size={20} color={C.textLight} />
          </TouchableOpacity>
        )}
      </View>
      {!searching && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
          {categories().map(c => {
            const on = c.code === cat;
            return (
              <TouchableOpacity
                key={c.code}
                onPress={() => setCat(c.code)}
                style={[s.chip, on && s.chipOn]}
                accessibilityRole="button"
                accessibilityState={{selected: on}}>
                <Ionicons name={c.icon} size={15} color={on ? C.white : C.textMid} />
                <Text style={[s.chipText, on && s.chipTextOn]}>{t(`PHRASEBOOK.CAT.${c.code}`)}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      )}
      <Text style={s.sectionLabel}>
        {searching
          ? t('PHRASEBOOK.RESULTS', {count: list.length})
          : `${t(`PHRASEBOOK.CAT.${cat}`)} · ${t('PHRASEBOOK.COUNT', {count: list.length})}`}
      </Text>
    </View>
  );

  return (
    <View style={s.root}>
      <SystemBars style="light" />
      <View style={[s.header, {paddingTop: insets.top + 10}]}>
        <View style={s.headerRow}>
          <TouchableOpacity
            style={s.iconBtn}
            onPress={() => backPage(navigation)}
            accessibilityRole="button"
            accessibilityLabel={t('PHRASEBOOK.BACK')}>
            <Ionicons name="arrow-back" size={20} color={C.white} />
          </TouchableOpacity>
          <View style={s.headerTitles}>
            <Text style={s.title}>{t('PHRASEBOOK.TITLE')}</Text>
            <Text style={s.subtitle}>{t('PHRASEBOOK.SUBTITLE', {count: allPhrases().length})}</Text>
          </View>
          <TouchableOpacity
            style={s.iconBtn}
            onPress={() => setVoiceOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={t('VOICE.TITLE')}>
            <Ionicons name="options-outline" size={20} color={C.white} />
          </TouchableOpacity>
          <TouchableOpacity
            style={s.iconBtn}
            onPress={() => navigation.navigate(STRING.SCREEN.PHRASE_HISTORY)}
            accessibilityRole="button"
            accessibilityLabel={t('PHRASEBOOK.RECENT')}>
            <Ionicons name="time-outline" size={20} color={C.white} />
          </TouchableOpacity>
        </View>
        <View style={s.segment} accessibilityRole="tablist">
          {['mr', 'mal'].map(d => {
            const on = d === dialect;
            return (
              <TouchableOpacity
                key={d}
                onPress={() => chooseDialect(d)}
                style={[s.segBtn, on && s.segBtnOn]}
                accessibilityRole="tab"
                accessibilityState={{selected: on}}>
                <Text style={[s.segText, on && s.segTextOn]}>
                  {t(d === 'mr' ? 'PHRASEBOOK.DIALECT_MR' : 'PHRASEBOOK.DIALECT_MAL')}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>
      <FlatList
        data={list}
        keyExtractor={p => p.id}
        renderItem={renderItem}
        ListHeaderComponent={header}
        ListEmptyComponent={<Text style={s.empty}>{t('PHRASEBOOK.NO_RESULTS')}</Text>}
        contentContainerStyle={{paddingBottom: insets.bottom + 24}}
        keyboardShouldPersistTaps="handled"
        extraData={dialect}
      />
      <VoiceSettings visible={voiceOpen} onClose={() => setVoiceOpen(false)} />
    </View>
  );
};

const s = StyleSheet.create(scaleFontSizes({
  root: {flex: 1, backgroundColor: C.cream},
  header: {backgroundColor: C.oceanDeep, paddingHorizontal: 16, paddingBottom: 16, gap: 14},
  headerRow: {flexDirection: 'row', alignItems: 'center', gap: 12},
  iconBtn: {
    width: 44, height: 44, borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center',
  },
  headerTitles: {flex: 1},
  title: {fontSize: 22, fontWeight: '700', color: C.white},
  subtitle: {fontSize: 13, color: C.headerSub, marginTop: 2},
  segment: {flexDirection: 'row', backgroundColor: 'rgba(255,255,255,0.10)', borderRadius: 12, padding: 4, gap: 4},
  segBtn: {flex: 1, height: 40, borderRadius: 9, alignItems: 'center', justifyContent: 'center'},
  segBtnOn: {backgroundColor: C.gold},
  segText: {fontSize: 15, fontWeight: '500', color: C.white},
  segTextOn: {color: C.ink},
  body: {paddingHorizontal: 16, paddingTop: 16, gap: 14, paddingBottom: 4},
  voiceBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap',
    backgroundColor: C.noTint, borderRadius: 12, padding: 12,
  },
  voiceText: {flex: 1, minWidth: 180, fontSize: 13, color: C.noInk, lineHeight: 18},
  voiceBtn: {backgroundColor: C.noInk, borderRadius: 8, paddingHorizontal: 12, minHeight: 36, justifyContent: 'center'},
  voiceBtnText: {color: C.white, fontWeight: '700', fontSize: 13},
  translateBar: {
    flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60,
    backgroundColor: C.oceanMid, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10,
  },
  translateIcon: {
    width: 38, height: 38, borderRadius: 19, backgroundColor: C.gold,
    alignItems: 'center', justifyContent: 'center',
  },
  translateText: {flex: 1},
  translateTitle: {fontSize: 15, fontWeight: '700', color: C.white},
  translateSub: {fontSize: 12, color: C.headerSub, marginTop: 2},
  search: {
    flexDirection: 'row', alignItems: 'center', gap: 10, height: 48,
    backgroundColor: C.white, borderWidth: 1, borderColor: '#D9E3E5', borderRadius: 14, paddingHorizontal: 14,
  },
  searchInput: {flex: 1, fontSize: 15, color: C.ink, paddingVertical: 0},
  chips: {gap: 8, paddingRight: 16},
  chip: {
    flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, paddingHorizontal: 14,
    borderRadius: 18, borderWidth: 1, borderColor: '#D9D3C7', backgroundColor: C.white,
  },
  chipOn: {backgroundColor: C.oceanMid, borderColor: C.oceanMid},
  chipText: {fontSize: 14, fontWeight: '500', color: C.textMid},
  chipTextOn: {color: C.white},
  sectionLabel: {fontSize: 12, fontWeight: '600', letterSpacing: 0.8, color: C.textLight, textTransform: 'uppercase'},
  card: {
    marginHorizontal: 16, marginTop: 10, backgroundColor: C.white, borderWidth: 1, borderColor: C.border,
    borderRadius: 16, paddingVertical: 14, paddingLeft: 16, paddingRight: 14, flexDirection: 'row', gap: 12,
  },
  cardText: {flex: 1, gap: 4},
  en: {fontSize: 13, color: C.textLight},
  line: {fontSize: 20, fontWeight: '700', color: C.ink, lineHeight: 28},
  say: {fontSize: 13, fontStyle: 'italic', color: C.oceanMid},
  cardActions: {gap: 8},
  playBtn: {width: 44, height: 44, borderRadius: 22, backgroundColor: C.oceanTint, alignItems: 'center', justifyContent: 'center'},
  showBtn: {
    width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: '#D9E3E5',
    alignItems: 'center', justifyContent: 'center',
  },
  empty: {textAlign: 'center', color: C.textLight, marginTop: 40, fontSize: 14, paddingHorizontal: 24},
}));

export default PhrasebookScreen;
