/**
 * One day of the plan on a map, shown in place of the day's cards when the
 * traveller switches the plan screen from List to Map.
 *
 * Each stop is a numbered pin — the same number as its card — joined in order
 * by the road the day takes, or by dashed straight lines when there is no
 * road route to give: none stored yet, no Routes key on the server (see
 * DayRoute on the backend), or the day has unsaved changes, whose order the
 * stored road no longer follows. Tapping a pin brings up that stop.
 *
 * "Navigate Day N" navigates inside this same map: the traveller's live
 * position, the road from there to the next stop (asked of the server,
 * trip/navRoute — a straight line when it has none), how far and how long,
 * and the day stepped through stop by stop, noticing when they arrive.
 * Google Maps stays one tap away in that card for spoken directions.
 *
 * Nothing is fetched to draw the pins: they come with the plan. Only the road
 * line is asked for, once per saved day, and the map is usable before it
 * arrives.
 */
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  PermissionsAndroid,
  Platform,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import Geolocation from '@react-native-community/geolocation';
import * as LocationEnabler from 'react-native-android-location-enabler';
import MapView, {Marker, Polyline} from 'react-native-maps';
import Ionicons from 'react-native-vector-icons/Ionicons';
import {useTranslation} from 'react-i18next';
import PropTypes from 'prop-types';
import GlobalText from '../Customs/Text';
import MapTypeToggle, {useMapType} from './MapTypeToggle';
import {
  cornersOf,
  keepToDistrict,
  letMapRoam,
  regionFor,
  useDistrictZoom,
} from '../../Services/mapBounds';
import {shortName} from './PlaceMarker';
import {placeName} from './PlanEditor';
import {C} from '../Marketplace/theme';
import {formatClock, navigateTo} from '../../Services/CommonMethods';
import {useDayRoad, useNavRoute} from '../../Services/trip';
import {
  MAX_NAV_POINTS,
  arrivedAt,
  decodePolyline,
  directionsUrl,
  formatDuration,
  mapStops,
  metresBetween,
  navigateUrl,
  needsRoute,
  roadPieces,
} from '../../Services/tripMap';

const NO_STOPS = {stops: []};

/** Nearer than this to the next stop, the map follows the traveller. */
const FOLLOW_WITHIN_M = 3000;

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
  roadOnTap = false,
  straightNote,
  navigation,
  bottomOffset = 14,
  active = true,
}) => {
  const {t, i18n} = useTranslation();
  const mapRef = useRef(null);
  const [mapType, toggleMapType] = useMapType();
  const [minZoom, onMapLayout] = useDistrictZoom();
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
  // With roadOnTap the road is asked only once the traveller taps "Show road
  // route" (TK-15); a road the plan already stores is drawn straight away,
  // as it costs nothing.
  const [wanted, setWanted] = useState(false);
  useEffect(() => setWanted(false), [dayNumber]);
  const askNow = canAsk && (!roadOnTap || wanted);
  const offerRoad = canAsk && roadOnTap && !wanted && !asked;

  // Ask for the road once per saved day. Two places are the least a line
  // needs; a trip opened without its id (a sample) stays on straight lines.
  useEffect(() => {
    if (!asked && askNow) {
      fetchRoad();
    }
  }, [asked, askNow, fetchRoad]);

  // The road in pieces: one for a day driven end to end; roads and dashed
  // crossings for a day with an island fort in it.
  const pieces = useMemo(
    () => (allowRoad ? roadPieces(road) : []),
    [allowRoad, road],
  );
  const roadLine = useMemo(() => pieces.flatMap(p => p.coordinates), [pieces]);
  const onRoad = pieces.some(p => p.byRoad);
  const partByRoad = onRoad && pieces.some(p => !p.byRoad);
  const straight = useMemo(
    () => points.map(({latitude, longitude}) => ({latitude, longitude})),
    [points],
  );

  /**
   * What the day's pins are, as a string. The plan screen redraws for many
   * reasons and hands over a new day object each time; comparing this
   * instead of the object keeps the map from refitting (and dropping the
   * tapped pin) on every redraw, and does it only when the stops change.
   */
  const pointsKey = useMemo(
    () => points.map(p => `${p.key}@${p.latitude},${p.longitude}`).join('|'),
    [points],
  );
  const roadKey = onRoad ? String(road?.key ?? road?.polyline ?? '') : '';

  // A pin from another day, or one a drag has renumbered, is not this one.
  useEffect(() => {
    setSelectedKey(null);
  }, [dayNumber, pointsKey]);

  // The corners of the box round the stops and the road: the same fit as
  // every point of the road, without sending them all over the bridge.
  const fit = useCallback(
    animated => {
      const corners = cornersOf([...straight, ...roadLine]);
      if (!mapRef.current || corners.length === 0) {
        return;
      }
      if (corners.length === 1) {
        mapRef.current.animateToRegion(
          {...corners[0], latitudeDelta: 0.04, longitudeDelta: 0.04},
          animated ? 300 : 0,
        );
        return;
      }
      mapRef.current.fitToCoordinates(corners, {
        // Layout points on both platforms: react-native-maps scales them by
        // density itself on Android. The sides leave room for a pin's label,
        // which is centred on its point; the bottom keeps pins clear of the
        // card.
        edgePadding: {top: 60, right: 80, bottom: 60, left: 80},
        animated,
      });
    },
    [straight, roadLine],
  );

  // Again when the day changes or its road arrives: the road can run wider
  // than the stops it joins. Not while navigating — the camera is the
  // traveller's then. The first fit is not animated: the map opened on the
  // day's box already, and a glide only kept it from being used.
  const fitRef = useRef(fit);
  fitRef.current = fit;
  const fitted = useRef(false);
  useEffect(() => {
    if (ready) {
      fitRef.current(fitted.current);
      fitted.current = true;
    }
  }, [ready, pointsKey, roadKey]);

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

  // ── Navigating inside the map ────────────────────────────────────────────
  const [navigating, setNavigating] = useState(false);
  const [targetIndex, setTargetIndex] = useState(0);
  const [pos, setPos] = useState(null);
  /** The map keeps the traveller in view until they pan it themselves. */
  const [follow, setFollow] = useState(true);
  const watchId = useRef(null);
  const {nav, fetchNavRoute, endNav} = useNavRoute(tripId, navigation);

  const stopWatching = useCallback(() => {
    if (watchId.current != null) {
      Geolocation.clearWatch(watchId.current);
      watchId.current = null;
    }
  }, []);

  const endNavigation = useCallback(() => {
    stopWatching();
    setNavigating(false);
    setPos(null);
    endNav();
  }, [stopWatching, endNav]);

  // Leaving the map, or another day: the traveller is no longer navigating
  // this one, and the phone stops reporting where it is.
  useEffect(() => endNavigation, [endNavigation]);
  useEffect(() => {
    endNavigation();
  }, [dayNumber, endNavigation]);
  // Likewise when the plan screen shows its list in the map's place: it
  // keeps the map built underneath instead of unmounting it.
  useEffect(() => {
    if (!active) {
      endNavigation();
    }
  }, [active, endNavigation]);

  const offerGoogle = useCallback(() => {
    Alert.alert(t('TRIP.NAV_NO_LOCATION_TITLE'), t('TRIP.NAV_NO_LOCATION'), [
      {text: t('TRIP.NAV_CANCEL'), style: 'cancel'},
      {
        text: t('TRIP.NAV_OPEN_GOOGLE'),
        onPress: () => open(navigateUrl(points)),
      },
    ]);
  }, [points, t]);

  const startNavigation = useCallback(
    async (index = 0) => {
      if (points.length === 0) {
        return;
      }
      if (Platform.OS === 'android') {
        try {
          const granted = await PermissionsAndroid.request(
            PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
          );
          if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
            offerGoogle();
            return;
          }
          if (!(await LocationEnabler.isLocationEnabled())) {
            await LocationEnabler.promptForEnableLocationIfNeeded();
          }
        } catch (e) {
          offerGoogle();
          return;
        }
      } else {
        Geolocation.requestAuthorization?.();
      }

      stopWatching();
      setSelectedKey(null);
      setTargetIndex(Math.min(Math.max(index, 0), points.length - 1));
      setFollow(true);
      setNavigating(true);
      // A rough position first, from Wi-Fi or the cell network, so the
      // traveller sees where they are at once: on Android the precise watch
      // below asks the GPS alone, which can take minutes indoors or under a
      // roof. It never replaces a GPS fix that has already come in.
      Geolocation.getCurrentPosition(
        p =>
          setPos(
            prev =>
              prev ?? {
                latitude: p.coords.latitude,
                longitude: p.coords.longitude,
              },
          ),
        () => {},
        {enableHighAccuracy: false, maximumAge: 60000, timeout: 20000},
      );
      watchId.current = Geolocation.watchPosition(
        p =>
          setPos({
            latitude: p.coords.latitude,
            longitude: p.coords.longitude,
          }),
        () => {},
        // A fix every few seconds, and only for a real move: a car at the
        // lights should not redraw the route.
        {
          enableHighAccuracy: true,
          distanceFilter: 15,
          interval: 5000,
          fastestInterval: 3000,
        },
      );
    },
    [points, offerGoogle, stopWatching],
  );

  const target = navigating
    ? points[Math.min(targetIndex, points.length - 1)] || null
    : null;
  const targetKey = target ? `${dayNumber}:${target.key}` : null;
  const navRoad = nav && nav.targetKey === targetKey ? nav.road : null;
  const navLine = useMemo(() => decodePolyline(navRoad?.polyline), [navRoad]);
  const arrived = arrivedAt(pos, target);
  const isLastStop = navigating && targetIndex >= points.length - 1;

  // The road to the next stop: asked for a new stop, and again once the
  // traveller is well away from where it was asked (see needsRoute).
  useEffect(() => {
    if (!navigating || !pos || !target) {
      return;
    }
    if (needsRoute(nav, pos, targetKey, Date.now())) {
      fetchNavRoute(targetKey, target.stop?.site?.id, pos);
    }
  }, [navigating, pos, target, targetKey, nav, fetchNavRoute]);

  // Keep the traveller in view, unless they have moved the map themselves:
  // far from the next stop, both of them; close to it, follow the traveller.
  useEffect(() => {
    if (!navigating || !follow || !pos || !target || !mapRef.current) {
      return;
    }
    if (metresBetween(pos, target) > FOLLOW_WITHIN_M) {
      mapRef.current.fitToCoordinates(
        [pos, {latitude: target.latitude, longitude: target.longitude}],
        {
          edgePadding: {top: 70, right: 70, bottom: 70, left: 70},
          animated: true,
        },
      );
    } else {
      mapRef.current.animateCamera({center: pos, zoom: 16}, {duration: 600});
    }
  }, [navigating, follow, pos, target]);

  // The map stays on Sindhudurg, except while navigating: the traveller may
  // still be on the road into the district, and the map has to follow them.
  useEffect(() => {
    if (!ready) {
      return;
    }
    if (navigating) {
      letMapRoam(mapRef.current);
    } else {
      keepToDistrict(mapRef.current);
    }
  }, [ready, navigating]);

  const goTo = index => {
    setTargetIndex(Math.min(Math.max(index, 0), points.length - 1));
    setFollow(true);
  };

  let navMeta = t('TRIP.NAV_LOCATING');
  if (pos && target) {
    if (arrived) {
      navMeta = isLastStop ? t('TRIP.NAV_DAY_DONE') : '';
    } else if (navRoad) {
      navMeta = t('TRIP.NAV_BY_ROAD', {
        km: navRoad.distance_km,
        time: formatDuration(navRoad.minutes, t),
      });
    } else {
      navMeta = t('TRIP.NAV_STRAIGHT', {
        km: (metresBetween(pos, target) / 1000).toFixed(1),
      });
    }
  }

  let summary = t('TRIP.PLAN_MAP_STRAIGHT');
  if (offerRoad) {
    summary = t('OWN_TRIP.MAP_STRAIGHT');
  } else if (!allowRoad) {
    summary = straightNote || t('TRIP.PLAN_MAP_UNSAVED');
  } else if (onRoad) {
    summary = t(
      partByRoad ? 'TRIP.PLAN_MAP_PART_ROAD' : 'TRIP.PLAN_MAP_BY_ROAD',
      {
        km: road.distance_km,
        time: formatDuration(road.minutes, t),
      },
    );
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
    <View style={s.wrap}>
      <View style={s.mapWrap} onLayout={onMapLayout}>
        {/* Once the stored Map / Satellite choice is known (see useMapType). */}
        {mapType != null && (
          <MapView
            ref={mapRef}
            style={s.map}
            // On the day's stops, or on Sindhudurg when none has a position.
            initialRegion={regionFor(straight)}
            // Free while navigating: from the road into the district, the
            // traveller and the next stop may be far apart.
            minZoomLevel={navigating ? 3 : minZoom}
            onMapReady={() => {
              keepToDistrict(mapRef.current);
              setReady(true);
            }}
            onPress={() => setSelectedKey(null)}
            showsUserLocation={navigating}
            showsMyLocationButton={false}
            onPanDrag={() => navigating && setFollow(false)}
            // Android pans to a tapped pin by default, which can slide the
            // day out of view and the pin under the card. The day stays put.
            moveOnMarkerPress={false}
            zoomEnabled
            zoomControlEnabled
            rotateEnabled={false}
            pitchEnabled={false}
            mapType={mapType}
            toolbarEnabled={false}>
            {/* Keyed apart: reconciled as one line, the road kept the straight
              line's dash pattern when the day switched to it. */}
            {navigating ? (
              navLine.length >= 2 ? (
                <Polyline
                  key={`nav-road-${targetKey}`}
                  coordinates={navLine}
                  strokeColor={C.oceanMid}
                  strokeWidth={6}
                  lineJoin="round"
                  lineCap="round"
                />
              ) : (
                !!pos &&
                !!target && (
                  <Polyline
                    key={`nav-straight-${targetKey}`}
                    coordinates={[
                      pos,
                      {latitude: target.latitude, longitude: target.longitude},
                    ]}
                    strokeColor={C.oceanMid}
                    strokeWidth={3}
                    lineDashPattern={[10, 8]}
                  />
                )
              )
            ) : onRoad ? (
              // Kinds in the key too: a dashed piece must never be reconciled
              // into a road one (see above).
              pieces.map((piece, i) =>
                piece.byRoad ? (
                  <Polyline
                    key={`road-${dayNumber}-${i}`}
                    coordinates={piece.coordinates}
                    strokeColor={C.oceanMid}
                    strokeWidth={5}
                    lineJoin="round"
                    lineCap="round"
                  />
                ) : (
                  <Polyline
                    key={`crossing-${dayNumber}-${i}`}
                    coordinates={piece.coordinates}
                    strokeColor={C.oceanMid}
                    strokeWidth={3}
                    lineDashPattern={[10, 8]}
                  />
                ),
              )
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
            {points.map((p, i) => (
              <StopPin
                key={`${dayNumber}-${p.key}-${p.number}`}
                point={p}
                selected={navigating ? i === targetIndex : p.key === selectedKey}
                // While navigating, a tap makes that stop the next one.
                onPress={navigating ? () => goTo(i) : setSelectedKey}
              />
            ))}
          </MapView>
        )}

        {points.length > 0 && mapType != null && (
          <MapTypeToggle mapType={mapType} onToggle={toggleMapType} />
        )}

        {points.length === 0 && (
          <View style={s.emptyNote} pointerEvents="none">
            <Ionicons name="location-outline" size={17} color={C.oceanMid} />
            <GlobalText text={t('TRIP.PLAN_MAP_NONE')} style={s.emptyNoteTxt} />
          </View>
        )}

        {navigating && !follow && (
          <TouchableOpacity
            style={s.recenter}
            onPress={() => setFollow(true)}
            accessibilityRole="button"
            accessibilityLabel={t('TRIP.NAV_RECENTER')}>
            <Ionicons name="locate" size={20} color={C.oceanMid} />
          </TouchableOpacity>
        )}
      </View>

      {/* Under the map, not over it: the card used to cover the lower third
          of the map, pins and all. The map takes the height that is left. */}
      <View style={[s.card, {marginBottom: bottomOffset}]}>
        {navigating && target ? (
          <>
            <View style={s.cardHead}>
              <View style={[s.cardBadge, target.stop?.stay && s.cardBadgeStay]}>
                {target.stop?.stay ? (
                  <Ionicons name="bed" size={14} color={C.white} />
                ) : (
                  <GlobalText
                    text={String(target.number)}
                    style={s.cardBadgeTxt}
                  />
                )}
              </View>
              <View style={s.cardText}>
                <GlobalText
                  text={t('TRIP.NAV_STOP_OF', {
                    n: targetIndex + 1,
                    count: points.length,
                  })}
                  style={s.navEyebrow}
                />
                <GlobalText
                  text={t(arrived ? 'TRIP.NAV_ARRIVED' : 'TRIP.NAV_NEXT_TO', {
                    name: placeName(target.stop?.site, i18n.language),
                  })}
                  style={s.cardName}
                  numberOfLines={2}
                />
                {!!navMeta && (
                  <View style={s.summaryRow}>
                    {!pos && (
                      <ActivityIndicator size="small" color={C.oceanMid} />
                    )}
                    <GlobalText text={navMeta} style={s.cardMeta} />
                  </View>
                )}
              </View>
              <TouchableOpacity
                onPress={endNavigation}
                hitSlop={{top: 10, bottom: 10, left: 10, right: 10}}
                accessibilityRole="button"
                accessibilityLabel={t('TRIP.NAV_END')}>
                <Ionicons name="close" size={20} color={C.textLight} />
              </TouchableOpacity>
            </View>
            <View style={s.cardActions}>
              <TouchableOpacity
                style={[s.iconBtn, targetIndex === 0 && s.btnOff]}
                disabled={targetIndex === 0}
                onPress={() => goTo(targetIndex - 1)}
                accessibilityRole="button"
                accessibilityLabel={t('TRIP.NAV_PREV')}>
                <Ionicons name="chevron-back" size={20} color={C.oceanMid} />
              </TouchableOpacity>
              <TouchableOpacity
                style={s.ghostBtn}
                accessibilityRole="button"
                onPress={() => open(directionsUrl(target))}>
                <Ionicons name="logo-google" size={15} color={C.oceanMid} />
                <GlobalText text={t('TRIP.NAV_GOOGLE')} style={s.ghostTxt} />
              </TouchableOpacity>
              <TouchableOpacity
                style={[s.mainBtn, isLastStop && s.btnOff]}
                disabled={isLastStop}
                accessibilityRole="button"
                onPress={() => goTo(targetIndex + 1)}>
                <GlobalText text={t('TRIP.NAV_NEXT')} style={s.mainTxt} />
                <Ionicons name="chevron-forward" size={16} color={C.white} />
              </TouchableOpacity>
            </View>
          </>
        ) : selected ? (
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
                onPress={() =>
                  startNavigation(points.findIndex(p => p.key === selected.key))
                }>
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
                  {!asked && askNow && (
                    <ActivityIndicator size="small" color={C.oceanMid} />
                  )}
                  <GlobalText text={summary} style={s.cardMeta} />
                </View>
                {roadOnTap && points.length >= 2 && (
                  <View style={s.roadBtns}>
                    {offerRoad && (
                      <TouchableOpacity
                        style={s.roadBtn}
                        onPress={() => setWanted(true)}
                        accessibilityRole="button">
                        <Ionicons
                          name="trail-sign-outline"
                          size={15}
                          color={C.oceanMid}
                        />
                        <GlobalText
                          text={t('OWN_TRIP.SHOW_ROAD')}
                          style={s.roadBtnTxt}
                        />
                      </TouchableOpacity>
                    )}
                    {/* Directions for the whole day, from Google Maps. */}
                    <TouchableOpacity
                      style={s.roadBtn}
                      onPress={() => open(navigateUrl(points))}
                      accessibilityRole="button">
                      <Ionicons
                        name="map-outline"
                        size={15}
                        color={C.oceanMid}
                      />
                      <GlobalText
                        text={t('OWN_TRIP.OPEN_IN_MAPS')}
                        style={s.roadBtnTxt}
                      />
                    </TouchableOpacity>
                  </View>
                )}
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
              onPress={() => startNavigation(0)}>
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
  /** Ask for the road only when the traveller taps "Show road route". */
  roadOnTap: PropTypes.bool,
  /** What the card says while the road is held back, in place of "save". */
  straightNote: PropTypes.string,
  navigation: PropTypes.object.isRequired,
  bottomOffset: PropTypes.number,
  /** False while the map is kept built under a list: no navigating then. */
  active: PropTypes.bool,
};

const s = StyleSheet.create({
  wrap: {flex: 1, backgroundColor: C.cream},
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
    marginHorizontal: 14,
    marginTop: 10,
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
  roadBtns: {flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4},
  roadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: C.oceanMid,
  },
  roadBtnTxt: {fontSize: 13, fontWeight: '700', color: C.oceanMid},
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
  navEyebrow: {
    fontSize: 11,
    fontWeight: '800',
    color: C.oceanMid,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    textAlign: 'left',
  },
  iconBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 1,
    borderColor: C.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recenter: {
    position: 'absolute',
    right: 14,
    bottom: 14,
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default TripDayMap;
