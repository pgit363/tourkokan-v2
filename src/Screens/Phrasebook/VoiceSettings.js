import React, {useEffect, useState} from 'react';
import {View, Text, TouchableOpacity, StyleSheet, Modal, ScrollView} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import Ionicons from 'react-native-vector-icons/Ionicons';
import {useTranslation} from 'react-i18next';
import {scaleFontSizes} from '../../Services/responsive';
import {
  PITCHES,
  SPEEDS,
  getVoiceSettings,
  previewVoice,
  readerVoices,
  saveVoiceSettings,
  stopSpeaking,
} from '../../Services/phrasebook/speech';
import {C} from './theme';

// Read in every voice, so the sample is Marathi whatever the app language.
const SAMPLE = 'नमस्कार, मी कोकण बडी. मालवणची बस कुठे आहे?';

/**
 * Pick the voice that reads Marathi aloud, how fast, and how deep.
 * Only voices already on the phone are listed.
 */
const VoiceSettings = ({visible, onClose}) => {
  const {t} = useTranslation();
  const insets = useSafeAreaInsets();
  const [voices, setVoices] = useState([]);
  const [settings, setSettings] = useState(null);

  useEffect(() => {
    if (!visible) {return;}
    readerVoices().then(setVoices);
    getVoiceSettings().then(setSettings);
  }, [visible]);

  const update = patch => {
    const next = {...settings, ...patch};
    setSettings(next);
    saveVoiceSettings(patch);
    previewVoice(next, SAMPLE);
  };

  const close = () => {
    stopSpeaking();
    onClose();
  };

  let mr = 0;
  let hi = 0;
  const label = v =>
    v.marathi
      ? t('VOICE.MARATHI_VOICE', {n: ++mr})
      : t('VOICE.HINDI_VOICE', {n: ++hi});

  const option = (key, title, sub, on, onPress) => (
    <TouchableOpacity
      key={key}
      style={[s.row, on && s.rowOn]}
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{selected: on}}>
      <Ionicons name={on ? 'radio-button-on' : 'radio-button-off'} size={22} color={on ? C.oceanMid : C.textLight} />
      <View style={s.rowText}>
        <Text style={s.rowTitle}>{title}</Text>
        {!!sub && <Text style={s.rowSub}>{sub}</Text>}
      </View>
      <Ionicons name="play-circle-outline" size={26} color={C.oceanMid} />
    </TouchableOpacity>
  );

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
      <TouchableOpacity style={s.scrim} activeOpacity={1} onPress={close} />
      <View style={[s.sheet, {paddingBottom: insets.bottom + 12}]}>
        <View style={s.head}>
          <Text style={s.title}>{t('VOICE.TITLE')}</Text>
          <TouchableOpacity onPress={close} style={s.done} accessibilityRole="button">
            <Text style={s.doneText}>{t('VOICE.DONE')}</Text>
          </TouchableOpacity>
        </View>
        {settings && (
          <ScrollView contentContainerStyle={s.body}>
            <Text style={s.section}>{t('VOICE.SPEED')}</Text>
            <View style={s.chips}>
              {SPEEDS.map(x => {
                const on = settings.speed === x.key;
                return (
                  <TouchableOpacity
                    key={x.key}
                    style={[s.chip, on && s.chipOn]}
                    onPress={() => update({speed: x.key})}
                    accessibilityRole="radio"
                    accessibilityState={{selected: on}}>
                    <Text style={[s.chipText, on && s.chipTextOn]}>{t(`VOICE.SPEED_${x.key.toUpperCase()}`)}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={s.section}>{t('VOICE.TONE')}</Text>
            <View style={s.chips}>
              {PITCHES.map(x => {
                const on = settings.pitch === x.key;
                return (
                  <TouchableOpacity
                    key={x.key}
                    style={[s.chip, on && s.chipOn]}
                    onPress={() => update({pitch: x.key})}
                    accessibilityRole="radio"
                    accessibilityState={{selected: on}}>
                    <Text style={[s.chipText, on && s.chipTextOn]}>{t(`VOICE.TONE_${x.key.toUpperCase()}`)}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={s.section}>{t('VOICE.VOICES')}</Text>
            {voices.length === 0 ? (
              <Text style={s.note}>{t('VOICE.NONE')}</Text>
            ) : (
              <>
                {option('auto', t('VOICE.AUTO'), null, !settings.voice, () => update({voice: null}))}
                {voices.map(v =>
                  option(
                    v.id,
                    label(v),
                    [v.marathi ? null : t('VOICE.HINDI_NOTE'), v.network ? t('VOICE.NETWORK') : null, v.id]
                      .filter(Boolean)
                      .join(' · '),
                    settings.voice === v.id,
                    () => update({voice: v.id}),
                  ),
                )}
              </>
            )}
            <Text style={s.note}>{t('VOICE.NOTE')}</Text>
          </ScrollView>
        )}
      </View>
    </Modal>
  );
};

const s = StyleSheet.create(scaleFontSizes({
  scrim: {flex: 1, backgroundColor: 'rgba(0,0,0,0.35)'},
  sheet: {
    maxHeight: '80%', backgroundColor: C.white, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingTop: 12,
  },
  head: {flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingBottom: 4},
  title: {flex: 1, fontSize: 18, fontWeight: '700', color: C.ink},
  done: {minHeight: 44, minWidth: 64, alignItems: 'flex-end', justifyContent: 'center'},
  doneText: {fontSize: 15, fontWeight: '700', color: C.oceanMid},
  body: {paddingHorizontal: 20, paddingBottom: 12, gap: 10},
  section: {
    fontSize: 12, fontWeight: '600', letterSpacing: 0.8, color: C.textLight, textTransform: 'uppercase', marginTop: 8,
  },
  chips: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  chip: {
    minHeight: 40, paddingHorizontal: 16, borderRadius: 20, borderWidth: 1, borderColor: '#D9D3C7',
    backgroundColor: C.white, justifyContent: 'center',
  },
  chipOn: {backgroundColor: C.oceanMid, borderColor: C.oceanMid},
  chipText: {fontSize: 14, fontWeight: '500', color: C.textMid},
  chipTextOn: {color: C.white},
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingHorizontal: 12,
    borderRadius: 12, borderWidth: 1, borderColor: C.border,
  },
  rowOn: {borderColor: C.oceanMid, backgroundColor: C.oceanTint},
  rowText: {flex: 1},
  rowTitle: {fontSize: 15, fontWeight: '600', color: C.ink},
  rowSub: {fontSize: 12, color: C.textLight, marginTop: 2},
  note: {fontSize: 12, lineHeight: 18, color: C.textLight},
}));

export default VoiceSettings;
