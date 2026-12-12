/**
 * One day of the plan on a map, shown in place of the day's cards when the
 * traveller switches the plan screen from List to Map.
 *
 * Each stop is a numbered pin — the same number as its card — joined in order
 * by the road the day takes, or by dashed straight lines when there is no
 * road route to give: none stored yet, no Routes key on the server (see
 * DayRoute on the backend), or the day has unsaved changes, whose order the
 * stored road no longer follows. Tapping a pin brings up that stop;
 * "Navigate Day N" hands the day to Google Maps for turn-by-turn driving.
 *
 * Nothing is fetched to draw the pins: they come with the plan. Only the road
 * line is asked for, once per saved day, and the map is usable before it
 * arrives.
 */
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  ActivityIndicator,
  Linking,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import MapView, {Marker, Polyline} from 'react-native-maps';
import Ionicons from 'react-native-vector-icons/Ionicons';
import {useTranslation} from 'react-i18next';
import PropTypes from 'prop-types';
import GlobalText from '../Customs/Text';
import {shortName} from './PlaceMarker';
import {placeName} from './PlanEditor';
import {C} from '../Marketplace/theme';
import {formatClock, navigateTo} from '../../Services/CommonMethods';
import {useDayRoad} from '../../Services/trip';
import {
  MAX_NAV_POINTS,
  decodePolyline,
  directionsUrl,
  formatDuration,
  mapStops,
  navigateUrl,
} from '../../Services/tripMap';

/** Sindhudurg, for the moment before the map has fitted the day. */
const DISTRICT = {
  latitude: 16.05,
  longitude: 73.55,
  latitudeDelta: 0.7,
  longitudeDelta: 0.7,
};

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

// ── The map ─────────────────────────────────────────────────────────────────

/**
 * `day` is in the plan's own shape ({day, stops, road?}), times as "HH:MM".
 * `allowRoad` is false while the day has unsaved changes: the stored road
 * follows the saved order, so the line is straight until the day is saved.
 */
// Defaults in the signature: React 19 ignores defaultProps on function
// components, which left the card unanchored at the top of the map.
const TripDayMap = ({
  day,
  tripId,
  allowRoad = true,
  navigation,
  bottomOffset = 14,
}) => {
  const {t, i18n} = useTranslation();
  const mapRef = useRef(null);
  const current = day || NO_STOPS;
  const dayNumber = current.day ?? 1;
  const [selectedKey, setSelectedKey] = useState(null);
  const [ready, setReady] = useState(false);

  const {points, missing} = useMemo(() => mapStops(current), [current]);
  const {road, asked, fetchRoad} = useDayRoad(
    allowRoad ? tripId : null,
    dayNumber,
    allowRoad ? current.road : undefined,
    navigation,
  );
  const canAsk = allowRoad && tripId != null && points.length >= 2;

  // Ask for the road once per saved day. Two places are the least a line
  // needs; a trip opened without its id (a sample) stays on straight lines.
  useEffect(() => {
    if (!asked && canAsk) {
      fetchRoad();
    }
  }, [asked, canAsk, fetchRoad]);

  const roadLine = useMemo(
    () => (allowRoad ? decodePolyline(road?.polyline) : []),
    [allowRoad, road],
  );
  const onRoad = roadLine.length >= 2;
  const straight = useMemo(
    () => points.map(({latitude, longitude}) => ({latitude, longitude})),
    [points],
  );

  // A pin from another day, or one a drag has renumbered, is not this one.
  useEffect(() => {
    setSelectedKey(null);
  }, [dayNumber, points]);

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
      edgePadding: {top: 50, right: 80, bottom: 220, left: 80},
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

  const selected = points.find(p => p.key === selectedKey) || null;

  const openStop = point => {
    const site = point.stop?.site || {};
    const isPlace = Number(site.id) > 0 && !site.custom;
    if (isPlace) {
      navigateTo(navigation, t('SCREEN.SITE_DETAIL'), {city: site});
    } else {
      navigateTo(navigation, t('SCREEN.STOP_DETAIL_TRIP'), {
        stop: point.stop,
        day: dayNumber,
      });
    }
  };

  let summary = t('TRIP.PLAN_MAP_STRAIGHT');
  if (!allowRoad) {
    summary = t('TRIP.PLAN_MAP_UNSAVED');
  } else if (onRoad) {
    summary = t('TRIP.PLAN_MAP_BY_ROAD', {
      km: road.distance_km,
      time: formatDuration(road.minutes, t),
    });
  }

  const stopTime = stop => {
    const arrive = formatClock(stop?.arrive, t);
    if (stop?.stay) {
      return arrive ? t('TRIP.EDIT_CHECK_IN_AT', {time: arrive}) : null;
    }
    const depart = formatClock(stop?.depart, t);
    return [arrive, depart].filter(Boolean).join(' – ') || null;
  };

  return (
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
            key={`road-${dayNumber}`}
            coordinates={roadLine}
            strokeColor={C.oceanMid}
            strokeWidth={5}
            lineJoin="round"
            lineCap="round"
          />
        ) : (
          straight.length >= 2 && (
            <Polyline
              key={`straight-${dayNumber}`}
              coordinates={straight}
              strokeColor={C.oceanMid}
              strokeWidth={3}
              lineDashPattern={[10, 8]}
            />
          )
        )}
        {points.map(p => (
          <StopPin
            key={`${dayNumber}-${p.key}-${p.number}`}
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

      <View style={[s.card, {bottom: bottomOffset}]}>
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
                    n: dayNumber,
                    count: (current.stops || []).length,
                  })}
                  style={s.cardName}
                />
                <View style={s.summaryRow}>
                  {!asked && canAsk && (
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
                  n: dayNumber,
                })}
                style={s.mainTxt}
              />
            </TouchableOpacity>
          </>
        )}
      </View>
    </View>
  );
};

TripDayMap.propTypes = {
  day: PropTypes.object,
  tripId: PropTypes.number,
  allowRoad: PropTypes.bool,
  navigation: PropTypes.object.isRequired,
  bottomOffset: PropTypes.number,
};

const s = StyleSheet.create({
  mapWrap: {flex: 1, backgroundColor: C.cream, overflow: 'hidden'},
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

export default TripDayMap;
