/**
 * Stop alert (TK-34): the live strip on the route page while an alert runs.
 * "Alert on for Malvan · Between Kasal and Oros · 4 stops left · 9 km ·
 * about 15 min", with Stop alert. On another route's page it says an alert
 * runs elsewhere, so the traveller can stop it from here too.
 */
import React from 'react';
import {StyleSheet, Text, TouchableOpacity, View} from 'react-native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import {useTranslation} from 'react-i18next';
import {stopStopAlert} from '../../Services/stopAlert/service';
import {stopName} from '../../Services/stopAlert/engine';
import {scaleFontSizes} from '../../Services/responsive';

const C = {
  st: '#C42A2E',
  stPale: '#FBECEC',
  stInk: '#7A1A1D',
  textDark: '#1C1917',
  textMid: '#44403C',
  white: '#FFFFFF',
};

const StopAlertStrip = ({alert, routeId}) => {
  const {t, i18n} = useTranslation();
  if (!alert) {
    return null;
  }
  const lang = i18n.language;
  const dest = alert.stops[alert.destIndex];
  const name = stopName(dest, lang);
  const here = alert.routeId === routeId;
  const p = alert.progress;
  const between =
    here && p && alert.mode === 'gps'
      ? t('STOP_ALERT.LIVE_BETWEEN', {
          from: stopName(alert.stops[p.fromIndex], lang),
          to: stopName(alert.stops[p.toIndex], lang),
        })
      : null;

  return (
    <View style={s.card} accessibilityLiveRegion="polite">
      <View style={s.icon}>
        <Ionicons name="notifications" size={16} color={C.white} />
      </View>
      <View style={s.text}>
        {here ? (
          <>
            <Text style={s.title} numberOfLines={1}>
              {t('STOP_ALERT.LIVE_TITLE', {stop: name})}
            </Text>
            {!!between && (
              <Text style={s.line} numberOfLines={1}>
                {between}
              </Text>
            )}
            <Text style={s.line} numberOfLines={2}>
              {alert.text?.body || t('STOP_ALERT.LIVE_WAITING')}
            </Text>
          </>
        ) : (
          <Text style={s.line} numberOfLines={2}>
            {t('STOP_ALERT.LIVE_OTHER', {stop: name})}
          </Text>
        )}
      </View>
      <TouchableOpacity style={s.stop} onPress={stopStopAlert} activeOpacity={0.8} accessibilityRole="button">
        <Text style={s.stopText}>{t('STOP_ALERT.STOP')}</Text>
      </TouchableOpacity>
    </View>
  );
};

const s = StyleSheet.create(scaleFontSizes({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 16,
    marginTop: 12,
    padding: 12,
    borderRadius: 16,
    backgroundColor: C.stPale,
    borderWidth: 1,
    borderColor: 'rgba(196,42,46,0.25)',
  },
  icon: {width: 32, height: 32, borderRadius: 16, backgroundColor: C.st, alignItems: 'center', justifyContent: 'center'},
  text: {flex: 1, gap: 2},
  title: {fontSize: 14, fontWeight: '800', color: C.stInk},
  line: {fontSize: 12.5, fontWeight: '600', color: C.textMid},
  stop: {paddingHorizontal: 12, height: 34, borderRadius: 17, backgroundColor: C.st, justifyContent: 'center'},
  stopText: {fontSize: 12.5, fontWeight: '800', color: C.white},
}));

export default StopAlertStrip;
