/**
 * NextBuses — "Next buses from <town>" on the home screen, drawn as a bus
 * stand's departures board: amber times on a dark board, a countdown for each
 * bus, its type and where it goes.
 *
 * The buses are the landing page's `routes`: the app sends its own date and
 * time with the landing request, and the server answers with the next routes
 * leaving the town picked in the header (or every route by start time, for all
 * of Sindhudurg), each with a `departure`. So the card asks nothing itself.
 *
 * The board keeps time with the phone while Home is on screen: each minute
 * the countdowns move on and a bus that has left drops off. When listed buses
 * have left and the board is short, it asks Home for the landing page again
 * (`onStale`), no more than once in REFRESH_EVERY_MS. `fetchedAt` is when the
 * list was asked for, so a copy kept overnight does not show last night's
 * buses as today's.
 *
 * "Change" picks the town the same way the header does. A row opens that
 * route's stops; "Full timetable" opens the bus search.
 *
 * A place's page shows the same board for that place (getSite's `routes`):
 * there is no town to switch to, so it passes no `onPickTown` and "Change"
 * is left out.
 */
import React, {useEffect, useRef, useState} from 'react';
import {
  AppState,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import Ionicons from 'react-native-vector-icons/Ionicons';
import {useIsFocused} from '@react-navigation/native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {useTranslation} from 'react-i18next';
import PropTypes from 'prop-types';
import ClockText from '../Common/ClockText';
import STRING from '../../Services/Constants/STRINGS';
import {clockParts, navigateTo} from '../../Services/CommonMethods';
import {formatDuration} from '../../Services/tripMap';
import {
  busTypeColor,
  departureCountdown,
  placeName,
  sameTown,
} from '../../Services/busTime';
import {openWithTimetable} from '../../Services/Timetable/offlineTimetable';

const LIMIT = 4;
const REFRESH_EVERY_MS = 45000;

const B = {
  boardTop: '#0D3D4A',
  boardBottom: '#0B2B27',
  amber: '#F2B84B',
  amberSoft: 'rgba(242,184,75,0.16)',
  white: '#FFFFFF',
  muted: 'rgba(255,255,255,0.64)',
  faint: 'rgba(255,255,255,0.10)',
  glass: 'rgba(255,255,255,0.12)',
  ink: '#1C1917',
  teal: '#1B6B7B',
};

/**
 * The phone's clock, moving on at each minute while `active` (Home is on
 * screen) and when the app comes back to the foreground.
 */
const useMinuteClock = active => {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (!active) {
      return undefined;
    }
    const tick = () => setNow(new Date());
    tick();
    let every;
    const first = setTimeout(() => {
      tick();
      every = setInterval(tick, 60000);
    }, 60000 - (Date.now() % 60000) + 50);
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') {
        tick();
      }
    });
    return () => {
      clearTimeout(first);
      clearInterval(every);
      sub.remove();
    };
  }, [active]);
  return now;
};

/** "in 8 min", "Leaving now", "Tomorrow" for a departureCountdown. */
const countdownLabel = ({minutes, tomorrow}, t) => {
  if (tomorrow) {
    return t('HOME.TOMORROW');
  }
  if (minutes <= 1) {
    return t('HOME.LEAVING_NOW');
  }
  if (minutes < 60) {
    return t('HOME.IN_MIN', {m: minutes});
  }
  return minutes % 60
    ? t('HOME.IN_HM', {h: Math.floor(minutes / 60), m: minutes % 60})
    : t('HOME.IN_H', {h: minutes / 60});
};

const Departure = ({route, countdown, showFrom, compact, first, onPress}) => {
  const {t, i18n} = useTranslation();
  const dep = route.departure;
  const to = placeName(route.destination_place, i18n.language) || '—';
  const meta = [
    dep.via && !sameTown(dep.via, dep.from?.name)
      ? t('HOME.VIA', {place: dep.via})
      : null,
    formatDuration(dep.minutes, t),
    dep.distance_km != null
      ? t('HOME.KM', {km: Math.round(dep.distance_km)})
      : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <TouchableOpacity
      style={[s.row, !first && s.rowLine]}
      onPress={onPress}
      activeOpacity={0.7}
      accessibilityRole="button">
      <View style={[s.timeCol, compact && s.timeColCompact]}>
        <ClockText
          clock={clockParts(dep.time, t)}
          timeStyle={compact ? s.timeCompact : s.time}
          suffixStyle={s.suffix}
        />
        <View style={[s.countdown, countdown.tomorrow && s.countdownLater]}>
          <Text
            style={[s.countdownText, countdown.tomorrow && s.countdownLaterText]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.65}>
            {countdownLabel(countdown, t)}
          </Text>
        </View>
      </View>
      <View style={s.rowText}>
        {/* From → to, for all of Sindhudurg, may need a second line. */}
        <Text style={s.to} numberOfLines={showFrom ? 2 : 1}>
          {showFrom && dep.from
            ? t('HOME.FROM_TO', {from: placeName(dep.from, i18n.language), to})
            : to}
        </Text>
        {!!route.bus_type?.type && (
          <View style={s.typeLine}>
            <View
              style={[s.typeDot, {backgroundColor: busTypeColor(route.bus_type)}]}
            />
            <Text
              style={s.type}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}>
              {route.bus_type.type}
            </Text>
          </View>
        )}
        {!!meta && (
          <Text style={s.meta} numberOfLines={compact ? 2 : 1}>
            {meta}
          </Text>
        )}
      </View>
      <Ionicons name="chevron-forward" size={18} color={B.muted} />
    </TouchableOpacity>
  );
};

Departure.propTypes = {
  route: PropTypes.object.isRequired,
  countdown: PropTypes.shape({
    minutes: PropTypes.number,
    tomorrow: PropTypes.bool,
  }).isRequired,
  showFrom: PropTypes.bool,
  /** A phone narrower than 360dp: a slimmer time column, a wrapping detail line. */
  compact: PropTypes.bool,
  first: PropTypes.bool,
  onPress: PropTypes.func.isRequired,
};

const NextBuses = ({
  navigation,
  routes,
  fetchedAt,
  townName,
  towns,
  selectedCityId,
  onPickTown,
  onStale,
  ensureOnline,
  style,
}) => {
  const {t, i18n} = useTranslation();
  // The app draws under the navigation bar; the sheet's last row clears it.
  const insets = useSafeAreaInsets();
  const {width} = useWindowDimensions();
  const compact = width < 360;
  const focused = useIsFocused();
  const now = useMinuteClock(focused);
  const [picking, setPicking] = useState(false);
  const allOfSindhudurg = !selectedCityId;
  const canChange = !!onPickTown && (towns || []).length > 0;

  const departures = (routes || []).filter(r => r?.departure);
  const live = departures
    .map(route => ({
      route,
      countdown: departureCountdown(route.departure, fetchedAt, now),
    }))
    .filter(r => r.countdown);
  const rows = live.slice(0, LIMIT);
  // Buses that have left since the list was asked for.
  const gone = departures.length - live.length;

  // Listed buses have left and the board is short: ask for the next ones.
  const askedAt = useRef(0);
  useEffect(() => {
    if (!focused || !onStale || gone === 0 || live.length >= LIMIT) {
      return;
    }
    if (Date.now() - askedAt.current < REFRESH_EVERY_MS) {
      return;
    }
    askedAt.current = Date.now();
    onStale();
  }, [focused, onStale, gone, live.length, now]);

  const nowClock = clockParts(
    `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
    t,
  );

  const pick = city => {
    setPicking(false);
    onPickTown(city);
  };

  // With the timetable on the phone (TK-11), no connection is needed.
  const whenReady = openWithTimetable(ensureOnline);
  const openTimetable = () =>
    whenReady(() => navigateTo(navigation, STRING.SCREEN.BUS_ROUTE_LIST));
  const openRoute = route =>
    whenReady(() =>
      navigateTo(navigation, t('SCREEN.ROUTES_LIST'), {item: route}),
    );

  return (
    <View style={[s.wrap, style]}>
      <LinearGradient
        colors={[B.boardTop, B.boardBottom]}
        start={{x: 0, y: 0}}
        end={{x: 1, y: 1}}
        style={s.board}>
        <View style={s.head}>
          {/* The bus the home screen's timetable card has always carried. */}
          <Image
            source={require('../../Assets/Images/Bus1_png_high.png')}
            style={s.bus}
            resizeMode="contain"
          />
          <View style={s.headText}>
            <Text
              style={s.eyebrow}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}>
              {t('HOME.NEXT_BUSES')}
              {nowClock
                ? `  ·  ${t('HOME.NOW_AT', {time: `${nowClock.time} ${nowClock.suffix}`})}`
                : ''}
            </Text>
            <View style={s.titleRow}>
              <Text
                style={s.title}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.7}>
                {t('HOME.FROM_PLACE', {town: townName})}
              </Text>
              {canChange && (
                <TouchableOpacity
                  style={s.change}
                  onPress={() => setPicking(true)}
                  accessibilityRole="button"
                  accessibilityLabel={t('HOME.CHANGE_TOWN')}
                  hitSlop={{top: 8, bottom: 8, left: 8, right: 8}}>
                  {/* The pin goes on a narrow phone, to leave the town its room. */}
                  {!compact && (
                    <Ionicons name="location-outline" size={14} color={B.white} />
                  )}
                  <Text style={s.changeText}>{t('HOME.CHANGE')}</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        </View>

        {rows.length === 0 ? (
          <View style={s.empty}>
            <Ionicons name="time-outline" size={22} color={B.muted} />
            <Text style={s.emptyText}>
              {departures.length
                ? t('HOME.BUSES_STALE')
                : t('HOME.NO_BUSES', {town: townName})}
            </Text>
          </View>
        ) : (
          <View style={s.list}>
            {rows.map(({route, countdown}, i) => (
              <Departure
                key={`${route.id}-${route.departure.time}`}
                route={route}
                countdown={countdown}
                showFrom={allOfSindhudurg}
                compact={compact}
                first={i === 0}
                onPress={() => openRoute(route)}
              />
            ))}
          </View>
        )}

        <TouchableOpacity
          style={s.footer}
          onPress={openTimetable}
          activeOpacity={0.8}
          accessibilityRole="button">
          <Ionicons name="calendar-outline" size={16} color={B.amber} />
          <Text style={s.footerText}>{t('HOME.FULL_TIMETABLE')}</Text>
          <Ionicons name="arrow-forward" size={16} color={B.amber} />
        </TouchableOpacity>
      </LinearGradient>

      <Modal
        visible={canChange && picking}
        transparent
        animationType="fade"
        onRequestClose={() => setPicking(false)}>
        <Pressable style={s.backdrop} onPress={() => setPicking(false)}>
          <Pressable style={[s.sheet, {paddingBottom: 16 + insets.bottom}]}>
            <Text style={s.sheetTitle}>{t('HOME.PICK_TOWN')}</Text>
            <ScrollView>
              {(towns || []).map(city => {
                const on = Number(city.id || 0) === Number(selectedCityId || 0);
                return (
                  <TouchableOpacity
                    key={city.id}
                    style={s.option}
                    onPress={() => pick(city)}
                    accessibilityRole="button"
                    accessibilityState={{selected: on}}>
                    <Text style={[s.optionText, on && s.optionOn]}>
                      {placeName(city, i18n.language)}
                    </Text>
                    {on && (
                      <Ionicons name="checkmark" size={18} color={B.teal} />
                    )}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
};

NextBuses.propTypes = {
  navigation: PropTypes.object.isRequired,
  /** The landing page's `routes`; only those with a `departure` are shown. */
  routes: PropTypes.array,
  /** When that list was asked for, "YYYY-MM-DD HH:mm:ss" on the phone's clock. */
  fetchedAt: PropTypes.string,
  /** The town picked in the header, or Sindhudurg. */
  townName: PropTypes.string.isRequired,
  /** The header's towns: Sindhudurg (id 0) and every taluka. */
  towns: PropTypes.array,
  selectedCityId: PropTypes.number,
  /** Picks a town as the header does; the landing page reloads for it.
   *  Left out on a place's page, which has no "Change". */
  onPickTown: PropTypes.func,
  /** Asks Home for the landing page again: listed buses have left. */
  onStale: PropTypes.func,
  ensureOnline: PropTypes.func.isRequired,
  /** Replaces the home screen's outer spacing (a place's page uses its own). */
  style: PropTypes.oneOfType([PropTypes.object, PropTypes.array]),
};

const s = StyleSheet.create({
  wrap: {paddingHorizontal: 20, marginTop: 26},
  board: {borderRadius: 22, overflow: 'hidden', paddingTop: 16},
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  bus: {width: 50, height: 50, flexShrink: 0},
  headText: {flex: 1, minWidth: 0, gap: 3},
  eyebrow: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    color: B.amber,
  },
  // The town and its Change button share a line; the clock above has the
  // column's whole width.
  titleRow: {flexDirection: 'row', alignItems: 'center', gap: 8},
  title: {flex: 1, minWidth: 0, fontSize: 19, fontWeight: '800', color: B.white},
  change: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 32,
    paddingHorizontal: 12,
    borderRadius: 16,
    backgroundColor: B.glass,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  changeText: {fontSize: 13, fontWeight: '700', color: B.white},
  list: {
    marginHorizontal: 12,
    borderRadius: 16,
    backgroundColor: 'rgba(0,0,0,0.16)',
  },
  row: {
    minHeight: 72,
    paddingVertical: 12,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  rowLine: {borderTopWidth: 1, borderTopColor: B.faint},
  timeCol: {width: 84, gap: 5},
  timeColCompact: {width: 74},
  time: {
    fontSize: 22,
    fontWeight: '800',
    color: B.amber,
    fontVariant: ['tabular-nums'],
  },
  timeCompact: {
    fontSize: 19,
    fontWeight: '800',
    color: B.amber,
    fontVariant: ['tabular-nums'],
  },
  suffix: {fontSize: 11, fontWeight: '700', color: B.amber},
  countdown: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    paddingHorizontal: 7,
    height: 20,
    borderRadius: 10,
    backgroundColor: B.amberSoft,
    justifyContent: 'center',
  },
  countdownText: {fontSize: 11, fontWeight: '700', color: B.amber},
  countdownLater: {backgroundColor: B.glass},
  countdownLaterText: {color: B.muted},
  rowText: {flex: 1, minWidth: 0, gap: 3},
  to: {fontSize: 16, lineHeight: 21, fontWeight: '700', color: B.white},
  typeLine: {flexDirection: 'row', alignItems: 'center', gap: 6},
  typeDot: {width: 8, height: 8, borderRadius: 4},
  type: {
    flexShrink: 1,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
    color: B.muted,
  },
  meta: {fontSize: 12.5, color: B.muted},
  empty: {
    marginHorizontal: 12,
    borderRadius: 16,
    backgroundColor: 'rgba(0,0,0,0.16)',
    padding: 18,
    alignItems: 'center',
    gap: 6,
  },
  emptyText: {fontSize: 13.5, color: B.muted, textAlign: 'center'},
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 50,
    marginTop: 4,
  },
  footerText: {fontSize: 14, fontWeight: '700', color: B.amber},
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.35)',
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '70%',
    backgroundColor: B.white,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingTop: 18,
  },
  sheetTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: B.ink,
    paddingHorizontal: 20,
    marginBottom: 6,
  },
  option: {
    minHeight: 52,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  optionText: {fontSize: 16, color: B.ink},
  optionOn: {fontWeight: '700', color: B.teal},
});

export default NextBuses;
