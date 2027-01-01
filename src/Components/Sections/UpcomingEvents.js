/**
 * UpcomingEvents — "Upcoming events" on the home screen: the next few
 * approved events as date cards, in place of the old banner that only linked
 * to the Events list.
 *
 * It asks the same `v2/listEvents` (upcoming, soonest first) the Events tab
 * asks, again whenever Home reloads (`reloadKey`). With no upcoming events,
 * or in offline mode, it shows nothing: an empty row would only point at an
 * empty list, and the Events tab stays one tap away.
 */
import React, {useEffect, useState} from 'react';
import {ScrollView, StyleSheet, Text, TouchableOpacity, View} from 'react-native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import {useTranslation} from 'react-i18next';
import PropTypes from 'prop-types';
import {comnPost} from '../../Services/Api/CommonServices';
import STRING from '../../Services/Constants/STRINGS';
import {useResponsive} from '../../Services/responsive';
import {eventDateParts, eventPlace} from '../../Services/eventDates';

/** How many events the row asks for. */
export const HOME_EVENT_COUNT = 5;

const EventCard = ({item, lang, width, isTablet, onPress}) => {
  const date = eventDateParts(item, lang);
  const place = eventPlace(item, lang);
  const when = date ? date.span || `${date.day} ${date.month}` : '';
  return (
    <TouchableOpacity
      style={[s.card, {width}]}
      onPress={onPress}
      activeOpacity={0.85}
      accessibilityRole="button"
      accessibilityLabel={[item.title, when, place].filter(Boolean).join(', ')}>
      <View style={[s.date, isTablet && s.dateTablet]}>
        <Text style={[s.day, isTablet && s.dayTablet]}>{date?.day ?? ''}</Text>
        <Text style={s.month} numberOfLines={1}>{date?.month ?? ''}</Text>
      </View>
      <View style={s.body}>
        <Text style={[s.title, isTablet && s.titleTablet]} numberOfLines={2}>{item.title}</Text>
        {date?.span ? <Text style={s.span} numberOfLines={1}>{date.span}</Text> : null}
        {place ? (
          <View style={s.placeRow}>
            <Ionicons name="location-outline" size={13} color="#57534E" />
            <Text style={s.place} numberOfLines={1}>{place}</Text>
          </View>
        ) : null}
      </View>
    </TouchableOpacity>
  );
};

EventCard.propTypes = {
  item: PropTypes.object.isRequired,
  lang: PropTypes.string.isRequired,
  width: PropTypes.number.isRequired,
  isTablet: PropTypes.bool,
  onPress: PropTypes.func.isRequired,
};

const UpcomingEvents = ({navigation, reloadKey, offline, ensureOnline}) => {
  const {t, i18n} = useTranslation();
  const {isTablet} = useResponsive();
  const [events, setEvents] = useState([]);

  useEffect(() => {
    if (offline) {
      return undefined;
    }
    let live = true;
    comnPost('v2/listEvents', {per_page: HOME_EVENT_COUNT, page: 1, upcoming: true})
      .then(res => {
        const items = res?.data?.data?.data;
        if (live && Array.isArray(items)) {
          setEvents(items);
        }
      })
      // A failed call keeps what the row already shows.
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [reloadKey, offline]);

  if (offline || events.length === 0) {
    return null;
  }

  const open = action => (ensureOnline ? ensureOnline(action) : action());

  return (
    <View style={s.section}>
      <View style={s.head}>
        <Text style={s.heading}>{t('HOME.EVENTS_TITLE')}</Text>
        <TouchableOpacity
          onPress={() => open(() => navigation.navigate(STRING.SCREEN.EVENTS_LIST))}
          hitSlop={{top: 10, bottom: 10, left: 10, right: 10}}
          accessibilityRole="button">
          <Text style={s.link}>{t('HOME.SEE_ALL')}</Text>
        </TouchableOpacity>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.cards}>
        {events.map(item => (
          <EventCard
            key={item.id}
            item={item}
            lang={i18n.language}
            width={isTablet ? 300 : 260}
            isTablet={isTablet}
            onPress={() => open(() => navigation.navigate(STRING.SCREEN.EVENT_DETAIL, {event: item}))}
          />
        ))}
      </ScrollView>
    </View>
  );
};

UpcomingEvents.propTypes = {
  navigation: PropTypes.object.isRequired,
  /** Changes whenever Home reloads, so the row asks again. */
  reloadKey: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  /** The app is in offline mode: ask nothing, show nothing. */
  offline: PropTypes.bool,
  ensureOnline: PropTypes.func,
};

const s = StyleSheet.create({
  section: {marginTop: 26},
  head: {
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  heading: {fontSize: 19, fontWeight: '800', color: '#1C1917'},
  link: {fontSize: 14, fontWeight: '600', color: '#1B6B7B'},
  cards: {paddingHorizontal: 20, gap: 12},
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E7E2D8',
  },
  date: {
    width: 56,
    height: 60,
    borderRadius: 12,
    backgroundColor: '#F2C46B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateTablet: {width: 64, height: 68},
  day: {fontSize: 20, lineHeight: 24, fontWeight: '800', color: '#3A2A06'},
  dayTablet: {fontSize: 23, lineHeight: 27},
  month: {fontSize: 12, fontWeight: '700', color: '#3A2A06'},
  body: {flex: 1, gap: 3},
  title: {fontSize: 15, lineHeight: 20, fontWeight: '700', color: '#1C1917'},
  titleTablet: {fontSize: 16, lineHeight: 21},
  span: {fontSize: 12, fontWeight: '600', color: '#1B6B7B'},
  placeRow: {flexDirection: 'row', alignItems: 'center', gap: 3},
  place: {flex: 1, fontSize: 12, color: '#57534E'},
});

export default UpcomingEvents;
