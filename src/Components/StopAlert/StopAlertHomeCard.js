/**
 * Stop alert (TK-34): the live ride card at the top of the home screen while
 * an alert runs, like a delivery tracker. "On the bus to Halwal Giran" (or,
 * for an alert set ahead, when the bus leaves), the minutes left, a progress
 * bar, the next stop, and Stop. Tapping it opens the route page. Nothing
 * shows when no alert runs.
 */
import React from 'react';
import {Image, StyleSheet, Text, TouchableOpacity, View} from 'react-native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import {useTranslation} from 'react-i18next';
import useStopAlert from '../../Services/stopAlert/useStopAlert';
import {stopStopAlert} from '../../Services/stopAlert/service';
import {clockText, isLaterDay, liveView, upcomingLine} from '../../Services/stopAlert/live';
import {navigateTo} from '../../Services/CommonMethods';
import {scaleFontSizes} from '../../Services/responsive';

// The home screen's own ocean palette: a light card that sits with the
// search bar and Get around, not a heavy coloured block.
// The MSRTC bus, as on the Bus timetable tile.
const BUS = require('../../Assets/Images/Bus1_png_high.png');

const C = {
  oceanDeep: '#0D3D4A',
  oceanMid: '#1B6B7B',
  oceanFoam: '#B8E4EA',
  oceanMist: '#EEF7F8',
  white: '#FFFFFF',
  textMid: '#44403C',
  textLight: '#78716C',
};

const StopAlertHomeCard = ({navigation}) => {
  const {t, i18n} = useTranslation();
  const alert = useStopAlert();
  const live = liveView(alert, t, i18n.language);
  if (!live) {
    return null;
  }
  const open = alert.route
    ? () => navigateTo(navigation, t('SCREEN.ROUTES_LIST'), {item: alert.route})
    : undefined;
  const next = live.upcoming[0];

  return (
    <TouchableOpacity
      style={s.card}
      activeOpacity={open ? 0.9 : 1}
      onPress={open}
      disabled={!open}
      accessibilityRole={open ? 'button' : undefined}
      accessibilityHint={open ? t('STOP_ALERT.HOME_OPEN_ROUTE') : undefined}
      accessibilityLiveRegion="polite">
      <View style={s.top}>
        <View style={s.icon}>
          <Image source={BUS} style={s.bus} resizeMode="contain" accessibilityIgnoresInvertColors />
        </View>
        <View style={s.heading}>
          {/* Two lines: "…leaves tomorrow at 6:00 AM" is cut before its time on a phone. */}
          <Text style={s.eyebrow} numberOfLines={2}>
            {live.riding
              ? t('STOP_ALERT.HOME_ON_BUS', {stop: live.stop})
              : t(isLaterDay(live.leavesAt) ? 'STOP_ALERT.HOME_BUS_AT_TOMORROW' : 'STOP_ALERT.HOME_BUS_AT', {
                  time: clockText(live.leavesAt, t),
                })}
          </Text>
          <Text style={s.title} numberOfLines={1}>
            {live.title}
          </Text>
        </View>
        <TouchableOpacity style={s.stop} onPress={stopStopAlert} activeOpacity={0.8} accessibilityRole="button">
          <Text style={s.stopText}>{t('STOP_ALERT.STOP')}</Text>
        </TouchableOpacity>
      </View>

      {live.percent != null && (
        <View style={s.track} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <View style={[s.fill, {width: `${Math.max(4, live.percent)}%`}]} />
        </View>
      )}

      <Text style={s.line} numberOfLines={2}>
        {live.line}
      </Text>
      {!!next && !next.getOff && (
        <View style={s.foot}>
          <Ionicons name="flag" size={12} color={C.oceanMid} />
          <Text style={s.footText} numberOfLines={1}>
            {upcomingLine(live.upcoming[live.upcoming.length - 1], t)}
          </Text>
          {!!open && <Ionicons name="chevron-forward" size={16} color={C.oceanMid} style={s.chev} />}
        </View>
      )}
    </TouchableOpacity>
  );
};

const s = StyleSheet.create(scaleFontSizes({
  card: {
    marginHorizontal: 16,
    marginTop: 14,
    padding: 14,
    borderRadius: 18,
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.oceanFoam,
    gap: 10,
  },
  top: {flexDirection: 'row', alignItems: 'center', gap: 10},
  icon: {width: 44, height: 44, borderRadius: 22, backgroundColor: C.oceanMist, alignItems: 'center', justifyContent: 'center'},
  bus: {width: 34, height: 34},
  heading: {flex: 1},
  eyebrow: {fontSize: 11.5, fontWeight: '700', color: C.oceanMid, letterSpacing: 0.3},
  title: {fontSize: 16, fontWeight: '800', color: C.oceanDeep, marginTop: 1},
  stop: {
    paddingHorizontal: 14,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: C.oceanMid,
    justifyContent: 'center',
  },
  stopText: {fontSize: 12.5, fontWeight: '800', color: C.oceanMid},
  track: {height: 6, borderRadius: 3, backgroundColor: C.oceanMist, overflow: 'hidden'},
  fill: {height: 6, borderRadius: 3, backgroundColor: C.oceanMid},
  line: {fontSize: 13, fontWeight: '600', color: C.textMid},
  foot: {flexDirection: 'row', alignItems: 'center', gap: 6},
  footText: {flex: 1, fontSize: 12, fontWeight: '600', color: C.textLight},
  chev: {marginLeft: 'auto'},
}));

export default StopAlertHomeCard;
