/**
 * The whole trip on one map: every day's places and lines together, each day
 * in its own colour, so the traveller sees how the week moves along the
 * coast. Lines follow the roads where a day's road is known (dashed where
 * there is none, as on the day map) and are straight and dashed otherwise.
 *
 * A pin opens a card naming the place and its day; the day chips open a day
 * on its own, where it can be rearranged and navigated.
 *
 * `roads` is keyed by day number and holds a road only for a day whose
 * stored road still fits its order; `loading` is true while days are still
 * being asked for.
 */
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import MapView, {Marker, Polyline} from 'react-native-maps';
import Ionicons from 'react-native-vector-icons/Ionicons';
import {useTranslation} from 'react-i18next';
import PropTypes from 'prop-types';
import GlobalText from '../Customs/Text';
import MapTypeToggle, {useMapType} from './MapTypeToggle';
import {
  cornersOf,
  keepToDistrict,
  regionFor,
  useDistrictZoom,
} from '../../Services/mapBounds';
import {shortName} from './PlaceMarker';
import {placeName} from './PlanEditor';
import {C} from '../Marketplace/theme';
import {formatClock} from '../../Services/CommonMethods';
import {dayColor, mapStops, roadPieces} from '../../Services/tripMap';

/** Height of a selected pin's name, and of the space balancing it above. */
const LABEL_H = 22;

const stopTime = (stop, t) => {
  const arrive = formatClock(stop?.arrive, t);
  if (stop?.stay) {
    return arrive ? t('TRIP.EDIT_CHECK_IN_AT', {time: arrive}) : null;
  }
  const depart = formatClock(stop?.depart, t);
  return [arrive, depart].filter(Boolean).join(' – ') || null;
};

// ── A place on the map ──────────────────────────────────────────────────────

const WholePin = ({point, selected, onPress}) => {
  const {i18n} = useTranslation();
  const [tracking, setTracking] = useState(true);

  // Redrawn only while tracking: on for a moment when the look changes, then
  // off, so a week of pins does not redraw every frame.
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
      anchor={{x: 0.5, y: 0.5}}
      zIndex={selected ? 3 : 1}
      onPress={e => {
        e.stopPropagation?.();
        onPress(point.key);
      }}>
      <View
        style={s.pinWrap}
        accessible
        accessibilityLabel={`${point.dayNumber}.${point.number} ${name}`}>
        {/* As tall as the name below it, so the marker's centre — its
            anchor — stays on the place when the name appears. */}
        {selected && <View style={s.pinSpacer} />}
        <View
          style={[s.pin, {backgroundColor: point.color}, selected && s.pinOn]}>
          {stay ? (
            <Ionicons name="bed" size={10} color={C.white} />
          ) : (
            <GlobalText text={String(point.number)} style={s.pinNum} />
          )}
        </View>
        {selected && (
          <GlobalText
            text={shortName(name)}
            style={[s.pinLabel, {borderColor: point.color}]}
          />
        )}
      </View>
    </Marker>
  );
};

WholePin.propTypes = {
  point: PropTypes.object.isRequired,
  selected: PropTypes.bool,
  onPress: PropTypes.func.isRequired,
};

// ── The map ─────────────────────────────────────────────────────────────────

const TripWholeMap = ({
  days,
  roads,
  loading,
  onOpenDay,
  onShowRoads,
  bottomOffset = 14,
}) => {
  const {t, i18n} = useTranslation();
  const mapRef = useRef(null);
  const [mapType, toggleMapType] = useMapType();
  const [minZoom, onMapLayout] = useDistrictZoom();
  const [ready, setReady] = useState(false);
  const [selectedKey, setSelectedKey] = useState(null);

  // Each day's places, numbered as its own cards number them.
  const perDay = useMemo(
    () =>
      days.map((day, index) => {
        const color = dayColor(day.day);
        const {points} = mapStops(day);
        return {
          index,
          dayNumber: day.day,
          color,
          points: points.map(p => ({
            ...p,
            key: `${day.day}:${p.key}`,
            dayNumber: day.day,
            dayIndex: index,
            color,
          })),
        };
      }),
    [days],
  );

  // What to draw for each day: its road in pieces, or straight between places.
  const lines = useMemo(
    () =>
      perDay.map(d => {
        const pieces = roadPieces(roads?.[d.dayNumber]);
        if (pieces.some(p => p.byRoad)) {
          return {...d, pieces};
        }
        const straight = d.points.map(({latitude, longitude}) => ({
          latitude,
          longitude,
        }));
        return {
          ...d,
          pieces:
            straight.length >= 2
              ? [{byRoad: false, coordinates: straight}]
              : [],
        };
      }),
    [perDay, roads],
  );

  const allPoints = useMemo(() => perDay.flatMap(d => d.points), [perDay]);
  const pointsKey = useMemo(
    () => allPoints.map(p => `${p.key}@${p.latitude},${p.longitude}`).join('|'),
    [allPoints],
  );

  // The corners of the box round every place and road: the same fit as
  // every point of a week of roads, without sending them all over the bridge.
  const fit = useCallback(
    animated => {
      const corners = cornersOf([
        ...allPoints,
        ...lines.flatMap(l => l.pieces.flatMap(p => p.coordinates)),
      ]);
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
        edgePadding: {top: 60, right: 40, bottom: 50, left: 40},
        animated,
      });
    },
    [allPoints, lines],
  );

  // Once the map is ready, when the places change, and once more when the
  // last road has come in — not as each one arrives, which would pull the
  // map from under a traveller already looking around. The first fit is not
  // animated: the map opened on the trip's box already.
  const fitRef = useRef(fit);
  fitRef.current = fit;
  const fitted = useRef(false);
  useEffect(() => {
    if (ready) {
      fitRef.current(fitted.current);
      fitted.current = true;
    }
  }, [ready, pointsKey, loading]);

  useEffect(() => {
    setSelectedKey(null);
  }, [pointsKey]);

  const selected = allPoints.find(p => p.key === selectedKey) || null;

  // The trip in numbers: kilometres by road over the days whose road is known.
  const mappable = lines.filter(l => l.points.length >= 2);
  const byRoad = mappable.filter(l => l.pieces.some(p => p.byRoad));
  const allByRoad =
    byRoad.length === mappable.length &&
    byRoad.every(l => l.pieces.every(p => p.byRoad));
  const km = byRoad.reduce(
    (sum, l) => sum + (Number(roads?.[l.dayNumber]?.distance_km) || 0),
    0,
  );

  // Days whose road is still unknown: with onShowRoads they are asked only
  // once the traveller taps "Show road routes" (TK-15).
  const offerRoads =
    !!onShowRoads &&
    !loading &&
    perDay.some(
      d => d.points.length >= 2 && roads?.[d.dayNumber] === undefined,
    );

  let summary = t('TRIP.WHOLE_STRAIGHT');
  if (loading) {
    summary = t('TRIP.WHOLE_DRAWING');
  } else if (km > 0) {
    summary = t(allByRoad ? 'TRIP.WHOLE_BY_ROAD' : 'TRIP.WHOLE_PART_ROAD', {
      km: Math.round(km),
    });
  }

  return (
    <View style={s.wrap}>
      <View style={s.mapWrap} onLayout={onMapLayout}>
        {/* Once the stored Map / Satellite choice is known (see useMapType). */}
        {mapType != null && (
          <MapView
            ref={mapRef}
            style={s.map}
            // On the whole trip's places, or on Sindhudurg when none has a
            // position.
            initialRegion={regionFor(allPoints)}
            minZoomLevel={minZoom}
            onMapReady={() => {
              keepToDistrict(mapRef.current);
              setReady(true);
            }}
            onPress={() => setSelectedKey(null)}
            moveOnMarkerPress={false}
            zoomEnabled
            zoomControlEnabled
            rotateEnabled={false}
            pitchEnabled={false}
            mapType={mapType}
            toolbarEnabled={false}>
            {/* Keyed by day and kind: a dashed line must never be reconciled
              into a road one (it keeps its dash pattern). */}
            {lines.flatMap(l =>
              l.pieces.map((piece, i) =>
                piece.byRoad ? (
                  <Polyline
                    key={`whole-road-${l.dayNumber}-${i}`}
                    coordinates={piece.coordinates}
                    strokeColor={l.color}
                    strokeWidth={4}
                    lineJoin="round"
                    lineCap="round"
                  />
                ) : (
                  <Polyline
                    key={`whole-straight-${l.dayNumber}-${i}`}
                    coordinates={piece.coordinates}
                    strokeColor={l.color}
                    strokeWidth={2.5}
                    lineDashPattern={[8, 7]}
                  />
                ),
              ),
            )}
            {allPoints.map(p => (
              <WholePin
                key={p.key}
                point={p}
                selected={p.key === selectedKey}
                onPress={setSelectedKey}
              />
            ))}
          </MapView>
        )}

        {allPoints.length > 0 && mapType != null && (
          <MapTypeToggle mapType={mapType} onToggle={toggleMapType} />
        )}

        {allPoints.length === 0 && (
          <View style={s.emptyNote} pointerEvents="none">
            <Ionicons name="location-outline" size={17} color={C.oceanMid} />
            <GlobalText text={t('TRIP.PLAN_MAP_NONE')} style={s.emptyNoteTxt} />
          </View>
        )}
      </View>

      {/* Under the map, not over it, so it hides none of the trip. */}
      <View style={[s.card, {marginBottom: bottomOffset}]}>
        {selected ? (
          <>
            <View style={s.cardHead}>
              <View style={[s.cardBadge, {backgroundColor: selected.color}]}>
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
                  text={t('TRIP.WHOLE_PIN', {
                    n: selected.dayNumber,
                    k: selected.number,
                  })}
                  style={[s.eyebrow, {color: selected.color}]}
                />
                <GlobalText
                  text={placeName(selected.stop?.site, i18n.language)}
                  style={s.cardName}
                  numberOfLines={2}
                />
                {!!stopTime(selected.stop, t) && (
                  <GlobalText
                    text={stopTime(selected.stop, t)}
                    style={s.cardMeta}
                  />
                )}
              </View>
            </View>
            <TouchableOpacity
              style={[s.mainBtn, {backgroundColor: selected.color}]}
              onPress={() => onOpenDay(selected.dayIndex)}
              accessibilityRole="button">
              <Ionicons name="calendar-outline" size={16} color={C.white} />
              <GlobalText
                text={t('TRIP.WHOLE_OPEN_DAY', {n: selected.dayNumber})}
                style={s.mainTxt}
              />
            </TouchableOpacity>
          </>
        ) : (
          <>
            <View style={s.cardSummary}>
              <GlobalText
                text={t('TRIP.WHOLE_TITLE', {count: days.length})}
                style={s.cardName}
              />
              <View style={s.summaryRow}>
                {loading && (
                  <ActivityIndicator size="small" color={C.oceanMid} />
                )}
                <GlobalText text={summary} style={s.cardMeta} />
              </View>
              {offerRoads && (
                <TouchableOpacity
                  style={s.roadBtn}
                  onPress={onShowRoads}
                  accessibilityRole="button">
                  <Ionicons
                    name="trail-sign-outline"
                    size={15}
                    color={C.oceanMid}
                  />
                  <GlobalText
                    text={t('TRIP.WHOLE_SHOW_ROADS')}
                    style={s.roadBtnTxt}
                  />
                </TouchableOpacity>
              )}
            </View>
            {/* A chip a day, in its colour: the map's key, and the way into
                each day. */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={s.chips}>
              {perDay.map(d => (
                <TouchableOpacity
                  key={d.dayNumber}
                  style={[s.chip, {borderColor: d.color}]}
                  onPress={() => onOpenDay(d.index)}
                  accessibilityRole="button"
                  accessibilityLabel={t('TRIP.WHOLE_OPEN_DAY', {
                    n: d.dayNumber,
                  })}>
                  <View style={[s.chipDot, {backgroundColor: d.color}]} />
                  <GlobalText
                    text={t('TRIP.DAY_N', {n: d.dayNumber})}
                    style={[s.chipTxt, {color: d.color}]}
                  />
                </TouchableOpacity>
              ))}
            </ScrollView>
          </>
        )}
      </View>
    </View>
  );
};

TripWholeMap.propTypes = {
  days: PropTypes.array.isRequired,
  roads: PropTypes.object,
  loading: PropTypes.bool,
  /** Shows "Show road routes" while some days' roads are unknown. */
  onShowRoads: PropTypes.func,
  onOpenDay: PropTypes.func.isRequired,
  bottomOffset: PropTypes.number,
};

const s = StyleSheet.create({
  wrap: {flex: 1, backgroundColor: C.cream},
  mapWrap: {flex: 1, backgroundColor: C.cream, overflow: 'hidden'},
  map: {flex: 1},

  pinWrap: {alignItems: 'center', gap: 3},
  pin: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: C.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinOn: {width: 28, height: 28, borderRadius: 14, borderWidth: 3},
  pinNum: {fontSize: 10.5, fontWeight: '800', color: C.white},
  pinSpacer: {height: LABEL_H},
  pinLabel: {
    height: LABEL_H,
    lineHeight: LABEL_H - 7,
    fontSize: 11,
    fontWeight: '700',
    color: C.textDark,
    backgroundColor: C.white,
    borderWidth: 1.5,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
    overflow: 'hidden',
  },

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
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardBadgeTxt: {fontSize: 14, fontWeight: '800', color: C.white},
  cardText: {flex: 1, minWidth: 0, gap: 3},
  // The same text straight in the card's column, where `flex: 1` would
  // give it no height at all.
  cardSummary: {gap: 3},
  eyebrow: {
    fontSize: 11.5,
    fontWeight: '800',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    textAlign: 'left',
  },
  cardName: {
    fontSize: 16,
    fontWeight: '800',
    color: C.textDark,
    textAlign: 'left',
  },
  cardMeta: {fontSize: 13, color: C.textMid, textAlign: 'left', flexShrink: 1},
  summaryRow: {flexDirection: 'row', alignItems: 'center', gap: 6},
  roadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    marginTop: 6,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: C.oceanMid,
  },
  roadBtnTxt: {fontSize: 13, fontWeight: '700', color: C.oceanMid},

  mainBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: 12,
  },
  mainTxt: {fontSize: 14.5, fontWeight: '700', color: C.white},

  chips: {gap: 8, paddingRight: 4},
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 11,
    borderRadius: 999,
    borderWidth: 1.5,
    backgroundColor: C.white,
  },
  chipDot: {width: 9, height: 9, borderRadius: 5},
  chipTxt: {fontSize: 13, fontWeight: '700'},
});

export default TripWholeMap;
