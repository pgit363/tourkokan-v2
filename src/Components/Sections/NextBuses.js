/**
 * NextBuses — "Next buses from <town>" on the home screen.
 *
 * The buses are the landing page's `routes`: the app sends its own date and
 * time with the landing request, and the server answers with the next routes
 * leaving the town picked in the header (or any taluka town, for all of
 * Sindhudurg), each with a `departure`. So the card asks nothing itself.
 *
 * The landing page can be shown from the device's copy, so a bus whose time
 * has already passed today is left out here. "Change" picks the town the same
 * way the header does. A row opens that route's stops; "Timetable" opens the
 * full bus search.
 */
import React, {useState} from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {useTranslation} from 'react-i18next';
import PropTypes from 'prop-types';
import STRING from '../../Services/Constants/STRINGS';
import {navigateTo} from '../../Services/CommonMethods';
import {formatDuration} from '../../Services/tripMap';

const LIMIT = 4;

const nameOf = (place, lang) =>
  (lang === 'mr' && place?.mr_name) || place?.name || '';

/**
 * Whether two place names are the same town: "Kudal", "Kudal St Depot".
 * A bus leaving Kudal "via Kudal" says nothing, so that via is not shown.
 */
const sameTown = (a, b) => {
  const norm = v => (v || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const x = norm(a);
  const y = norm(b);
  return !!x && !!y && (x === y || x.startsWith(`${y} `) || y.startsWith(`${x} `));
};

/** "HH:MM" on the phone's clock, comparable with a departure's `time`. */
const clock = () => {
  const now = new Date();
  const pad = n => String(n).padStart(2, '0');
  return `${pad(now.getHours())}:${pad(now.getMinutes())}`;
};

const NextBuses = ({
  navigation,
  routes,
  townName,
  towns,
  selectedCityId,
  onPickTown,
  ensureOnline,
}) => {
  const {t, i18n} = useTranslation();
  // The app draws under the navigation bar; the sheet's last row clears it.
  const insets = useSafeAreaInsets();
  const [picking, setPicking] = useState(false);
  const allOfSindhudurg = !selectedCityId;

  const now = clock();
  const rows = (routes || [])
    .filter(r => r?.departure && (r.departure.tomorrow || r.departure.time >= now))
    .slice(0, LIMIT);

  const pick = city => {
    setPicking(false);
    onPickTown(city);
  };

  const openTimetable = () =>
    ensureOnline(() => navigateTo(navigation, STRING.SCREEN.BUS_ROUTE_LIST));
  const openRoute = route =>
    ensureOnline(() =>
      navigateTo(navigation, t('SCREEN.ROUTES_LIST'), {item: route}),
    );

  return (
    <View style={s.wrap}>
      <View style={s.card}>
        <View style={s.head}>
          <View style={s.headRow}>
            <Text style={s.title} numberOfLines={1}>
              {t('HOME.NEXT_BUSES_FROM', {town: townName})}
            </Text>
            <TouchableOpacity
              onPress={openTimetable}
              hitSlop={{top: 10, bottom: 10, left: 10, right: 10}}
              accessibilityRole="button">
              <Text style={s.link}>{t('HOME.TIMETABLE')}</Text>
            </TouchableOpacity>
          </View>
          <TouchableOpacity
            style={s.chip}
            onPress={() => setPicking(true)}
            accessibilityRole="button"
            accessibilityLabel={t('HOME.CHANGE_TOWN')}>
            <Ionicons name="location-outline" size={15} color="#1B6B7B" />
            <Text style={s.chipText}>
              {t('HOME.FROM_TOWN_CHANGE', {town: townName})}
            </Text>
          </TouchableOpacity>
        </View>

        {rows.length === 0 ? (
          <View style={s.state}>
            <Text style={s.stateText}>
              {t('HOME.NO_BUSES', {town: townName})}
            </Text>
          </View>
        ) : (
          rows.map((route, i) => {
            const dep = route.departure;
            const to = nameOf(route.destination_place, i18n.language) || '—';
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
                key={`${route.id}-${dep.time}`}
                style={[s.row, i > 0 && s.rowLine]}
                onPress={() => openRoute(route)}
                accessibilityRole="button">
                <View style={s.timeBox}>
                  <Text style={s.time}>{dep.time}</Text>
                  {dep.tomorrow && (
                    <Text style={s.tomorrow}>{t('HOME.TOMORROW')}</Text>
                  )}
                </View>
                <View style={s.rowText}>
                  <Text style={s.to} numberOfLines={1}>
                    {allOfSindhudurg && dep.from
                      ? t('HOME.FROM_TO', {
                          from: nameOf(dep.from, i18n.language),
                          to,
                        })
                      : t('HOME.TO_PLACE', {place: to})}
                  </Text>
                  {!!meta && (
                    <Text style={s.meta} numberOfLines={1}>
                      {meta}
                    </Text>
                  )}
                </View>
                <Ionicons name="chevron-forward" size={18} color="#78716C" />
              </TouchableOpacity>
            );
          })
        )}
      </View>

      <Modal
        visible={picking}
        transparent
        animationType="fade"
        onRequestClose={() => setPicking(false)}>
        <Pressable style={s.backdrop} onPress={() => setPicking(false)}>
          <Pressable style={[s.sheet, {paddingBottom: 16 + insets.bottom}]}>
            <Text style={s.sheetTitle}>{t('HOME.PICK_TOWN')}</Text>
            <ScrollView>
              {towns.map(city => {
                const on = Number(city.id || 0) === Number(selectedCityId || 0);
                return (
                  <TouchableOpacity
                    key={city.id}
                    style={s.option}
                    onPress={() => pick(city)}
                    accessibilityRole="button"
                    accessibilityState={{selected: on}}>
                    <Text style={[s.optionText, on && s.optionOn]}>
                      {nameOf(city, i18n.language)}
                    </Text>
                    {on && (
                      <Ionicons name="checkmark" size={18} color="#1B6B7B" />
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
  /** The town picked in the header, or Sindhudurg. */
  townName: PropTypes.string.isRequired,
  /** The header's towns: Sindhudurg (id 0) and every taluka. */
  towns: PropTypes.array.isRequired,
  selectedCityId: PropTypes.number,
  /** Picks a town as the header does; the landing page reloads for it. */
  onPickTown: PropTypes.func.isRequired,
  ensureOnline: PropTypes.func.isRequired,
};

const s = StyleSheet.create({
  wrap: {paddingHorizontal: 20, marginTop: 26},
  card: {
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E4DED2',
    overflow: 'hidden',
  },
  head: {paddingTop: 16, paddingHorizontal: 16, paddingBottom: 8, gap: 10},
  headRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 12,
  },
  title: {flex: 1, fontSize: 19, fontWeight: '800', color: '#1C1917'},
  link: {fontSize: 14, fontWeight: '600', color: '#1B6B7B'},
  chip: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 36,
    paddingLeft: 10,
    paddingRight: 12,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E4DED2',
    backgroundColor: '#F4F1EA',
  },
  chipText: {fontSize: 13.5, fontWeight: '600', color: '#1C1917'},
  state: {
    minHeight: 64,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  stateText: {fontSize: 13.5, color: '#57534E', textAlign: 'center'},
  row: {
    minHeight: 64,
    paddingVertical: 10,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  rowLine: {borderTopWidth: 1, borderTopColor: '#EFEAE0'},
  timeBox: {width: 62},
  time: {
    fontSize: 20,
    fontWeight: '800',
    color: '#0D3D4A',
    fontVariant: ['tabular-nums'],
  },
  tomorrow: {fontSize: 11, fontWeight: '700', color: '#8A6A12'},
  rowText: {flex: 1, minWidth: 0, gap: 2},
  to: {fontSize: 15, fontWeight: '700', color: '#1C1917'},
  meta: {fontSize: 12.5, color: '#57534E'},
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.35)',
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '70%',
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingTop: 18,
  },
  sheetTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#1C1917',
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
  optionText: {fontSize: 16, color: '#1C1917'},
  optionOn: {fontWeight: '700', color: '#1B6B7B'},
});

export default NextBuses;
