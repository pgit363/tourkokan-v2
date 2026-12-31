import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Modal,
  FlatList,
  ActivityIndicator,
  Keyboard,
} from 'react-native';
import {KeyboardAwareScrollView} from 'react-native-keyboard-aware-scroll-view';
import {SystemBars} from 'react-native-edge-to-edge';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import Ionicons from 'react-native-vector-icons/Ionicons';
import {useTranslation} from 'react-i18next';
import STRING from '../../Services/Constants/STRINGS';
import {backPage, useGoBackHandler} from '../../Services/CommonMethods';
import {scaleFontSizes} from '../../Services/responsive';
import {LANGUAGES, MARATHI, languageByCode, languageName, speechLocale} from '../../Services/translator/languages';
import {
  downloadModels,
  missingModels,
  translate,
  translatorSupported,
} from '../../Services/translator/translate';
import {
  getTravellerLanguage,
  packDownloaded,
  saveTravellerLanguage,
} from '../../Services/translator/traveller';
import {
  askMicPermission,
  cancelListening,
  isListening,
  releaseListening,
  speechAvailable,
  startListening,
  stopListening,
} from '../../Services/translator/listen';
import {speak, speakIn, stopSpeaking} from '../../Services/phrasebook/speech';
import {allPhrases} from '../../Services/phrasebook/phrases';
import {getDialect, saveDialect} from '../../Services/phrasebook/history';
import PhraseList from './PhraseList';
import {C} from './theme';

/**
 * Kokan Budy, for travellers who don't know Marathi. Two tabs:
 *  - Translate (first): speak or type in your own language and get the
 *    Marathi, and the other person's Marathi reply back. On the phone with
 *    ML Kit; Malvani isn't offered because no translator knows it.
 *  - Ready phrases: checked phrases in Marathi or Malvani, each shown in the
 *    traveller's language. The only tab on iPhone, where nothing translates.
 * Params (optional): cat (opens Ready phrases on that category), place {en, mr}.
 */
const KokanBudyScreen = ({navigation, route}) => {
  const {t, i18n} = useTranslation();
  const ui = i18n.language === 'mr' ? 'mr' : 'en';
  const insets = useSafeAreaInsets();
  useGoBackHandler(navigation);

  const params = route?.params || {};
  const place = params.place || null;
  // "Ask Kokan Budy" on a bus or place page opens the phrases for it.
  const [tab, setTab] = useState(!translatorSupported || params.cat ? 'phrases' : 'translate');
  const [cat, setCat] = useState(params.cat || 'bus');
  const [dialect, setDialect] = useState('mr');
  const [theirs, setTheirs] = useState(null); // the visitor's language
  const [reply, setReply] = useState(false); // true: Marathi → their language
  const [input, setInput] = useState('');
  const [result, setResult] = useState(null); // {text, back, source}
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const [missing, setMissing] = useState([]);
  const [downloading, setDownloading] = useState(false);
  const [listening, setListening] = useState(false);
  const [picker, setPicker] = useState(false);
  const [keyboard, setKeyboard] = useState(false);
  const [retry, setRetry] = useState(0); // bumped to translate the same text again
  const inputRef = useRef(null);
  const seq = useRef(0);

  const from = reply ? MARATHI : theirs;
  const to = reply ? theirs : MARATHI;
  const name = code => languageName(code, ui);
  // What is on screen now, for work that finishes later (downloads, the mic).
  const latest = useRef({});
  latest.current = {theirs, from};

  // Stop listening and drop whatever is still on its way.
  const stopMic = useCallback(() => {
    if (isListening()) {cancelListening();}
    setListening(false);
  }, []);

  useEffect(() => {
    getTravellerLanguage().then(setTheirs);
    getDialect().then(setDialect);
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboard(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboard(false));
    // Another screen on top (a card, Recent): stop the mic here.
    const blur = navigation.addListener('blur', () => {
      stopMic();
      stopSpeaking();
    });
    return () => {
      show.remove();
      hide.remove();
      blur();
      stopSpeaking();
      releaseListening();
    };
  }, [navigation, stopMic]);

  useEffect(() => {
    if (theirs) {missingModels(theirs, MARATHI).then(setMissing);}
  }, [theirs]);

  const run = useCallback(
    async text => {
      const id = ++seq.current;
      if (!from || !String(text).trim()) {
        setResult(null);
        setBusy(false);
        return;
      }
      setBusy(true);
      const res = await translate(text, from, to);
      if (id !== seq.current) {return;}
      if (!res.ok) {
        setBusy(false);
        setResult(null);
        if (res.reason === 'model_missing') {
          setMissing([...new Set([from, to])].filter(c => c !== 'en'));
          setNotice({error: false, text: t('TRANSLATE.NEEDS_DOWNLOAD')});
        } else {
          setNotice({error: true, text: t('TRANSLATE.TRANSLATE_FAILED')});
        }
        return;
      }
      setNotice(null);
      setMissing(m => m.filter(c => c !== from && c !== to));
      // Back into the first language, so the visitor can see what it says.
      const back = await translate(res.text, to, from);
      if (id !== seq.current) {return;}
      setResult({text: res.text, back: back.ok ? back.text : '', source: String(text).trim()});
      setBusy(false);
    },
    [from, to, t],
  );

  useEffect(() => {
    if (!theirs) {return;}
    const h = setTimeout(() => run(input), 450);
    return () => clearTimeout(h);
  }, [input, run, theirs, retry]);

  const swap = () => {
    stopSpeaking();
    stopMic();
    seq.current++;
    setReply(r => !r);
    setInput('');
    setResult(null);
    setNotice(null);
  };

  const chooseLanguage = code => {
    setPicker(false);
    if (code === theirs) {return;}
    saveTravellerLanguage(code);
    stopMic();
    seq.current++;
    setTheirs(code);
    setInput('');
    setResult(null);
    setNotice(null);
  };

  const download = async () => {
    const forLang = theirs;
    setDownloading(true);
    setNotice(null);
    // Ready phrases need only the traveller's pack; translating needs both.
    const ok = await downloadModels(tab === 'phrases' ? missing.filter(c => c === forLang) : missing);
    if (ok) {packDownloaded(forLang);}
    setDownloading(false);
    // The person may have picked another language while it downloaded.
    const now = latest.current.theirs;
    setMissing(await missingModels(now, MARATHI));
    if (!ok && now === forLang) {
      setNotice({error: true, text: t('TRANSLATE.DOWNLOAD_FAILED')});
    } else if (ok) {
      setRetry(n => n + 1);
    }
  };

  // Named for the language the mic was started in, not today's.
  const micError = (reason, lang) =>
    ({
      no_match: t('TRANSLATE.NO_MATCH'),
      permission: t('TRANSLATE.MIC_DENIED'),
      network: t('TRANSLATE.MIC_NETWORK', {lang: name(lang)}),
      language: t('TRANSLATE.MIC_LANGUAGE', {lang: name(lang)}),
    }[reason] || t('TRANSLATE.MIC_FAILED'));

  const toggleMic = async () => {
    if (listening && isListening()) {
      // Keep what was heard: the final words still arrive.
      setListening(false);
      await stopListening();
      return;
    }
    Keyboard.dismiss();
    setNotice(null);
    const allowed = await askMicPermission({
      title: t('TRANSLATE.MIC_TITLE'),
      message: t('TRANSLATE.MIC_MESSAGE'),
      ok: t('TRANSLATE.OK'),
    });
    if (!allowed) {
      setNotice({error: true, text: t('TRANSLATE.MIC_DENIED')});
      return;
    }
    if (!(await speechAvailable())) {
      setNotice({error: true, text: t('TRANSLATE.MIC_UNAVAILABLE')});
      return;
    }
    stopSpeaking();
    seq.current++;
    setInput('');
    setResult(null);
    setListening(true);
    const lang = from;
    await startListening(speechLocale(lang), {
      onPartial: text => text && setInput(text),
      onFinal: text => {
        setListening(false);
        if (text) {setInput(text);}
      },
      onError: reason => {
        setListening(false);
        setNotice({error: true, text: micError(reason, lang)});
      },
    });
  };

  const play = async () => {
    if (!result?.text) {return;}
    const status = reply ? await speakIn(result.text, speechLocale(to)) : await speak(result.text);
    if (!status?.ok) {
      setNotice({error: true, text: t('TRANSLATE.VOICE_MISSING', {lang: name(to)})});
    }
  };

  const chooseTab = next => {
    if (next === tab) {return;}
    stopMic();
    stopSpeaking();
    Keyboard.dismiss();
    setTab(next);
  };

  const chooseDialect = d => {
    setDialect(d);
    saveDialect(d);
  };

  const show = () =>
    navigation.navigate(STRING.SCREEN.PHRASE_CARD, {
      kind: 'text',
      line: result.text,
      detail: result.source,
      lang: theirs,
    });

  const langSide = (code, tappable) => {
    const l = languageByCode(code);
    // "English · English" says nothing; show "Change" under it instead.
    const sub = name(code) !== l?.native ? name(code) : tappable ? t('TRANSLATE.CHANGE') : '';
    const body = (
      <>
        <Text style={s.langNative} numberOfLines={1}>{l?.native}</Text>
        {!!sub && (
          <View style={s.langSub}>
            <Text style={s.langUi} numberOfLines={1}>{sub}</Text>
            {tappable && <Ionicons name="chevron-down" size={14} color={C.headerSub} />}
          </View>
        )}
      </>
    );
    return tappable ? (
      <TouchableOpacity
        style={s.langSide}
        onPress={() => setPicker(true)}
        accessibilityRole="button"
        accessibilityLabel={t('TRANSLATE.CHOOSE_LANGUAGE')}>
        {body}
      </TouchableOpacity>
    ) : (
      <View style={s.langSide}>{body}</View>
    );
  };

  if (!theirs) {return <View style={s.root} />;}

  const phrasesTab = tab === 'phrases';
  // The traveller's pack is all Ready phrases need.
  const shownMissing = phrasesTab ? missing.filter(c => c === theirs) : missing;

  const downloadCard = shownMissing.length > 0 && (
    <View style={s.download}>
      <Ionicons name="cloud-download-outline" size={22} color={C.oceanDeep} />
      <View style={s.downloadText}>
        <Text style={s.downloadTitle}>{t('TRANSLATE.DOWNLOAD_TITLE')}</Text>
        <Text style={s.downloadBody}>
          {phrasesTab
            ? t('TRANSLATE.DOWNLOAD_PHRASES', {lang: name(theirs)})
            : t(shownMissing.length === 1 ? 'TRANSLATE.DOWNLOAD_BODY_ONE' : 'TRANSLATE.DOWNLOAD_BODY', {
                langs: shownMissing.map(name).join(', '),
              })}
        </Text>
        {downloading ? (
          <View style={s.downloadingRow}>
            <ActivityIndicator color={C.oceanMid} />
            <Text style={s.downloadBody}>{t('TRANSLATE.DOWNLOADING')}</Text>
          </View>
        ) : (
          <TouchableOpacity style={s.downloadBtn} onPress={download} accessibilityRole="button">
            <Text style={s.downloadBtnText}>{t('TRANSLATE.DOWNLOAD')}</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );

  const dialectSwitch = (
    <View style={[s.segment, translatorSupported && s.segmentHalf]} accessibilityRole="tablist">
      {['mr', 'mal'].map(d => {
        const on = d === dialect;
        return (
          <TouchableOpacity
            key={d}
            onPress={() => chooseDialect(d)}
            style={[s.segBtn, on && s.segBtnOn]}
            accessibilityRole="tab"
            accessibilityState={{selected: on}}>
            <Text style={[s.segText, on && s.segTextOn]} numberOfLines={1}>
              {/* Beside the language box there is room for one word each. */}
              {translatorSupported
                ? t(d === 'mr' ? 'PHRASEBOOK.DIALECT_MR_SHORT' : 'PHRASEBOOK.DIALECT_MAL_SHORT')
                : t(d === 'mr' ? 'PHRASEBOOK.DIALECT_MR' : 'PHRASEBOOK.DIALECT_MAL')}
            </Text>
          </TouchableOpacity>
        );
      })}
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
            <Text style={s.subtitle} numberOfLines={1}>
              {phrasesTab
                ? t('PHRASEBOOK.SUBTITLE', {count: allPhrases().length})
                : t('TRANSLATE.SUBTITLE', {from: name(from), to: name(to)})}
            </Text>
          </View>
          <TouchableOpacity
            style={s.iconBtn}
            onPress={() => navigation.navigate(STRING.SCREEN.PHRASE_HISTORY)}
            accessibilityRole="button"
            accessibilityLabel={t('PHRASEBOOK.RECENT')}>
            <Ionicons name="time-outline" size={20} color={C.white} />
          </TouchableOpacity>
        </View>
        {/* Nothing translates on iPhone yet (see react-native.config.js). */}
        {translatorSupported && (
          <View style={s.tabs} accessibilityRole="tablist">
            {[
              {key: 'translate', icon: 'mic-outline', label: t('PHRASEBOOK.TAB_TRANSLATE')},
              {key: 'phrases', icon: 'chatbubbles-outline', label: t('PHRASEBOOK.TAB_PHRASES')},
            ].map(x => {
              const on = x.key === tab;
              return (
                <TouchableOpacity
                  key={x.key}
                  onPress={() => chooseTab(x.key)}
                  style={[s.tabBtn, on && s.tabBtnOn]}
                  accessibilityRole="tab"
                  accessibilityState={{selected: on}}>
                  <Ionicons name={x.icon} size={17} color={on ? C.ink : C.white} />
                  <Text style={[s.tabText, on && s.tabTextOn]} numberOfLines={1}>{x.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        )}
        {phrasesTab ? (
          <View style={s.langBar}>
            {translatorSupported && langSide(theirs, true)}
            {translatorSupported && <Ionicons name="arrow-forward" size={18} color={C.headerSub} />}
            {dialectSwitch}
          </View>
        ) : (
          <View style={s.langBar}>
            {langSide(from, !reply)}
            <TouchableOpacity
              style={s.swapBtn}
              onPress={swap}
              accessibilityRole="button"
              accessibilityLabel={reply ? t('TRANSLATE.SWAP_BACK') : t('TRANSLATE.SWAP')}>
              <Ionicons name="swap-horizontal" size={22} color={C.ink} />
            </TouchableOpacity>
            {langSide(to, reply)}
          </View>
        )}
      </View>

      {phrasesTab ? (
        <PhraseList
          navigation={navigation}
          lang={theirs}
          dialect={dialect}
          cat={cat}
          onCat={setCat}
          place={place}
          top={downloadCard}
        />
      ) : (
        <>
          <KeyboardAwareScrollView
            contentContainerStyle={s.body}
            keyboardShouldPersistTaps="handled"
            enableOnAndroid
            extraScrollHeight={24}>
            {downloadCard}

            <View style={s.card}>
              <Text style={s.label}>
                {reply ? t('TRANSLATE.FROM_LABEL_BACK') : t('TRANSLATE.FROM_LABEL')}
              </Text>
              <View style={s.inputRow}>
                <TextInput
                  ref={inputRef}
                  value={input}
                  onChangeText={setInput}
                  onFocus={stopMic}
                  placeholder={t('TRANSLATE.PLACEHOLDER', {lang: name(from)})}
                  placeholderTextColor={C.textLight}
                  style={s.input}
                  multiline
                  textAlignVertical="top"
                  accessibilityLabel={t('TRANSLATE.PLACEHOLDER', {lang: name(from)})}
                />
                {!!input && (
                  <TouchableOpacity
                    onPress={() => setInput('')}
                    accessibilityRole="button"
                    accessibilityLabel={t('TRANSLATE.CLEAR')}>
                    <Ionicons name="close-circle" size={22} color={C.textLight} />
                  </TouchableOpacity>
                )}
              </View>
            </View>

            {(busy || result) && (
              <View style={[s.card, s.resultCard, busy && result && s.stale]}>
                <Text style={s.label}>{t('TRANSLATE.TO_LABEL', {lang: name(to)})}</Text>
                {busy && !result ? (
                  <ActivityIndicator color={C.oceanMid} style={s.spinner} />
                ) : (
                  <>
                    <Text style={s.resultText} selectable>{result.text}</Text>
                    {!!result.back && (
                      <Text style={s.back}>
                        {t('TRANSLATE.MEANS', {lang: name(from)})} {result.back}
                      </Text>
                    )}
                    <View style={s.actions}>
                      <TouchableOpacity style={s.playBtn} onPress={play} accessibilityRole="button">
                        <Ionicons name="volume-high" size={18} color={C.white} />
                        <Text style={s.playText}>{t('PHRASEBOOK.PLAY')}</Text>
                      </TouchableOpacity>
                      {!reply && (
                        <TouchableOpacity style={s.showBtn} onPress={show} accessibilityRole="button">
                          <Ionicons name="expand-outline" size={18} color={C.oceanDeep} />
                          <Text style={s.showText}>{t('PHRASEBOOK.SHOW')}</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  </>
                )}
              </View>
            )}

            {!!notice && (
              <View style={[s.notice, notice.error && s.noticeError]} accessibilityLiveRegion="polite">
                <Text style={[s.noticeText, notice.error && s.noticeErrorText]}>{notice.text}</Text>
              </View>
            )}

            <View style={s.warn}>
              <Ionicons name="information-circle-outline" size={18} color={C.textLight} />
              <Text style={s.warnText}>{t('TRANSLATE.WARN')}</Text>
            </View>
            <Text style={s.malvani}>{t('TRANSLATE.MALVANI_NOTE')}</Text>
          </KeyboardAwareScrollView>

          {!keyboard && (
            <View style={[s.bottomBar, {paddingBottom: insets.bottom + 12}]}>
              {listening && (
                <Text style={s.listening} accessibilityLiveRegion="polite">
                  {t('TRANSLATE.LISTENING', {lang: name(from)})}
                </Text>
              )}
              <View style={s.bottomRow}>
                <TouchableOpacity
                  style={s.sideBtn}
                  onPress={() => inputRef.current?.focus()}
                  accessibilityRole="button">
                  <Ionicons name="create-outline" size={22} color={C.oceanDeep} />
                  <Text style={s.sideText}>{t('TRANSLATE.TYPE')}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[s.mic, listening && s.micOn]}
                  onPress={toggleMic}
                  accessibilityRole="button"
                  accessibilityLabel={listening ? t('TRANSLATE.STOP') : t('TRANSLATE.SPEAK', {lang: name(from)})}>
                  <Ionicons name={listening ? 'stop' : 'mic'} size={34} color={listening ? C.white : C.ink} />
                </TouchableOpacity>
                <TouchableOpacity
                  style={s.sideBtn}
                  onPress={() => chooseTab('phrases')}
                  accessibilityRole="button">
                  <Ionicons name="chatbubbles-outline" size={22} color={C.oceanDeep} />
                  <Text style={s.sideText}>{t('TRANSLATE.PHRASES')}</Text>
                </TouchableOpacity>
              </View>
              {!listening && (
                <Text style={s.micHint}>{t('TRANSLATE.SPEAK', {lang: name(from)})}</Text>
              )}
            </View>
          )}
        </>
      )}

      <Modal visible={picker} transparent animationType="slide" onRequestClose={() => setPicker(false)}>
        <TouchableOpacity style={s.scrim} activeOpacity={1} onPress={() => setPicker(false)} />
        <View style={[s.sheet, {paddingBottom: insets.bottom + 12}]}>
          <Text style={s.sheetTitle}>{t('TRANSLATE.CHOOSE_LANGUAGE')}</Text>
          <FlatList
            data={LANGUAGES}
            keyExtractor={l => l.code}
            renderItem={({item}) => {
              const on = item.code === theirs;
              return (
                <TouchableOpacity
                  style={[s.option, on && s.optionOn]}
                  onPress={() => chooseLanguage(item.code)}
                  accessibilityRole="button"
                  accessibilityState={{selected: on}}>
                  <Text style={s.optionNative}>{item.native}</Text>
                  <Text style={s.optionUi}>{ui === 'mr' ? item.mr : item.en}</Text>
                  {on && <Ionicons name="checkmark" size={20} color={C.oceanMid} />}
                </TouchableOpacity>
              );
            }}
          />
        </View>
      </Modal>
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
  tabs: {flexDirection: 'row', backgroundColor: 'rgba(255,255,255,0.10)', borderRadius: 12, padding: 4, gap: 4},
  tabBtn: {
    flex: 1, height: 42, borderRadius: 9, flexDirection: 'row', gap: 6,
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8,
  },
  tabBtnOn: {backgroundColor: C.gold},
  tabText: {fontSize: 15, fontWeight: '600', color: C.white, flexShrink: 1},
  tabTextOn: {color: C.ink},
  segment: {flexDirection: 'row', backgroundColor: 'rgba(255,255,255,0.10)', borderRadius: 12, padding: 4, gap: 4, flex: 1},
  segmentHalf: {minHeight: 56, alignItems: 'stretch'},
  segBtn: {flex: 1, minHeight: 40, borderRadius: 9, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4},
  segBtnOn: {backgroundColor: 'rgba(255,255,255,0.92)'},
  segText: {fontSize: 14, fontWeight: '500', color: C.white},
  segTextOn: {color: C.ink, fontWeight: '700'},
  langBar: {flexDirection: 'row', alignItems: 'center', gap: 10},
  langSide: {
    flex: 1, minHeight: 56, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8,
    backgroundColor: 'rgba(255,255,255,0.10)', justifyContent: 'center',
  },
  langNative: {fontSize: 17, fontWeight: '700', color: C.white},
  langSub: {flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2},
  langUi: {fontSize: 12, color: C.headerSub, flexShrink: 1},
  swapBtn: {
    width: 44, height: 44, borderRadius: 22, backgroundColor: C.gold,
    alignItems: 'center', justifyContent: 'center',
  },
  body: {padding: 16, gap: 14, paddingBottom: 32},
  download: {
    flexDirection: 'row', gap: 12, backgroundColor: C.oceanTint, borderRadius: 14, padding: 14,
  },
  downloadText: {flex: 1, gap: 6},
  downloadTitle: {fontSize: 15, fontWeight: '700', color: C.oceanDeep},
  downloadBody: {fontSize: 13, lineHeight: 19, color: C.textMid},
  downloadingRow: {flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4},
  downloadBtn: {
    alignSelf: 'flex-start', backgroundColor: C.oceanDeep, borderRadius: 10,
    paddingHorizontal: 16, minHeight: 40, justifyContent: 'center', marginTop: 4,
  },
  downloadBtnText: {color: C.white, fontWeight: '700', fontSize: 14},
  card: {
    backgroundColor: C.white, borderWidth: 1, borderColor: C.border, borderRadius: 16, padding: 16, gap: 8,
  },
  resultCard: {borderColor: '#CFE0E3'},
  stale: {opacity: 0.55},
  label: {fontSize: 12, fontWeight: '600', letterSpacing: 0.8, color: C.textLight, textTransform: 'uppercase'},
  inputRow: {flexDirection: 'row', alignItems: 'flex-start', gap: 8},
  input: {flex: 1, minHeight: 72, fontSize: 18, lineHeight: 26, color: C.ink, padding: 0},
  spinner: {alignSelf: 'flex-start', marginVertical: 8},
  resultText: {fontSize: 26, fontWeight: '700', lineHeight: 36, color: C.ink},
  back: {fontSize: 13, color: C.textLight, lineHeight: 19},
  actions: {flexDirection: 'row', gap: 10, marginTop: 6},
  playBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: C.oceanDeep,
    borderRadius: 12, paddingHorizontal: 16, minHeight: 44,
  },
  playText: {color: C.white, fontWeight: '700', fontSize: 15},
  showBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: '#CFE0E3',
    borderRadius: 12, paddingHorizontal: 16, minHeight: 44,
  },
  showText: {color: C.oceanDeep, fontWeight: '700', fontSize: 15},
  notice: {backgroundColor: C.oceanTint, borderRadius: 12, padding: 12},
  noticeError: {backgroundColor: C.noTint},
  noticeText: {fontSize: 13, lineHeight: 19, color: C.oceanDeep},
  noticeErrorText: {color: C.noInk},
  warn: {flexDirection: 'row', gap: 8, alignItems: 'flex-start'},
  warnText: {flex: 1, fontSize: 12, lineHeight: 18, color: C.textLight},
  malvani: {fontSize: 12, lineHeight: 18, color: C.textLight, marginLeft: 26},
  bottomBar: {
    backgroundColor: C.white, borderTopWidth: 1, borderTopColor: C.border,
    paddingTop: 10, paddingHorizontal: 24, gap: 6,
  },
  bottomRow: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between'},
  sideBtn: {width: 72, minHeight: 52, alignItems: 'center', justifyContent: 'center', gap: 2},
  sideText: {fontSize: 12, color: C.oceanDeep, fontWeight: '500'},
  mic: {
    width: 76, height: 76, borderRadius: 38, backgroundColor: C.gold,
    alignItems: 'center', justifyContent: 'center', elevation: 3,
  },
  micOn: {backgroundColor: C.stRed},
  listening: {textAlign: 'center', fontSize: 14, fontWeight: '600', color: C.stRed},
  micHint: {textAlign: 'center', fontSize: 12, color: C.textLight},
  scrim: {flex: 1, backgroundColor: 'rgba(0,0,0,0.35)'},
  sheet: {
    maxHeight: '70%', backgroundColor: C.white, borderTopLeftRadius: 20, borderTopRightRadius: 20,
    paddingTop: 16,
  },
  sheetTitle: {fontSize: 17, fontWeight: '700', color: C.ink, paddingHorizontal: 20, paddingBottom: 8},
  option: {
    flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingHorizontal: 20,
  },
  optionOn: {backgroundColor: C.oceanTint},
  optionNative: {fontSize: 16, fontWeight: '600', color: C.ink},
  optionUi: {flex: 1, fontSize: 13, color: C.textLight},
}));

export default KokanBudyScreen;
