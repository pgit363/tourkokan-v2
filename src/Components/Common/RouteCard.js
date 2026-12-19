/**
 * RouteCard — one bus route at a glance. The same card on the Bus routes
 * list, in a bus search and at the top of the route's own page:
 *
 *   ██ ORDINARY EXPRESS ████████████ TOMORROW ██   (the bus type's colour)
 *   [bus]  12:20 AM  ●────🚌────○  2:13 AM
 *          Kankavli            Sawantwadi
 *   ─────────────────────────────────────
 *   Distance      Stops        Duration
 *
 * The bus picture keeps the size and place it always had; the type, the two
 * times and the two places sit beside it. A time never wraps: it stays on one
 * line and shrinks to fit (ClockText). Where the row is short of room — a
 * phone narrower than 360dp, or a large system font — the card goes compact:
 * smaller times, a plain line between them, no icons on the three figures.
 *
 * With `stops` (the route's own page) the times are the first and last
 * stops'; without, the route row's (see routeSpan). With `onPress` the card
 * is a button and hands back its route.
 */
import React from 'react';
import {
  Image,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import {useTranslation} from 'react-i18next';
import PropTypes from 'prop-types';
import ClockText from './ClockText';
import {clockParts} from '../../Services/CommonMethods';
import {formatDuration} from '../../Services/tripMap';
import {
  busTypeColor,
  busTypeTextColor,
  kmValue,
  placeName,
  routeSpan,
} from '../../Services/busTime';
import {scaleFontSizes} from '../../Services/responsive';

export const BUS_IMAGES = {
  shivshahi: require('../../Assets/Images/Buses/Shivshahi.png'),
  hirkaniSemi: require('../../Assets/Images/Buses/Hirkani Semi Luxury.png'),
  hirkani: require('../../Assets/Images/Buses/Hirkani.png'),
  volvo: require('../../Assets/Images/Buses/Volvo Ac.png'),
  shivnery: require('../../Assets/Images/Buses/AC-Shivnery.png'),
  ashwamedh: require('../../Assets/Images/Buses/AC-Ashwamedh.png'),
  sheetal: require('../../Assets/Images/Buses/AC-Sheetal.png'),
  nightExpress: require('../../Assets/Images/Buses/Night Express.png'),
  dayOrdinary: require('../../Assets/Images/Buses/Day Ordinary.png'),
  default: require('../../Assets/Images/Buses/OrdinaryExpress.png'),
};

export const getBusImage = (typeName = '') => {
  const n = typeName.toLowerCase();
  if (n.includes('shivshahi')) {return BUS_IMAGES.shivshahi;}
  if (n.includes('semi luxury') || n.includes('hirkani semi')) {return BUS_IMAGES.hirkaniSemi;}
  if (n.includes('hirkani')) {return BUS_IMAGES.hirkani;}
  if (n.includes('volvo')) {return BUS_IMAGES.volvo;}
  if (n.includes('shivnery')) {return BUS_IMAGES.shivnery;}
  if (n.includes('ashwamedh')) {return BUS_IMAGES.ashwamedh;}
  if (n.includes('sheetal')) {return BUS_IMAGES.sheetal;}
  if (n.includes('night')) {return BUS_IMAGES.nightExpress;}
  if (n.includes('day ordinary') || (n.includes('day') && n.includes('ordinary'))) {return BUS_IMAGES.dayOrdinary;}
  return BUS_IMAGES.default;
};

const C = {
  oceanDeep: '#0D3D4A',
  oceanMid: '#1B6B7B',
  oceanPale: '#E6F1F3',
  white: '#FFFFFF',
  textMid: '#44403C',
  textLight: '#78716C',
  rule: '#EDE8DE',
};

const Stat = ({icon, label, value, compact}) => (
  <View style={[s.stat, compact && s.statCompact]}>
    <View style={s.statHead}>
      {!compact && <Ionicons name={icon} size={12} color={C.oceanMid} />}
      <Text style={s.statLabel} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
        {label}
      </Text>
    </View>
    <Text style={s.statValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
      {value}
    </Text>
  </View>
);

Stat.propTypes = {
  icon: PropTypes.string.isRequired,
  label: PropTypes.string.isRequired,
  value: PropTypes.string.isRequired,
  compact: PropTypes.bool,
};

const RouteCard = ({route, stops, onPress, style}) => {
  const {t, i18n} = useTranslation();
  // Short of room: a narrow phone, or text enlarged in the system settings.
  const {width, fontScale} = useWindowDimensions();
  const compact = width < 360 * fontScale;
  const timeStyle = compact ? s.timeCompact : s.time;
  const suffixStyle = compact ? s.suffixCompact : s.suffix;
  const busType = route?.bus_type?.type || '';
  const {startAt, endAt, minutes} = routeSpan(route, stops);
  const stopsCount =
    stops?.length || route?.route_stops_count || route?.route_stops?.length || 0;
  const distance = kmValue(route?.distance);
  const bandColor = busTypeColor(route?.bus_type);
  const bandText = {color: busTypeTextColor(bandColor)};

  const body = (
    <>
      {/* The bus type across the top, in its MSRTC colour — as on a search
          result (AllRoutesSearch). */}
      {(!!busType || !!route?.tomorrow) && (
        <View style={[s.band, {backgroundColor: bandColor}]}>
          <Text style={[s.bandText, s.bandName, bandText]} numberOfLines={1}>
            {busType}
          </Text>
          {/* Already left today (the list was asked for with the time). */}
          {!!route?.tomorrow && (
            <Text style={[s.bandText, bandText]}>{t('HOME.TOMORROW')}</Text>
          )}
        </View>
      )}
      <View style={s.inner}>
      <View style={s.top}>
        {/* The bus, where and as large as it has always been. */}
        <View style={s.busWrap}>
          <View style={s.busBg} />
          <Image source={getBusImage(busType)} style={s.bus} resizeMode="contain" />
        </View>

        <View style={s.journey}>
          <View style={s.times}>
            <ClockText clock={clockParts(startAt, t)} timeStyle={timeStyle} suffixStyle={suffixStyle} />
            {compact ? (
              <View style={[s.track, s.trackCompact]}>
                <View style={s.dot} />
                <View style={s.line} />
                <View style={[s.dot, s.dotEnd]} />
              </View>
            ) : (
              <View style={s.track}>
                <View style={s.dot} />
                <View style={s.line} />
                <Ionicons name="bus" size={14} color={C.oceanMid} />
                <View style={s.line} />
                <View style={[s.dot, s.dotEnd]} />
              </View>
            )}
            <ClockText
              clock={clockParts(endAt, t)}
              timeStyle={timeStyle}
              suffixStyle={suffixStyle}
              align="right"
            />
          </View>
          <View style={s.places}>
            {/* Two lines as a rule; a long name ("Civil Hospital
                Sindhudurgnagari") takes a third rather than lose a word. */}
            <Text style={s.place} numberOfLines={3} adjustsFontSizeToFit minimumFontScale={0.85}>
              {placeName(route?.source_place, i18n.language) || '—'}
            </Text>
            <Text
              style={[s.place, s.textRight]}
              numberOfLines={3}
              adjustsFontSizeToFit
              minimumFontScale={0.85}>
              {placeName(route?.destination_place, i18n.language) || '—'}
            </Text>
          </View>
        </View>
      </View>

      <View style={s.stats}>
        <Stat
          icon="navigate-outline"
          label={t('ALL_ROUTES_SCREEN.DISTANCE')}
          value={distance ? `${distance} ${t('ROUTES_LIST_SCREEN.KM')}` : '—'}
          compact={compact}
        />
        <Stat
          icon="ellipsis-horizontal-circle-outline"
          label={t('ALL_ROUTES_SCREEN.STOPS')}
          value={String(stopsCount)}
          compact={compact}
        />
        <Stat
          icon="time-outline"
          label={t('ROUTES_LIST_SCREEN.DURATION')}
          value={minutes ? formatDuration(minutes, t) : '—'}
          compact={compact}
        />
      </View>
      </View>
    </>
  );

  return onPress ? (
    <TouchableOpacity
      style={[s.card, style]}
      onPress={() => onPress(route)}
      activeOpacity={0.75}
      accessibilityRole="button">
      {body}
    </TouchableOpacity>
  ) : (
    <View style={[s.card, style]}>{body}</View>
  );
};

RouteCard.propTypes = {
  /** A route as the lists and the landing page send it. */
  route: PropTypes.object,
  /** The route's stops in order, when the caller has them. */
  stops: PropTypes.array,
  /** Makes the card a button; called with the route. */
  onPress: PropTypes.func,
  style: PropTypes.oneOfType([PropTypes.object, PropTypes.array, PropTypes.number]),
};

const s = StyleSheet.create(
  scaleFontSizes({
    // A border, not an Android elevation: the elevation's shadow showed as
    // dark wedges at the card's four corners.
    card: {
      backgroundColor: C.white,
      borderRadius: 18,
      borderWidth: 1.5,
      borderColor: 'rgba(0,0,0,0.10)',
      overflow: 'hidden',
      ...Platform.select({
        ios: {
          shadowColor: C.oceanDeep,
          shadowOffset: {width: 0, height: 4},
          shadowOpacity: 0.1,
          shadowRadius: 14,
        },
      }),
    },
    // Rounded to the border's inner edge (18 - 1.5), as on a search result.
    band: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 16,
      paddingVertical: 6,
      borderTopLeftRadius: 16.5,
      borderTopRightRadius: 16.5,
    },
    bandName: {flex: 1},
    bandText: {
      fontSize: 11,
      fontWeight: '700',
      textTransform: 'uppercase',
      letterSpacing: 0.6,
    },
    inner: {padding: 12},
    top: {flexDirection: 'row', alignItems: 'center', gap: 10},
    busWrap: {
      width: 80,
      height: 80,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    busBg: {
      position: 'absolute',
      width: 63,
      height: 63,
      borderRadius: 16,
      backgroundColor: 'rgba(27,107,123,0.10)',
    },
    bus: {width: 82, height: 82},
    journey: {flex: 1, minWidth: 0, gap: 6},
    times: {flexDirection: 'row', alignItems: 'center', gap: 8},
    time: {
      fontSize: 20,
      fontWeight: '800',
      color: C.oceanDeep,
      fontVariant: ['tabular-nums'],
    },
    suffix: {fontSize: 11, fontWeight: '700', color: C.oceanDeep},
    timeCompact: {
      fontSize: 16,
      fontWeight: '800',
      color: C.oceanDeep,
      fontVariant: ['tabular-nums'],
    },
    suffixCompact: {fontSize: 10, fontWeight: '700', color: C.oceanDeep},
    textRight: {textAlign: 'right'},
    // Never narrower than what it holds (two dots, the bus, and a visible
    // line each side), so the end dot cannot run into the arrival time.
    track: {
      flex: 1,
      minWidth: 52,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
    },
    trackCompact: {minWidth: 28},
    dot: {width: 7, height: 7, borderRadius: 4, backgroundColor: C.oceanMid},
    dotEnd: {backgroundColor: C.white, borderWidth: 2, borderColor: C.oceanMid},
    line: {flex: 1, height: 2, borderRadius: 1, backgroundColor: 'rgba(27,107,123,0.35)'},
    places: {flexDirection: 'row', gap: 10},
    place: {
      flex: 1,
      fontSize: 13.5,
      lineHeight: 18,
      fontWeight: '600',
      color: C.textMid,
    },
    stats: {
      flexDirection: 'row',
      gap: 8,
      marginTop: 10,
      paddingTop: 10,
      borderTopWidth: 1,
      borderTopColor: C.rule,
    },
    stat: {
      flex: 1,
      minWidth: 0,
      paddingVertical: 8,
      paddingHorizontal: 10,
      borderRadius: 12,
      backgroundColor: C.oceanPale,
      gap: 2,
    },
    statCompact: {paddingHorizontal: 8},
    statHead: {flexDirection: 'row', alignItems: 'center', gap: 4},
    statLabel: {
      flexShrink: 1,
      fontSize: 10,
      fontWeight: '700',
      letterSpacing: 0.4,
      textTransform: 'uppercase',
      color: C.textLight,
    },
    statValue: {fontSize: 14, fontWeight: '800', color: C.oceanDeep},
  }),
);

export default React.memo(RouteCard);
