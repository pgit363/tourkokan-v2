/**
 * A day of the plan on the map.
 *
 * The plan screen says what happens in what order; this shows where. Each
 * stop is a numbered pin — the same number as its card in the plan — joined
 * in order by the road the day takes, or by straight lines when the server
 * has no road route to give (see DayRoute on the backend). Tapping a pin
 * brings up that stop; "Navigate" hands the whole day to Google Maps for
 * turn-by-turn driving, which is better at it than anything built here.
 *
 * Nothing is fetched to draw the pins: they come with the plan. Only the road
 * line is asked for, once per day, and the map is usable before it arrives.
 */
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  ActivityIndicator,
  Linking,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import {SystemBars} from 'react-native-edge-to-edge';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import MapView, {Marker, Polyline} from 'react-native-maps';
import Ionicons from 'react-native-vector-icons/Ionicons';
import {useTranslation} from 'react-i18next';
import PropTypes from 'prop-types';
import GlobalText from '../Components/Customs/Text';
import {shortName} from '../Components/Trip/PlaceMarker';
import {placeName} from '../Components/Trip/PlanEditor';
import {C} from '../Components/Marketplace/theme';
import {formatClock, navigateTo} from '../Services/CommonMethods';
import {useDayRoad} from '../Services/trip';
import {
  MAX_NAV_POINTS,
  decodePolyline,
  directionsUrl,
  formatDuration,
  mapStops,
  navigateUrl,
} from '../Services/tripMap';

/** Sindhudurg, for the moment before the map has fitted the day. */
const DISTRICT = {
  latitude: 16.05,
  longitude: 73.55,
  latitudeDelta: 0.7,
  longitudeDelta: 0.7,
};

/** Stable empties, so a missing day does not refit the map on every render. */
const NO_DAYS = [];
const NO_STOPS = {stops: []};

const open = url => {
  if (url) {
    Linking.openURL(url).catch(() => {});
  }
};

// ── A stop on the map ───────────────────────────────────────────────────────

const StopPin = ({point, selected, onPress}) => {
  const {i18n} = useTranslation();
  const [tracking, setTracking] = useState(true);

  // A custom marker view is redrawn only while tracking, so turn it on for a
  // moment whenever the pin's look changes, then off again: a dozen pins
  // redrawing every frame makes a map that will not pan.
  useEffect(() => {
    setTracking(true);
    const timer = setTimeout(() => setTracking(false), 500);
    return () => clearTimeout(timer);
  }, [selected, i18n.language]);

  const stay = !!point.stop?.stay;
  const name = placeName(point.stop?.site, i18n.language);

  return (
    <Marker
      coordinate={{latitude: point.latitude, longitude: point.longitude}}
      tracksViewChanges={tracking}
      anchor={{x: 0.5, y: 1}}
      zIndex={selected ? 2 : 1}
      onPress={e => {
        e.stopPropagation?.();
        onPress(point.key);
      }}>
      <View
        style={[s.pin, selected && s.pinOn]}
        accessible
        accessibilityLabel={`${point.number}. ${name}`}>
        <View
          style={[
            s.pinBadge,
            stay && s.pinBadgeStay,
            selected && s.pinBadgeOn,
          ]}>
          {stay ? (
            <Ionicons name="bed" size={11} color={C.white} />
          ) : (
            <GlobalText text={String(point.number)} style={s.pinNum} />
          )}
        </View>
        <GlobalText
          text={shortName(name)}
          style={[s.pinLabel, selected && s.pinLabelOn]}
        />
      </View>
      <View style={[s.pinTail, selected && s.pinTailOn]} />
    </Marker>
  );
};

StopPin.propTypes = {
  point: PropTypes.object.isRequired,
  selected: PropTypes.bool,
  onPress: PropTypes.func.isRequired,
};

// ── Screen ──────────────────────────────────────────────────────────────────

const TripMapScreen = ({navigation, route}) => {
  const {t, i18n} = useTranslation();
  const insets = useSafeAreaInsets();
  const mapRef = useRef(null);

  const days = route?.params?.days || NO_DAYS;
  const tripId = route?.params?.tripId ?? null;
  const title = route?.params?.title;
  const [day, setDay] = useState(() =>
    Math.min(
      Math.max(route?.params?.day ?? 0, 0),
      Math.max(days.length - 1, 0),
    ),
  );
  const [selectedKey, setSelectedKey] = useState(null);
  const [ready, setReady] = useState(false);

  const current = days[day] || NO_STOPS;
  const {points, missing} = useMemo(() => mapStops(current), [current]);
  const {road, asked, fetchRoad} = useDayRoad(
    tripId,
    current.day,
    current.road,
    navigation,
  );

  // Ask for the road once per day shown. Two places are the least a line
  // needs; a trip opened without its id (a sample) stays on straight lines.
  useEffect(() => {
    if (!asked && tripId != null && points.length >= 2) {
      fetchRoad();
    }
  }, [asked, tripId, points.length, fetchRoad]);

  const roadLine = useMemo(() => decodePolyline(road?.polyline), [road]);
  const onRoad = roadLine.length >= 2;
  const straight = useMemo(
    () => points.map(({latitude, longitude}) => ({latitude, longitude})),
    [points],
  );

  const fit = useCallback(() => {
    const coords = [...straight, ...roadLine];
    if (!mapRef.current || coords.length === 0) {
      return;
    }
    if (coords.length === 1) {
      mapRef.current.animateToRegion(
        {...coords[0], latitudeDelta: 0.04, longitudeDelta: 0.04},
        300,
      );
      return;
    }
    mapRef.current.fitToCoordinates(coords, {
      // Layout points on both platforms: react-native-maps scales them by
      // density itself on Android. The sides leave room for a pin's label,
      // which is centred on its point; the bottom keeps pins clear of the card.
      edgePadding: {top: 70, right: 80, bottom: 220, left: 80},
      animated: true,
    });
  }, [straight, roadLine]);

  // Again when the day changes or its road arrives: the road can run wider
  // than the stops it joins.
  useEffect(() => {
    if (ready) {
      fit();
    }
  }, [ready, fit]);

  const chooseDay = i => {
    setSelectedKey(null);
    setDay(i);
  };

  const selected = points.find(p => p.key === selectedKey) || null;

  const openStop = point => {
    const site = point.stop?.site || {};
    const isPlace = Number(site.id) > 0 && !site.custom;
    if (isPlace) {
      navigateTo(navigation, t('SCREEN.SITE_DETAIL'), {city: site});
    } else {
      navigateTo(navigation, t('SCREEN.STOP_DETAIL_TRIP'), {
        stop: point.stop,
        day: current.day,
      });
    }
  };

  const summary = onRoad
    ? t('TRIP.PLAN_MAP_BY_ROAD', {
        km: road.distance_km,
        time: formatDuration(road.minutes, t),
      })
    : t('TRIP.PLAN_MAP_STRAIGHT');

  const stopTime = stop => {
    const arrive = formatClock(stop?.arrive, t);
    if (stop?.stay) {
      return arrive ? t('TRIP.EDIT_CHECK_IN_AT', {time: arrive}) : null;
    }
    const depart = formatClock(stop?.depart, t);
    return [arrive, depart].filter(Boolean).join(' – ') || null;
  };

  return (
    <View style={s.screen}>
      <SystemBars style="light" />

      <View style={[s.header, {paddingTop: insets.top + 8}]}>
        <View style={s.headerTop}>
          <TouchableOpacity
            style={s.back}
            accessibilityRole="button"
            accessibilityLabel={t('TRIP.BACK')}
            onPress={() => navigation.goBack()}>
            <Ionicons name="chevron-back" size={20} color={C.white} />
          </TouchableOpacity>
          <View style={s.headerText}>
            <GlobalText text={t('TRIP.PLAN_MAP_TITLE')} style={s.headerTitle} />
            {!!title && (
              <GlobalText text={title} style={s.headerMeta} numberOfLines={1} />
            )}
          </View>
        </View>

        {days.length > 1 && (
          <View style={s.tabs}>
            {days.map((d, i) => (
              <TouchableOpacity
                key={d.day ?? i}
                accessibilityRole="tab"
                accessibilityState={{selected: i === day}}
                style={[s.tab, i === day && s.tabOn]}
                onPress={() => chooseDay(i)}>
                <GlobalText
                  text={t('TRIP.DAY_N', {n: d.day ?? i + 1})}
                  style={[s.tabTxt, i === day && s.tabTxtOn]}
                />
              </TouchableOpacity>
            ))}
          </View>
        )}
      </View>

      <View style={s.mapWrap}>
        <MapView
          ref={mapRef}
          style={s.map}
          initialRegion={
            points[0]
              ? {...straight[0], latitudeDelta: 0.2, longitudeDelta: 0.2}
              : DISTRICT
          }
          onMapReady={() => setReady(true)}
          onPress={() => setSelectedKey(null)}
          // Android pans to a tapped pin by default, which can slide the
          // day out of view and the pin under the card. The day stays put.
          moveOnMarkerPress={false}
          zoomEnabled
          zoomControlEnabled
          rotateEnabled={false}
          pitchEnabled={false}
          toolbarEnabled={false}>
          {/* Keyed apart: reconciled as one line, the road kept the straight
              line's dash pattern when the day switched to it. */}
          {onRoad ? (
            <Polyline
              key={`road-${day}`}
              coordinates={roadLine}
              strokeColor={C.oceanMid}
              strokeWidth={5}
              lineJoin="round"
              lineCap="round"
            />
          ) : (
            straight.length >= 2 && (
              <Polyline
                key={`straight-${day}`}
                coordinates={straight}
                strokeColor={C.oceanMid}
                strokeWidth={3}
                lineDashPattern={[10, 8]}
              />
            )
          )}
          {points.map(p => (
            <StopPin
              key={`${day}-${p.key}`}
              point={p}
              selected={p.key === selectedKey}
              onPress={setSelectedKey}
            />
          ))}
        </MapView>

        {points.length === 0 && (
          <View style={s.emptyNote} pointerEvents="none">
            <Ionicons name="location-outline" size={17} color={C.oceanMid} />
            <GlobalText text={t('TRIP.PLAN_MAP_NONE')} style={s.emptyNoteTxt} />
          </View>
        )}

        <View style={[s.card, {bottom: insets.bottom + 14}]}>
          {selected ? (
            <>
              <View style={s.cardHead}>
                <View
                  style={[s.cardBadge, selected.stop?.stay && s.cardBadgeStay]}>
                  {selected.stop?.stay ? (
                    <Ionicons name="bed" size={14} color={C.white} />
                  ) : (
                    <GlobalText
                      text={String(selected.number)}
                      style={s.cardBadgeTxt}
                    />
                  )}
                </View>
                <View style={s.cardText}>
                  <GlobalText
                    text={placeName(selected.stop?.site, i18n.language)}
                    style={s.cardName}
                    numberOfLines={2}
                  />
                  {!!stopTime(selected.stop) && (
                    <GlobalText
                      text={stopTime(selected.stop)}
                      style={s.cardMeta}
                    />
                  )}
                </View>
                <TouchableOpacity
                  onPress={() => setSelectedKey(null)}
                  hitSlop={{top: 10, bottom: 10, left: 10, right: 10}}
                  accessibilityRole="button"
                  accessibilityLabel={t('TRIP.EDIT_CLOSE')}>
                  <Ionicons name="close" size={18} color={C.textLight} />
                </TouchableOpacity>
              </View>
              <View style={s.cardActions}>
                <TouchableOpacity
                  style={s.ghostBtn}
                  accessibilityRole="button"
                  onPress={() => openStop(selected)}>
                  <Ionicons
                    name="information-circle-outline"
                    size={17}
                    color={C.oceanMid}
                  />
                  <GlobalText
                    text={t('TRIP.PLAN_MAP_DETAILS')}
                    style={s.ghostTxt}
                  />
                </TouchableOpacity>
                <TouchableOpacity
                  style={s.mainBtn}
                  accessibilityRole="button"
                  onPress={() => open(directionsUrl(selected))}>
                  <Ionicons name="navigate" size={16} color={C.white} />
                  <GlobalText
                    text={t('TRIP.PLAN_MAP_DIRECTIONS')}
                    style={s.mainTxt}
                  />
                </TouchableOpacity>
              </View>
            </>
          ) : (
            <>
              <View style={s.cardHead}>
                <View style={s.cardText}>
                  <GlobalText
                    text={t('TRIP.PLAN_MAP_DAY_PLACES', {
                      n: current.day ?? day + 1,
                      count: (current.stops || []).length,
                    })}
                    style={s.cardName}
                  />
                  <View style={s.summaryRow}>
                    {!asked && tripId != null && points.length >= 2 && (
                      <ActivityIndicator size="small" color={C.oceanMid} />
                    )}
                    <GlobalText text={summary} style={s.cardMeta} />
                  </View>
                  {missing > 0 && (
                    <GlobalText
                      text={t('TRIP.PLAN_MAP_MISSING', {count: missing})}
                      style={s.cardNote}
                    />
                  )}
                  {points.length > MAX_NAV_POINTS && (
                    <GlobalText
                      text={t('TRIP.PLAN_MAP_NAV_FIRST', {
                        count: MAX_NAV_POINTS,
                      })}
                      style={s.cardNote}
                    />
                  )}
                </View>
              </View>
              <TouchableOpacity
                style={[
                  s.mainBtn,
                  s.mainBtnWide,
                  points.length === 0 && s.btnOff,
                ]}
                accessibilityRole="button"
                disabled={points.length === 0}
                onPress={() => open(navigateUrl(points))}>
                <Ionicons name="navigate" size={17} color={C.white} />
                <GlobalText
                  text={t('TRIP.PLAN_MAP_NAVIGATE', {
                    n: current.day ?? day + 1,
                  })}
                  style={s.mainTxt}
                />
              </TouchableOpacity>
            </>
          )}
        </View>
      </View>
    </View>
  );
};

TripMapScreen.propTypes = {
  navigation: PropTypes.object.isRequired,
  route: PropTypes.object,
};

const s = StyleSheet.create({
  screen: {flex: 1, backgroundColor: C.oceanDeep},

  header: {
    backgroundColor: C.oceanDeep,
    paddingHorizontal: 16,
    paddingBottom: 10,
  },
  headerTop: {flexDirection: 'row', alignItems: 'center', gap: 10},
  back: {
    width: 38,
    height: 38,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  headerText: {flex: 1, minWidth: 0},
  headerTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: C.white,
    textAlign: 'left',
  },
  headerMeta: {fontSize: 11.5, color: C.oceanFoam, textAlign: 'left'},

  tabs: {flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 12},
  tab: {
    paddingVertical: 7,
    paddingHorizontal: 16,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  tabOn: {backgroundColor: C.cream},
  tabTxt: {fontSize: 13.5, fontWeight: '600', color: C.oceanFoam},
  tabTxtOn: {color: C.oceanDeep, fontWeight: '800'},

  mapWrap: {flex: 1, backgroundColor: C.cream},
  map: {flex: 1},

  pin: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 3,
    paddingLeft: 3,
    paddingRight: 9,
    borderRadius: 999,
    backgroundColor: C.white,
    borderWidth: 1.5,
    borderColor: C.oceanMid,
  },
  pinOn: {backgroundColor: C.sandPale, borderColor: C.sandMid},
  pinBadge: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: C.oceanMid,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinBadgeStay: {backgroundColor: C.forestMid},
  pinBadgeOn: {backgroundColor: C.sandMid},
  pinNum: {fontSize: 11, fontWeight: '800', color: C.white},
  pinLabel: {fontSize: 11, fontWeight: '700', color: C.oceanDeep},
  pinLabelOn: {color: C.textDark},
  pinTail: {
    alignSelf: 'center',
    width: 2,
    height: 7,
    backgroundColor: C.oceanMid,
  },
  pinTailOn: {backgroundColor: C.sandMid},

  emptyNote: {
    position: 'absolute',
    top: 14,
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 14,
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.line,
  },
  emptyNoteTxt: {flex: 1, fontSize: 13, color: C.textMid, textAlign: 'left'},

  card: {
    position: 'absolute',
    left: 14,
    right: 14,
    padding: 14,
    gap: 12,
    borderRadius: 18,
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.line,
  },
  cardHead: {flexDirection: 'row', alignItems: 'flex-start', gap: 10},
  cardBadge: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: C.oceanMid,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardBadgeStay: {backgroundColor: C.forestMid},
  cardBadgeTxt: {fontSize: 14, fontWeight: '800', color: C.white},
  cardText: {flex: 1, minWidth: 0, gap: 3},
  cardName: {
    fontSize: 16,
    fontWeight: '800',
    color: C.textDark,
    textAlign: 'left',
  },
  cardMeta: {fontSize: 13, color: C.textMid, textAlign: 'left', flexShrink: 1},
  cardNote: {fontSize: 12, color: C.textLight, textAlign: 'left'},
  summaryRow: {flexDirection: 'row', alignItems: 'center', gap: 6},

  cardActions: {flexDirection: 'row', gap: 10},
  mainBtn: {
    flex: 1,
    height: 46,
    borderRadius: 999,
    backgroundColor: C.oceanMid,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  mainBtnWide: {flex: 0},
  mainTxt: {fontSize: 14.5, fontWeight: '700', color: C.white},
  ghostBtn: {
    flex: 1,
    height: 46,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: C.line,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  ghostTxt: {fontSize: 14.5, fontWeight: '700', color: C.oceanMid},
  btnOff: {opacity: 0.45},
});

export default TripMapScreen;
