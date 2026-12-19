/**
 * Saved trips.
 *
 * The gap this closes: before it, a traveller could generate an itinerary and
 * then have no way back to it. The server has stored every generated trip all
 * along — nothing could list them.
 *
 * Rows are summaries built server-side (stop count, first few stop names), not
 * trimmed-down itineraries. Rendering a list from full itineraries would mean
 * downloading every trip to show a few lines of each.
 *
 * Opening a row fetches the stored itinerary and hands it to the itinerary
 * screen in the same shape generation returns, so a reopened trip and a fresh
 * one render through one path rather than two that drift apart.
 */
import React, {useCallback, useEffect, useState} from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import {SystemBars} from 'react-native-edge-to-edge';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import LinearGradient from 'react-native-linear-gradient';
import Ionicons from 'react-native-vector-icons/Ionicons';
import {useTranslation} from 'react-i18next';
import {useFocusEffect} from '@react-navigation/native';
import {AWS_URL} from '@env';
import GlobalText from '../Components/Customs/Text';
import CachedImage from '../Components/Customs/CachedImage';
import CategoryArt from '../Components/Common/CategoryArt';
import {C} from '../Components/Marketplace/theme';
import {
  myTrips,
  getSavedTrip,
  startOwnTrip,
} from '../Services/Api/TripServices';
import {backPage, navigateTo} from '../Services/CommonMethods';
import {createLogger} from '../Services/Logger';
import {useResponsive} from '../Services/responsive';
import {MediaListSkeleton} from '../Components/Common/Skeleton';

const log = createLogger('MyTrips');

// The list's side padding, the gap between the two columns on a tablet, and
// a card's own padding (which the stacked banner spans inside of).
const LIST_PAD = 16;
const GRID_GAP = 12;
const CARD_PAD = 12;

/**
 * "Made yesterday" rather than a date.
 *
 * A saved trip is recent or it is not; the exact day it was generated is never
 * what the traveller is scanning for. Beyond a fortnight the weeks count stops
 * helping, so it falls back to the date.
 */
const madeWhen = (iso, t) => {
  if (!iso) return '';
  const then = new Date(iso);
  if (isNaN(then)) return '';
  const days = Math.floor((Date.now() - then.getTime()) / 86400000);
  if (days <= 0) return t('TRIP.MADE_TODAY');
  if (days === 1) return t('TRIP.MADE_YESTERDAY');
  if (days < 14) return t('TRIP.MADE_DAYS', {count: days});
  const weeks = Math.floor(days / 7);
  if (weeks < 9) return t('TRIP.MADE_WEEKS', {count: weeks});
  return then.toLocaleDateString();
};

/** A place's main image, else its first gallery photo — as the lists pick. */
const photoOf = place => {
  if (place?.image) {
    return `${AWS_URL}${place.image}`;
  }
  const path = place?.gallery?.[0]?.path;
  return path ? `${AWS_URL}${path}` : null;
};

/**
 * One place in the mosaic: its photo, or its category's art when it has none
 * — the same stand-in the stop cards inside the trip use, so a trip looks the
 * same from the outside as it does once opened.
 */
const Tile = ({place, style}) => {
  const uri = photoOf(place);

  let icon;
  if (!place) {
    icon = 'map-outline';
  } else if (place.custom) {
    icon = 'map-marker';
  }

  return (
    <View style={[s.tile, style]}>
      {uri ? (
        <CachedImage
          source={{uri}}
          style={StyleSheet.absoluteFill}
          resizeMode="cover"
        />
      ) : (
        <CategoryArt
          categories={place?.categories}
          iconName={icon}
          style={StyleSheet.absoluteFill}
        />
      )}
    </View>
  );
};

/**
 * The trip as a picture: its first places, laid out like an album cover. One
 * fills it, two split it, three are one large and two small. A server that
 * sends no preview yet gets a single map tile rather than a blank.
 */
const Mosaic = ({preview, width, height}) => {
  const places = (preview || []).slice(0, 3);
  const box = [s.mosaic, {width, height}];

  if (places.length <= 1) {
    return (
      <View style={box}>
        <Tile place={places[0]} style={s.fill} />
      </View>
    );
  }

  if (places.length === 2) {
    return (
      <View style={[box, s.mosaicRow]}>
        <Tile place={places[0]} style={s.fill} />
        <Tile place={places[1]} style={s.fill} />
      </View>
    );
  }

  return (
    <View style={[box, s.mosaicRow]}>
      <Tile place={places[0]} style={s.mosaicBig} />
      <View style={s.mosaicCol}>
        <Tile place={places[1]} style={s.fill} />
        <Tile place={places[2]} style={s.fill} />
      </View>
    </View>
  );
};

const Chip = ({icon, text}) => (
  <View style={s.chip}>
    <Ionicons name={icon} size={12} color={C.oceanMid} />
    <GlobalText text={text} style={s.chipText} />
  </View>
);

const TripCard = ({trip, onOpen, opening, t, lang, width}) => {
  const {ms} = useResponsive();
  const mr = lang === 'mr';
  const pick = x => (mr && x?.mr_name) || x?.name;

  const towns = (trip.towns || []).map(pick).filter(Boolean);
  // The preview's names follow the reader's language; an older server sends
  // only the English stop names.
  const places = (
    trip.preview?.length ? trip.preview.map(pick) : trip.stop_names || []
  ).filter(Boolean);

  // In a tablet's two columns the picture sits on top as a banner. Beside
  // the words, as on a phone, it left them a strip too narrow to read: a
  // title ran to four lines and every card came out a different height.
  const stacked = !!width;
  const chevron = opening ? (
    <ActivityIndicator size="small" color={C.oceanMid} />
  ) : (
    <Ionicons name="chevron-forward" size={18} color={C.oceanMid} />
  );

  return (
    <TouchableOpacity
      style={[s.card, stacked && [s.cardStacked, {width}]]}
      onPress={() => onOpen(trip)}
      activeOpacity={0.85}
      disabled={opening}
      accessibilityRole="button"
      accessibilityLabel={trip.title}>
      <View style={[s.cardBody, stacked && s.cardBodyStacked]}>
        <Mosaic
          preview={trip.preview}
          width={stacked ? width - CARD_PAD * 2 : ms(112)}
          height={stacked ? ms(136) : ms(108)}
        />

        <View style={s.cardInfo}>
          <View style={s.titleRow}>
            <GlobalText
              text={trip.title}
              style={s.cardTitle}
              numberOfLines={2}
            />
            {stacked && <View style={s.chevron}>{chevron}</View>}
          </View>

          <View style={s.chips}>
            {!!trip.self_built && (
              <Chip icon="construct-outline" text={t('TRIP.BUILT_BY_YOU')} />
            )}
            {trip.days > 0 && (
              <Chip
                icon="calendar-outline"
                text={t('TRIP.TRIP_DAYS', {count: trip.days})}
              />
            )}
            <Chip
              icon="flag-outline"
              text={t('TRIP.STOPS_COUNT', {count: trip.stop_count})}
            />
          </View>

          {towns.length > 0 && (
            <View style={s.townRow}>
              <Ionicons name="location-outline" size={13} color={C.textMid} />
              <GlobalText
                text={towns.join(' · ')}
                style={s.towns}
                numberOfLines={1}
              />
            </View>
          )}

          {/* Joined with a middot, NOT a comma: real site names contain
              commas ("Shri Dev Rameshwar Temple, Rameshwar Wadi"), so a comma
              join turns three places into what reads as five. */}
          {places.length > 0 && (
            <GlobalText
              text={places.join(' · ')}
              style={s.places}
              numberOfLines={1}
            />
          )}
        </View>

        {!stacked && <View style={s.chevron}>{chevron}</View>}
      </View>

      <View style={s.cardFoot}>
        <GlobalText text={madeWhen(trip.created_at, t)} style={s.cardWhen} />
        {/* Stored on the device by the itinerary screen, so it opens on the
            road. A trip built by hand opens in its own screen, which does not. */}
        {!trip.self_built && (
          <View style={s.offline}>
            <Ionicons name="cloud-done-outline" size={13} color={C.forestMid} />
            <GlobalText text={t('TRIP.OFFLINE_BADGE')} style={s.offlineText} />
          </View>
        )}
      </View>
    </TouchableOpacity>
  );
};

const MyTripsScreen = ({navigation}) => {
  const {t, i18n} = useTranslation();
  const insets = useSafeAreaInsets();
  const {isTablet, width} = useResponsive();
  // Two cards a row on a tablet: one card stretched across 800dp is mostly
  // white space. Sized from the window, so an odd last card keeps its width.
  const columns = isTablet ? 2 : 1;
  const cardWidth = isTablet ? (width - LIST_PAD * 2 - GRID_GAP) / 2 : null;

  const [trips, setTrips] = useState([]);
  const [credits, setCredits] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [openingId, setOpeningId] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async (isRefresh = false) => {
    isRefresh ? setRefreshing(true) : setLoading(true);
    setError('');
    const res = await myTrips(navigation);
    const data = res?.data;
    if (data?.success) {
      setTrips(data.data?.trips || []);
      setCredits(data.data?.credits ?? null);
    } else {
      // comnPost resolves on failure too, so an unsuccessful body is the
      // error path — there is no rejection to catch.
      setError(data?.message || t('ALERT.WENT_WRONG'));
    }
    isRefresh ? setRefreshing(false) : setLoading(false);
  }, [navigation, t]);

  // Refetch on focus: a trip generated after this screen first mounted would
  // otherwise be missing from a list the traveller just navigated back to.
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const open = useCallback(
    async trip => {
      // Built by hand: its own screen, which loads it itself.
      if (trip.self_built) {
        navigateTo(navigation, t('SCREEN.OWN_TRIP'), {tripId: trip.id});
        return;
      }
      setOpeningId(trip.id);
      const res = await getSavedTrip(trip.id, navigation);
      const data = res?.data;
      setOpeningId(null);
      if (data?.success) {
        navigateTo(navigation, t('SCREEN.ITINERARY'), {
          saved: data.data,
        });
      } else {
        log.warn('[myTrips] could not open trip', trip.id);
        setError(data?.message || t('TRIP.TRIP_GONE'));
      }
    },
    [navigation, t],
  );

  /**
   * Build my own trip: straight to its own screen, which asks for the towns
   * and finds places. The AI's questions do not apply to a trip built by hand.
   */
  const [startingOwn, setStartingOwn] = useState(false);
  const buildOwn = useCallback(async () => {
    setStartingOwn(true);
    const res = await startOwnTrip(null, 2, navigation);
    setStartingOwn(false);
    if (res?.data?.success) {
      navigateTo(navigation, t('SCREEN.OWN_TRIP'), {data: res.data.data});
    } else {
      setError(res?.data?.message || t('ALERT.WENT_WRONG'));
    }
  }, [navigation, t]);

  const empty = (
    <View style={s.empty}>
      <View style={s.emptyIcon}>
        <Ionicons name="map-outline" size={30} color={C.oceanMid} />
      </View>
      <GlobalText text={t('TRIP.MY_TRIPS_EMPTY_TITLE')} style={s.emptyTitle} />
      <GlobalText text={t('TRIP.MY_TRIPS_EMPTY_BODY')} style={s.emptyBody} />
    </View>
  );

  return (
    <View style={s.root}>
      <SystemBars style="light" />

      <LinearGradient
        colors={[C.oceanDeep, '#1A3320']}
        start={{x: 0, y: 0}}
        end={{x: 1, y: 1}}
        style={[s.header, {paddingTop: insets.top + 10}]}>
        <View style={s.headerRow}>
          <TouchableOpacity
            style={s.backBtn}
            onPress={() => backPage(navigation)}
            activeOpacity={0.8}
            hitSlop={{top: 8, bottom: 8, left: 8, right: 8}}>
            <Ionicons name="arrow-back" size={20} color={C.white} />
          </TouchableOpacity>
          <View style={s.headerTextWrap}>
            <GlobalText text={t('TRIP.MY_TRIPS')} style={s.headerTitle} />
            <GlobalText text={t('TRIP.MY_TRIPS_SUB')} style={s.headerSub} />
          </View>
        </View>
        {credits != null && (
          <View style={s.creditChip}>
            <GlobalText
              text={t('TRIP.PLANS_LEFT', {count: credits})}
              style={s.creditChipText}
            />
          </View>
        )}
        <View style={s.headerCurve} pointerEvents="none" />
      </LinearGradient>

      {loading ? (
        <MediaListSkeleton count={5} thumb={112} thumbHeight={108} style={s.listContent} />
      ) : (
        <FlatList
          // A new key when the column count changes: FlatList cannot change
          // numColumns on a mounted list.
          key={`cols-${columns}`}
          data={trips}
          numColumns={columns}
          columnWrapperStyle={columns > 1 ? s.gridRow : undefined}
          keyExtractor={item => String(item.id)}
          renderItem={({item}) => (
            <TripCard
              trip={item}
              onOpen={open}
              opening={openingId === item.id}
              t={t}
              lang={i18n.language}
              width={cardWidth}
            />
          )}
          contentContainerStyle={[
            s.listContent,
            {paddingBottom: insets.bottom + 120},
            trips.length === 0 && s.listEmpty,
          ]}
          ListEmptyComponent={empty}
          ListHeaderComponent={
            error ? (
              <View style={s.errorBar}>
                <Ionicons name="alert-circle-outline" size={15} color="#B23A2E" />
                <GlobalText text={error} style={s.errorText} />
              </View>
            ) : null
          }
          ListFooterComponent={
            trips.length > 0 ? (
              <GlobalText text={t('TRIP.OFFLINE_NOTE')} style={s.footNote} />
            ) : null
          }
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => load(true)}
              tintColor={C.oceanMid}
            />
          }
          showsVerticalScrollIndicator={false}
        />
      )}

      <View style={[s.ctaWrap, {paddingBottom: insets.bottom + 14}]}>
        <TouchableOpacity
          style={s.cta}
          onPress={() => navigateTo(navigation, t('SCREEN.TRIP_WHERE'))}
          activeOpacity={0.9}>
          <Ionicons name="sparkles-outline" size={16} color={C.white} />
          <GlobalText text={t('TRIP.PLAN_NEW')} style={s.ctaText} />
        </TouchableOpacity>
        <TouchableOpacity
          style={s.ctaGhost}
          onPress={buildOwn}
          disabled={startingOwn}
          activeOpacity={0.9}>
          {startingOwn ? (
            <ActivityIndicator size="small" color={C.oceanMid} />
          ) : (
            <Ionicons name="construct-outline" size={16} color={C.oceanMid} />
          )}
          <GlobalText text={t('TRIP.BUILD_OWN')} style={s.ctaGhostText} />
        </TouchableOpacity>
      </View>
    </View>
  );
};

const s = StyleSheet.create({
  root: {flex: 1, backgroundColor: C.cream},
  center: {flex: 1, alignItems: 'center', justifyContent: 'center'},

  header: {paddingHorizontal: 20, paddingBottom: 44, position: 'relative', overflow: 'hidden'},
  headerRow: {flexDirection: 'row', alignItems: 'center', gap: 12},
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  headerTextWrap: {flex: 1},
  headerTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: C.white,
    letterSpacing: 0.2,
    textAlign: 'left',
  },
  headerSub: {
    fontSize: 12.5,
    color: C.oceanFoam,
    opacity: 0.9,
    marginTop: 2,
    textAlign: 'left',
  },
  creditChip: {
    alignSelf: 'flex-start',
    marginTop: 12,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  creditChipText: {fontSize: 11.5, fontWeight: '700', color: C.white},
  headerCurve: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: -1,
    height: 24,
    backgroundColor: C.cream,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
  },

  listContent: {paddingHorizontal: LIST_PAD, paddingTop: 14},
  listEmpty: {flexGrow: 1, justifyContent: 'center'},
  gridRow: {gap: GRID_GAP},

  card: {
    backgroundColor: C.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: C.glassBorder,
    padding: CARD_PAD,
    marginBottom: 12,
  },
  // Cards in a row are stretched to the taller one; the footer stays at the
  // bottom of each, so the two "Made …" lines line up.
  cardStacked: {justifyContent: 'space-between'},
  cardBody: {flexDirection: 'row', alignItems: 'center', gap: 12},
  cardBodyStacked: {flexDirection: 'column', alignItems: 'stretch'},
  titleRow: {flexDirection: 'row', alignItems: 'flex-start', gap: 8},

  mosaic: {
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: C.cream,
    flexShrink: 0,
  },
  mosaicRow: {flexDirection: 'row', gap: 2},
  mosaicCol: {flex: 1, gap: 2},
  mosaicBig: {flex: 1.5},
  tile: {overflow: 'hidden', backgroundColor: C.cream},
  fill: {flex: 1},

  cardInfo: {flex: 1, minWidth: 0, gap: 6},
  cardTitle: {
    flex: 1,
    fontSize: 16,
    fontWeight: '800',
    color: C.textDark,
    lineHeight: 21,
    textAlign: 'left',
  },
  chips: {flexDirection: 'row', flexWrap: 'wrap', gap: 6},
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: 'rgba(27,107,123,0.08)',
  },
  chipText: {fontSize: 11.5, fontWeight: '700', color: C.oceanMid},
  townRow: {flexDirection: 'row', alignItems: 'center', gap: 4},
  towns: {flex: 1, fontSize: 12.5, fontWeight: '600', color: C.textMid, textAlign: 'left'},
  places: {fontSize: 12, color: C.textLight, textAlign: 'left'},
  chevron: {width: 22, alignItems: 'center'},

  cardFoot: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
    paddingTop: 9,
    borderTopWidth: 1,
    borderTopColor: C.line,
  },
  cardWhen: {fontSize: 11.5, color: C.textLight},
  offline: {flexDirection: 'row', alignItems: 'center', gap: 4},
  offlineText: {fontSize: 11, fontWeight: '700', color: C.forestMid},

  empty: {alignItems: 'center', paddingHorizontal: 34},
  emptyIcon: {
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: 'rgba(27,107,123,0.10)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  emptyTitle: {fontSize: 17, fontWeight: '700', color: C.textDark, textAlign: 'center'},
  emptyBody: {
    fontSize: 13.5,
    color: C.textMid,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 19,
  },

  errorBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    padding: 11,
    borderRadius: 12,
    backgroundColor: 'rgba(178,58,46,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(178,58,46,0.22)',
    marginBottom: 12,
  },
  errorText: {flex: 1, fontSize: 12.5, color: '#B23A2E', textAlign: 'left'},

  footNote: {
    fontSize: 11.5,
    color: C.textLight,
    textAlign: 'center',
    marginTop: 4,
    lineHeight: 17,
  },

  ctaWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 16,
    paddingTop: 12,
    backgroundColor: C.cream,
    borderTopWidth: 1,
    borderTopColor: C.line,
    // Side by side, so the bar stays as tall as it was with one button.
    flexDirection: 'row',
    gap: 10,
  },
  cta: {
    flex: 1,
    paddingHorizontal: 8,
    height: 50,
    borderRadius: 14,
    backgroundColor: C.oceanMid,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  ctaText: {fontSize: 15, fontWeight: '700', color: C.white, flexShrink: 1},
  ctaGhost: {
    flex: 1,
    paddingHorizontal: 8,
    height: 50,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: C.oceanMid,
    backgroundColor: C.white,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  ctaGhostText: {fontSize: 15, fontWeight: '700', color: C.oceanMid, flexShrink: 1},
});

export default MyTripsScreen;
