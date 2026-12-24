/**
 * Stop alert (TK-34): the sheet that starts it. Opened from a stop on the
 * route page, or from "Alert me" on the traveller's own ride. Says how the
 * alert works for this stop: by GPS, by GPS with an approximate position, or
 * by the timetable when the stop has no position.
 */
import React, {useState} from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  ToastAndroid,
  TouchableOpacity,
  View,
} from 'react-native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import {useTranslation} from 'react-i18next';
import {startStopAlert} from '../../Services/stopAlert/service';
import {canTrack, stopName} from '../../Services/stopAlert/engine';
import {scaleFontSizes} from '../../Services/responsive';

const C = {
  ocean: '#0D3D4A',
  oceanMid: '#1B6B7B',
  oceanPale: '#E6F1F3',
  st: '#C42A2E',
  amberPale: '#FCF1DA',
  amberInk: '#7A5A0E',
  white: '#FFFFFF',
  textDark: '#1C1917',
  textMid: '#44403C',
  textLight: '#78716C',
};

const say = msg => {
  if (Platform.OS === 'android') {
    ToastAndroid.show(msg, ToastAndroid.LONG);
  }
};

const StopAlertSheet = ({visible, route, stops, destIndex, onClose}) => {
  const {t, i18n} = useTranslation();
  const [busy, setBusy] = useState(false);
  const stop = stops?.[destIndex];
  if (!stop) {
    return null;
  }
  const name = stopName(stop, i18n.language);
  const tracked = canTrack(stop);
  const approx = tracked && !!stop.site?.position?.approx;

  const start = async () => {
    setBusy(true);
    try {
      const result = await startStopAlert({route, stops, destIndex});
      const message = {
        started: t('STOP_ALERT.STARTED', {stop: name}),
        time: t('STOP_ALERT.STARTED_TIME', {stop: name}),
        no_notifications: t('STOP_ALERT.NO_NOTIFICATIONS'),
        no_location: t('STOP_ALERT.NO_LOCATION'),
        no_time: t('STOP_ALERT.NO_TIME'),
        time_gone: t('STOP_ALERT.TIME_GONE'),
      }[result];
      if (message) {
        say(message);
      }
      if (result === 'started' || result === 'time') {
        onClose();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={s.backdrop} onPress={onClose}>
        <Pressable style={s.sheet} onPress={() => {}}>
          <View style={s.grip} />
          <View style={s.titleRow}>
            <View style={s.icon}>
              <Ionicons name="notifications" size={20} color={C.white} />
            </View>
            <Text style={s.title} numberOfLines={2}>
              {t('STOP_ALERT.SHEET_TITLE', {stop: name})}
            </Text>
          </View>

          <Text style={s.body}>
            {tracked ? t('STOP_ALERT.SHEET_BODY', {stop: name}) : t('STOP_ALERT.SHEET_TIME')}
          </Text>
          {approx && (
            <View style={s.note}>
              <Ionicons name="information-circle-outline" size={16} color={C.amberInk} />
              <Text style={s.noteText}>{t('STOP_ALERT.SHEET_APPROX')}</Text>
            </View>
          )}
          {tracked && (
            <View style={s.privacy}>
              <Ionicons name="lock-closed-outline" size={14} color={C.textLight} />
              <Text style={s.privacyText}>{t('STOP_ALERT.SHEET_PRIVACY')}</Text>
            </View>
          )}
          <Text style={s.hint}>{t('STOP_ALERT.BATTERY_HINT')}</Text>

          <View style={s.buttons}>
            <TouchableOpacity style={s.cancel} onPress={onClose} activeOpacity={0.8} accessibilityRole="button">
              <Text style={s.cancelText}>{t('STOP_ALERT.CANCEL')}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={s.start}
              onPress={start}
              disabled={busy}
              activeOpacity={0.85}
              accessibilityRole="button">
              {busy ? (
                <ActivityIndicator color={C.white} />
              ) : (
                <Text style={s.startText}>{t('STOP_ALERT.START')}</Text>
              )}
            </TouchableOpacity>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
};

const s = StyleSheet.create(scaleFontSizes({
  backdrop: {flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end'},
  sheet: {
    backgroundColor: C.white,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 28,
    gap: 12,
  },
  grip: {alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: '#D6DDDF', marginBottom: 4},
  titleRow: {flexDirection: 'row', alignItems: 'center', gap: 12},
  icon: {width: 38, height: 38, borderRadius: 19, backgroundColor: C.st, alignItems: 'center', justifyContent: 'center'},
  title: {flex: 1, fontSize: 18, fontWeight: '800', color: C.ocean},
  body: {fontSize: 14.5, lineHeight: 21, color: C.textMid},
  note: {flexDirection: 'row', gap: 8, padding: 10, borderRadius: 12, backgroundColor: C.amberPale},
  noteText: {flex: 1, fontSize: 13, lineHeight: 18, color: C.amberInk},
  privacy: {flexDirection: 'row', alignItems: 'center', gap: 6},
  privacyText: {flex: 1, fontSize: 12, color: C.textLight},
  hint: {fontSize: 12, lineHeight: 17, color: C.textLight},
  buttons: {flexDirection: 'row', gap: 10, marginTop: 4},
  cancel: {
    flex: 1,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: '#D6DDDF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: {fontSize: 15, fontWeight: '700', color: C.textMid},
  start: {flex: 1.4, height: 48, borderRadius: 24, backgroundColor: C.st, alignItems: 'center', justifyContent: 'center'},
  startText: {fontSize: 15, fontWeight: '800', color: C.white},
}));

export default StopAlertSheet;
