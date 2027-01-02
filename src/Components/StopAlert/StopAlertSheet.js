/**
 * Stop alert (TK-34): the sheet that starts it. Opened from a stop on the
 * route page, or from "Alert me" on the traveller's own ride. Says how the
 * alert works for this stop: by GPS, by GPS with an approximate position, or
 * by the timetable (a stop with no position, or an iPhone), and when the
 * timetable rings. What can't work is said before anything is asked, and
 * what goes wrong on Start is said here in the sheet (iOS has no toast).
 */
import React, {useEffect, useMemo, useState} from 'react';
import {
  ActivityIndicator,
  AppState,
  Linking,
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
import {
  exactAlarmsAllowed,
  openAlarmSettings,
  previewStopAlert,
  startStopAlert,
  stopStopAlert,
} from '../../Services/stopAlert/service';
import useStopAlert from '../../Services/stopAlert/useStopAlert';
import {canTrack, stopName} from '../../Services/stopAlert/engine';
import {clockText, isLaterDay} from '../../Services/stopAlert/live';
import {scaleFontSizes} from '../../Services/responsive';

const C = {
  ocean: '#0D3D4A',
  oceanMid: '#1B6B7B',
  oceanPale: '#E6F1F3',
  st: '#C42A2E',
  stPale: '#FBECEC',
  stInk: '#7A1A1D',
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

// What a settings page can fix: said again only if Start still finds it.
const FIXABLE = ['no_notifications', 'no_location', 'no_alarms', 'no_alarms_no_location'];

const StopAlertSheet = ({visible, route, stops, destIndex, boardIndex = null, onClose}) => {
  const {t, i18n} = useTranslation();
  const [busy, setBusy] = useState(false);
  // Why Start didn't start the alert, shown in the sheet.
  const [problem, setProblem] = useState(null);
  const [alarmsOff, setAlarmsOff] = useState(false);
  const stop = stops?.[destIndex];
  // This stop's alert already running: the sheet says so, with Stop, rather
  // than a second Start that would begin it again and ring it all again.
  const running = useStopAlert();
  const onHere = !!running && running.routeId === (route?.id ?? null) && running.destIndex === destIndex;
  // What the alert can do for this stop, worked out before anything is asked.
  const preview = useMemo(
    () => (visible && stop ? previewStopAlert({route, stops, destIndex, boardIndex}) : null),
    [visible, stop, route, stops, destIndex, boardIndex],
  );
  const byTime = !onHere && !!preview && !preview.gps && !preview.refusal;

  useEffect(() => {
    setProblem(null);
  }, [visible, destIndex]);

  // Android 12+: a timetable alert needs Alarms & reminders; say so before the tap.
  useEffect(() => {
    let live = true;
    const check = () => exactAlarmsAllowed().then(ok => live && setAlarmsOff(!ok));
    let sub = null;
    if (visible && byTime && Platform.OS === 'android') {
      check();
      // Back from the setting (its link here, or the phone's own): as it is now.
      sub = AppState.addEventListener('change', state => state === 'active' && check());
    } else {
      setAlarmsOff(false);
    }
    return () => {
      live = false;
      sub?.remove();
    };
  }, [visible, byTime]);

  // Back from a settings page the trouble note sent the traveller to: the note
  // goes, so it doesn't still say "Turn on" over a setting already on. Only
  // after the app was away: a permission dialog ending can also say 'active'.
  useEffect(() => {
    if (!visible || !FIXABLE.includes(problem)) {
      return undefined;
    }
    let away = false;
    const sub = AppState.addEventListener('change', state => {
      if (state === 'background') {
        away = true;
      } else if (state === 'active' && away) {
        setProblem(null);
      }
    });
    return () => sub.remove();
  }, [visible, problem]);

  if (!stop) {
    return null;
  }
  const name = stopName(stop, i18n.language);
  const positioned = canTrack(stop);
  const approx = !!preview?.gps && !!stop.site?.position?.approx;
  const at = ms => clockText(ms, t);

  let body = t('STOP_ALERT.SHEET_TIME');
  if (onHere) {
    body = t('STOP_ALERT.SHEET_ON', {stop: name});
  } else if (preview?.gps) {
    body = t('STOP_ALERT.SHEET_BODY', {stop: name});
  } else if (positioned) {
    body = t('STOP_ALERT.SHEET_TIME_PHONE');
  }
  const ringsAt =
    byTime && preview.ringAt
      ? t(isLaterDay(preview.ringAt) ? 'STOP_ALERT.RINGS_AT_TOMORROW' : 'STOP_ALERT.RINGS_AT', {
          time: at(preview.ringAt),
        })
      : null;

  const problems = {
    no_notifications: {text: t('STOP_ALERT.NO_NOTIFICATIONS'), fix: () => Linking.openSettings()},
    no_location: {text: t('STOP_ALERT.NO_LOCATION'), fix: () => Linking.openSettings()},
    no_alarms: {text: t('STOP_ALERT.NO_ALARMS'), fix: openAlarmSettings},
    no_alarms_no_location: {text: t('STOP_ALERT.NO_ALARMS_NO_LOCATION'), fix: openAlarmSettings},
    no_time: {text: t(positioned ? 'STOP_ALERT.NO_TIME_PHONE' : 'STOP_ALERT.NO_TIME')},
    time_gone: {text: t(positioned ? 'STOP_ALERT.TIME_GONE_PHONE' : 'STOP_ALERT.TIME_GONE')},
    failed: {text: t('STOP_ALERT.START_FAILED')},
  };
  const refusal = onHere
    ? null
    : preview?.refusal || (problem === 'no_time' || problem === 'time_gone' ? problem : null);
  const trouble = onHere ? null : problems[problem] || (refusal ? problems[refusal] : null);
  // Not once precise location was refused: it would go by the timetable then.
  const showGps = !onHere && !!preview?.gps && problem !== 'no_alarms_no_location';

  const start = async () => {
    setBusy(true);
    setProblem(null);
    try {
      const {result, ringAt} = await startStopAlert({route, stops, destIndex, boardIndex});
      let done = null;
      if (result === 'started') {
        done = t('STOP_ALERT.STARTED', {stop: name});
      } else if (result === 'time_no_location') {
        done = t('STOP_ALERT.STARTED_NO_LOCATION', {stop: name});
      } else if (result === 'time') {
        done = ringAt
          ? t(isLaterDay(ringAt) ? 'STOP_ALERT.STARTED_TIME_TOMORROW' : 'STOP_ALERT.STARTED_TIME_AT', {
              stop: name,
              time: at(ringAt),
            })
          : t('STOP_ALERT.STARTED_TIME', {stop: name});
      }
      if (done) {
        say(done);
        onClose();
      } else {
        setProblem(result || 'failed');
      }
    } catch (e) {
      setProblem('failed');
    } finally {
      setBusy(false);
    }
  };

  const stopHere = async () => {
    setBusy(true);
    try {
      await stopStopAlert();
    } finally {
      setBusy(false);
    }
    onClose();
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

          <Text style={s.body}>{body}</Text>
          {onHere && !!running.text?.body && (
            <View style={s.note}>
              <Ionicons name="bus-outline" size={16} color={C.amberInk} />
              <Text style={s.noteText}>{running.text.body}</Text>
            </View>
          )}
          {approx && !onHere && (
            <View style={s.note}>
              <Ionicons name="information-circle-outline" size={16} color={C.amberInk} />
              <Text style={s.noteText}>{t('STOP_ALERT.SHEET_APPROX')}</Text>
            </View>
          )}
          {!!ringsAt && (
            <View style={s.note}>
              <Ionicons name="alarm-outline" size={16} color={C.amberInk} />
              <Text style={s.noteText}>{ringsAt}</Text>
            </View>
          )}
          {alarmsOff && !trouble && (
            <View style={s.note}>
              <Ionicons name="information-circle-outline" size={16} color={C.amberInk} />
              <Text style={s.noteText}>{t('STOP_ALERT.SHEET_ALARMS')}</Text>
            </View>
          )}
          {!!trouble && (
            <View style={s.trouble} accessibilityLiveRegion="polite">
              <Ionicons name="alert-circle-outline" size={16} color={C.stInk} />
              <View style={s.troubleBody}>
                <Text style={s.troubleText}>{trouble.text}</Text>
                {!!trouble.fix && (
                  <TouchableOpacity onPress={trouble.fix} accessibilityRole="button" hitSlop={8}>
                    <Text style={s.fixText}>{t('STOP_ALERT.OPEN_SETTINGS')}</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
          )}
          {showGps && (
            <View style={s.privacy}>
              <Ionicons name="lock-closed-outline" size={14} color={C.textLight} />
              <Text style={s.privacyText}>{t('STOP_ALERT.SHEET_PRIVACY')}</Text>
            </View>
          )}
          {Platform.OS === 'android' && !refusal && !onHere && (
            <Text style={s.hint}>{t('STOP_ALERT.BATTERY_HINT')}</Text>
          )}

          <View style={s.buttons}>
            {onHere ? (
              <>
                <TouchableOpacity style={s.cancel} onPress={onClose} activeOpacity={0.8} accessibilityRole="button">
                  <Text style={s.cancelText}>{t('STOP_ALERT.OK')}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={s.start}
                  onPress={stopHere}
                  disabled={busy}
                  activeOpacity={0.85}
                  accessibilityRole="button">
                  {busy ? <ActivityIndicator color={C.white} /> : <Text style={s.startText}>{t('STOP_ALERT.STOP')}</Text>}
                </TouchableOpacity>
              </>
            ) : refusal ? (
              <TouchableOpacity style={s.start} onPress={onClose} activeOpacity={0.85} accessibilityRole="button">
                <Text style={s.startText}>{t('STOP_ALERT.OK')}</Text>
              </TouchableOpacity>
            ) : (
              <>
                <TouchableOpacity
                  style={s.cancel}
                  onPress={onClose}
                  activeOpacity={0.8}
                  accessibilityRole="button">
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
              </>
            )}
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
  trouble: {flexDirection: 'row', gap: 8, padding: 10, borderRadius: 12, backgroundColor: C.stPale},
  troubleBody: {flex: 1, gap: 6},
  troubleText: {fontSize: 13, lineHeight: 18, color: C.stInk},
  fixText: {fontSize: 13, fontWeight: '800', color: C.st},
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
