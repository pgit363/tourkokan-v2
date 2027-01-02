import React, {useCallback, useMemo, useState} from 'react';
import {
  View,
  Text,
  TextInput,
  FlatList,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
} from 'react-native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import {useTranslation} from 'react-i18next';
import STRING from '../../Services/Constants/STRINGS';
import {scaleFontSizes} from '../../Services/responsive';
import {
  allPhrases,
  categories,
  phrasesIn,
  renderPhrase,
  searchPhrases,
} from '../../Services/phrasebook/phrases';
import {speak, canInstallVoice, installVoice} from '../../Services/phrasebook/speech';
import {cachedLines, useTravellerLine} from '../../Services/translator/traveller';
import {C} from './theme';

/** One ready phrase: what it means in the traveller's language, then the Marathi. */
const PhraseRow = ({phrase, dialect, values, lang, onPlay, onShow}) => {
  const {t} = useTranslation();
  const r = renderPhrase(phrase, dialect, values);
  const meaning = useTravellerLine(lang, r.en);
  return (
    <View style={s.card}>
      <View style={s.cardText}>
        <Text style={s.meaning}>{meaning.text}</Text>
        <Text style={s.line}>{r.line}</Text>
      </View>
      <View style={s.cardActions}>
        {/* Off until the blank is filled (on the card it opens): the voice
            would read the sentence with a gap in it. */}
        <TouchableOpacity
          style={[s.playBtn, r.open && s.playBtnOff]}
          onPress={() => onPlay(r.line)}
          disabled={r.open}
          accessibilityRole="button"
          accessibilityLabel={t('PHRASEBOOK.PLAY')}
          accessibilityHint={r.open ? t('PHRASEBOOK.FILL_BLANK_FIRST') : undefined}
          accessibilityState={{disabled: r.open}}>
          <Ionicons name="volume-high-outline" size={20} color={r.open ? C.textLight : C.oceanDeep} />
        </TouchableOpacity>
        <TouchableOpacity
          style={s.showBtn}
          onPress={() => onShow(phrase)}
          accessibilityRole="button"
          accessibilityLabel={t('PHRASEBOOK.SHOW')}>
          <Ionicons name="expand-outline" size={18} color={C.oceanDeep} />
        </TouchableOpacity>
      </View>
    </View>
  );
};

/**
 * Kokan Budy's ready phrases, each in the traveller's language with the
 * Marathi (or Malvani) to play or show. Works with no signal.
 *  - lang:    the traveller's language ('ru', 'de'…; 'en' shows the English)
 *  - dialect: 'mr' | 'mal'
 *  - cat / onCat: the category shown
 *  - place:   {en, mr} filled into phrases with a {place} blank
 *  - top:     anything to show above the search box (a download card)
 */
const PhraseList = ({navigation, lang, dialect, cat, onCat, place, top}) => {
  const {t} = useTranslation();
  const [query, setQuery] = useState('');
  const [voiceIssue, setVoiceIssue] = useState(null);

  const values = useMemo(() => (place ? {place} : {}), [place]);
  const searching = query.trim().length > 0;
  const list = useMemo(() => {
    if (!searching) {return phrasesIn(cat);}
    // The traveller searches in their own language too, once lines are in.
    const theirs = cachedLines(lang);
    const found = new Set(searchPhrases(query, allPhrases()).map(p => p.id));
    const q = query.trim().toLowerCase();
    return allPhrases().filter(
      p => found.has(p.id) || String(theirs[p.text.en] || '').toLowerCase().includes(q),
    );
  }, [searching, query, cat, lang]);

  const play = useCallback(async line => {
    const status = await speak(line);
    setVoiceIssue(status.ok ? null : status.reason);
  }, []);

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

  const header = (
    <View style={s.body}>
      {top}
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
                onPress={() => onCat(c.code)}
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
    <FlatList
      data={list}
      keyExtractor={p => p.id}
      renderItem={({item}) => (
        <PhraseRow
          phrase={item}
          dialect={dialect}
          values={values}
          lang={lang}
          onPlay={play}
          onShow={open}
        />
      )}
      ListHeaderComponent={header}
      ListEmptyComponent={<Text style={s.empty}>{t('PHRASEBOOK.NO_RESULTS')}</Text>}
      contentContainerStyle={s.listEnd}
      keyboardShouldPersistTaps="handled"
      extraData={`${dialect}|${lang}`}
    />
  );
};

const s = StyleSheet.create(scaleFontSizes({
  body: {paddingHorizontal: 16, paddingTop: 16, gap: 14, paddingBottom: 4},
  listEnd: {paddingBottom: 32},
  voiceBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap',
    backgroundColor: C.noTint, borderRadius: 12, padding: 12,
  },
  voiceText: {flex: 1, minWidth: 180, fontSize: 13, color: C.noInk, lineHeight: 18},
  voiceBtn: {backgroundColor: C.noInk, borderRadius: 8, paddingHorizontal: 12, minHeight: 36, justifyContent: 'center'},
  voiceBtnText: {color: C.white, fontWeight: '700', fontSize: 13},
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
  cardText: {flex: 1, gap: 6},
  meaning: {fontSize: 15, color: C.textMid, lineHeight: 21},
  line: {fontSize: 20, fontWeight: '700', color: C.ink, lineHeight: 28},
  cardActions: {gap: 8},
  playBtn: {width: 44, height: 44, borderRadius: 22, backgroundColor: C.oceanTint, alignItems: 'center', justifyContent: 'center'},
  playBtnOff: {opacity: 0.45},
  showBtn: {
    width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: '#D9E3E5',
    alignItems: 'center', justifyContent: 'center',
  },
  empty: {textAlign: 'center', color: C.textLight, marginTop: 40, fontSize: 14, paddingHorizontal: 24},
}));

export default PhraseList;
