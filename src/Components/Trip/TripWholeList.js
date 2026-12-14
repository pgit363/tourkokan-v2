/**
 * The whole trip on one page: each day as a card of its places and times, in
 * the day's colour from the whole-trip map. A card opens that day, where its
 * places can be rearranged; this page only reads.
 *
 * `days` are in the plan's own shape ({day, theme, stops}) and already show
 * any unsaved changes; `roads` is keyed by day number and holds a road only
 * for a day whose stored road still fits its order.
 */
import React from 'react';
import {ScrollView, StyleSheet, TouchableOpacity, View} from 'react-native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import {useTranslation} from 'react-i18next';
import PropTypes from 'prop-types';
import GlobalText from '../Customs/Text';
import {placeName} from './PlanEditor';
import {C} from '../Marketplace/theme';
import {formatClock} from '../../Services/CommonMethods';
import {dayColor, formatDuration} from '../../Services/tripMap';

const stopTime = (stop, t) => {
  const arrive = formatClock(stop?.arrive, t);
  if (stop?.stay) {
    return arrive ? t('TRIP.EDIT_CHECK_IN_AT', {time: arrive}) : null;
  }
  const depart = formatClock(stop?.depart, t);
  return [arrive, depart].filter(Boolean).join(' – ') || null;
};

const DayCard = ({day, road, onOpen}) => {
  const {t, i18n} = useTranslation();
  const color = dayColor(day.day);
  const stops = day.stops || [];

  return (
    <TouchableOpacity
      style={s.card}
      onPress={onOpen}
      activeOpacity={0.85}
      accessibilityRole="button"
      accessibilityLabel={t('TRIP.WHOLE_OPEN_DAY', {n: day.day})}>
      <View style={[s.stripe, {backgroundColor: color}]} />
      <View style={s.cardBody}>
        <View style={s.head}>
          <View style={s.headText}>
            <GlobalText
              text={t('TRIP.DAY_N', {n: day.day})}
              style={[s.dayTitle, {color}]}
            />
            {!!day.theme && (
              <GlobalText text={day.theme} style={s.theme} numberOfLines={2} />
            )}
          </View>
          <GlobalText
            text={t('TRIP.STOPS_COUNT', {count: stops.length})}
            style={s.count}
          />
          <Ionicons name="chevron-forward" size={18} color={C.textLight} />
        </View>

        {stops.map((stop, i) => {
          const time = stopTime(stop, t);
          return (
            <View key={stop.key ?? `${stop.site?.id}-${i}`} style={s.row}>
              <View
                style={[
                  s.num,
                  {borderColor: color},
                  stop.stay && {backgroundColor: color},
                ]}>
                {stop.stay ? (
                  <Ionicons name="bed" size={11} color={C.white} />
                ) : (
                  <GlobalText
                    text={String(i + 1)}
                    style={[s.numTxt, {color}]}
                  />
                )}
              </View>
              <GlobalText
                text={placeName(stop.site, i18n.language)}
                style={s.name}
                numberOfLines={1}
              />
              {!!time && <GlobalText text={time} style={s.time} />}
            </View>
          );
        })}

        {!!road && road.distance_km != null && (
          <View style={s.roadRow}>
            <Ionicons name="car-outline" size={14} color={C.textLight} />
            <GlobalText
              text={t('TRIP.PLAN_MAP_BY_ROAD', {
                km: road.distance_km,
                time: formatDuration(road.minutes, t),
              })}
              style={s.roadTxt}
            />
          </View>
        )}
      </View>
    </TouchableOpacity>
  );
};

DayCard.propTypes = {
  day: PropTypes.object.isRequired,
  road: PropTypes.object,
  onOpen: PropTypes.func.isRequired,
};

const TripWholeList = ({days, roads, header, footer, onOpenDay}) => {
  const {t} = useTranslation();

  return (
    <ScrollView style={s.flex} contentContainerStyle={s.body}>
      {header}
      <View style={s.hint}>
        <Ionicons name="hand-left-outline" size={15} color={C.oceanMid} />
        <GlobalText text={t('TRIP.WHOLE_LIST_HINT')} style={s.hintTxt} />
      </View>
      {days.map((day, i) => (
        <DayCard
          key={day.day}
          day={day}
          road={roads?.[day.day] || null}
          onOpen={() => onOpenDay(i)}
        />
      ))}
      {footer}
    </ScrollView>
  );
};

TripWholeList.propTypes = {
  days: PropTypes.array.isRequired,
  roads: PropTypes.object,
  header: PropTypes.node,
  footer: PropTypes.node,
  onOpenDay: PropTypes.func.isRequired,
};

const s = StyleSheet.create({
  flex: {flex: 1},
  body: {padding: 16, paddingBottom: 8, gap: 12},
  hint: {flexDirection: 'row', alignItems: 'center', gap: 8},
  hintTxt: {flex: 1, fontSize: 12.5, color: C.textMid, textAlign: 'left'},

  card: {
    flexDirection: 'row',
    borderRadius: 16,
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.line,
    overflow: 'hidden',
  },
  stripe: {width: 5},
  cardBody: {flex: 1, padding: 14, gap: 9},
  head: {flexDirection: 'row', alignItems: 'center', gap: 8},
  headText: {flex: 1, minWidth: 0, gap: 2},
  dayTitle: {fontSize: 16, fontWeight: '800', textAlign: 'left'},
  theme: {fontSize: 12.5, color: C.textMid, textAlign: 'left'},
  count: {fontSize: 12, color: C.textLight},

  row: {flexDirection: 'row', alignItems: 'center', gap: 10},
  num: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.white,
  },
  numTxt: {fontSize: 11, fontWeight: '800'},
  name: {
    flex: 1,
    minWidth: 0,
    fontSize: 14,
    fontWeight: '600',
    color: C.textDark,
    textAlign: 'left',
  },
  time: {
    fontSize: 12.5,
    color: C.textMid,
    fontVariant: ['tabular-nums'],
  },

  roadRow: {flexDirection: 'row', alignItems: 'center', gap: 6, paddingTop: 2},
  roadTxt: {fontSize: 12.5, color: C.textLight, textAlign: 'left'},
});

export default TripWholeList;
