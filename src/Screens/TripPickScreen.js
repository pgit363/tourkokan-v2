/**
 * Step 2 of 4 — pick the places you want to go.
 *
 * The list comes from `trip/places`, which runs the planner's own candidate
 * query, so nothing offered here can be refused later. The towns and
 * interests come off the trip rather than from route params: step 1 saved
 * them, which is what makes the flow resumable.
 *
 * List and map are two views of one set. The map is not a different search —
 * switching does not refetch, it draws the same places as markers, so a count
 * cannot differ between the two.
 *
 * "Add your own place" sits under the list rather than beside the map
 * toggle: a place missing from the list is noticed while reading the list, and
 * the footer renders on the empty and no-match states too, which is exactly
 * when the traveller most needs somewhere else to go.
 *
 * The bar above the button is the point of the screen. `min_cart_places` is
 * an `ai_configs` row, so it is read from the server and never hardcoded, and
 * it is stated as progress — "1 of 3 minimum, add 2 more" — rather than left
 * for the traveller to discover as a refusal when they try to continue.
 */
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  ActivityIndicator,
  FlatList,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {SystemBars} from 'react-native-edge-to-edge';
import {useFocusEffect} from '@react-navigation/native';
import MapView from 'react-native-maps';
import Ionicons from 'react-native-vector-icons/Ionicons';
import {useTranslation} from 'react-i18next';
import PropTypes from 'prop-types';
import GlobalText from '../Components/Customs/Text';
import {C} from '../Components/Marketplace/theme';
import AddToTripButton from '../Components/Trip/AddToTripButton';
import PlaceMarker from '../Components/Trip/PlaceMarker';
import KeptMap from '../Components/Common/KeptMap';
import PlacePickCard from '../Components/Trip/PlacePickCard';
import {photoOf} from '../Components/Trip/TripStopCard';
import CachedImage from '../Components/Customs/CachedImage';
import CategoryArt from '../Components/Common/CategoryArt';
import {StepFooter, StepHeader} from '../Components/Trip/StepChrome';
import STRING from '../Services/Constants/STRINGS';
import {navigateTo} from '../Services/CommonMethods';
import {
  cornersOf,
  keepToDistrict,
  regionFor,
  useDistrictZoom,
} from '../Services/mapBounds';
import {
  useInTrip,
  useTripCart,
  useTripPlaces,
  categoryNames,
} from '../Services/trip';
import {MediaListSkeleton} from '../Components/Common/Skeleton';

/** The search filters the places once typing pauses this long (ms). */
const SEARCH_MS = 250;

/**
 * The pins carry their names only when the map shows less than this much
 * latitude (degrees, about 25 km top to bottom). Further out, over a district
 * of places, the names only cover each other, and each one makes its pin a
 * bigger picture to draw; the glyph still says what the place is, and a tap
 * gives its name.
 */
const LABEL_DELTA = 0.22;

// ── Pieces ──────────────────────────────────────────────────────────────────

/**
 * One row. Its own component so `useInTrip` is keyed per place — see
 * AddToTripButton for why that matters in a list.
 */
const PickRow = ({place, navigation}) => {
  const {inTrip} = useInTrip(place.id);

  const cats = categoryNames(place).slice(0, 2).join(' · ');

  return (
    <View style={[s.row, inTrip && s.rowOn]}>
      <View style={s.thumb}>
        {photoOf(place) ? (
          <CachedImage
            source={{uri: photoOf(place)}}
            style={StyleSheet.absoluteFill}
            resizeMode="cover"
          />
        ) : (
          <CategoryArt
            categories={place.categories}
            style={StyleSheet.absoluteFill}
          />
        )}
      </View>
      <View style={s.rowBody}>
        <View style={s.rowTitle}>
          <GlobalText text={place.name} style={s.rowName} />
          {!!place.verified && (
            <Ionicons name="shield-checkmark" size={13} color={C.oceanMid} />
          )}
        </View>
        {!!cats && <GlobalText text={cats} style={s.rowCats} />}
      </View>
      <AddToTripButton siteId={place.id} navigation={navigation} compact />
    </View>
  );
};

PickRow.propTypes = {
  place: PropTypes.object.isRequired,
  navigation: PropTypes.object.isRequired,
};

// ── Screen ──────────────────────────────────────────────────────────────────

const TripPickScreen = ({navigation}) => {
  const {t} = useTranslation();
  const {cart, refresh} = useTripCart();
  const {places, towns, loading, truncated, minimum, fetch} = useTripPlaces();

  const [search, setSearch] = useState('');
  // What the places are filtered by: the search once typing pauses, so the
  // map does not take its pins down and put them back at every keystroke.
  const [term, setTerm] = useState('');
  // The map is the default view: choosing places in a district is a question
  // of where they are, and a list of names hides that. The list stays one tap
  // away for searching by name.
  const [onMap, setOnMap] = useState(true);
  const [selected, setSelected] = useState(null);
  const mapRef = useRef(null);
  const [minZoom, onMapLayout] = useDistrictZoom();
  const [labelled, setLabelled] = useState(false);
  /** Whether the map has said it is ready to be moved. */
  const mapReady = useRef(false);
  /** The box the map was last fitted to. */
  const fittedTo = useRef('');

  const filters = cart.filters || {};

  useEffect(() => {
    fetch(filters, navigation);
    // Fetched once for the step-1 answers. Ticking a place changes the cart,
    // not the list, so there is nothing here to refetch on every toggle.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters.town_site_ids?.join(','), filters.category_codes?.join(',')]);

  // The count must be right after a place is ticked on the map screen too.
  useFocusEffect(
    useCallback(() => {
      refresh(undefined, navigation);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  useEffect(() => {
    const next = search.trim().toLowerCase();
    // Cleared, the places come back at once; typed, once typing pauses.
    if (!next) {
      setTerm('');
      return undefined;
    }
    const timer = setTimeout(() => setTerm(next), SEARCH_MS);
    return () => clearTimeout(timer);
  }, [search]);

  const visible = useMemo(() => {
    if (!term) {
      return places;
    }

    // Filtered here rather than refetched: the server already sent everything
    // in range, and a request per keystroke would be slower and no more
    // accurate.
    return places.filter(
      p =>
        (p.name || '').toLowerCase().includes(term) ||
        (p.mr_name || '').toLowerCase().includes(term),
    );
  }, [places, term]);

  // One set for every marker, rather than a useInTrip subscription per pin.
  const inCart = useMemo(
    () => new Set((cart.places || []).map(p => p.id)),
    [cart.places],
  );

  const picked = cart.count || 0;
  const needed = Math.max(0, (minimum || 3) - picked);
  const ready = needed === 0;

  // Opens on every place rather than on the first one with a 0.35° view,
  // which left most of a three-town trip off screen until the fit.
  const region = useMemo(() => regionFor(places), [places]);

  /**
   * Frame every pin shown: all the places, or what the search matched. Only
   * when that box changes — not at each keystroke (the search waits for a
   * pause), and not when the map comes back from the list with the same
   * pins, where the traveller left it.
   */
  const fitMap = useCallback(() => {
    const corners = cornersOf(visible);
    if (!mapReady.current || !mapRef.current || corners.length === 0) {
      return;
    }
    const box = corners.map(c => `${c.latitude},${c.longitude}`).join('|');
    if (box === fittedTo.current) {
      return;
    }
    fittedTo.current = box;

    if (corners.length === 1) {
      mapRef.current.animateToRegion(
        {...corners[0], latitudeDelta: 0.04, longitudeDelta: 0.04},
        0,
      );
      return;
    }
    mapRef.current.fitToCoordinates(corners, {
      edgePadding: {top: 80, right: 40, bottom: 140, left: 40},
      animated: false,
    });
  }, [visible]);

  useEffect(() => {
    if (onMap) {
      fitMap();
    }
  }, [onMap, fitMap]);

  // Names on the pins once the map is close enough to read them (see
  // LABEL_DELTA). Set only as the answer flips, so a pan redraws nothing.
  const onRegionChangeComplete = useCallback(r => {
    setLabelled(r.latitudeDelta < LABEL_DELTA);
  }, []);

  const showMap = value => {
    setOnMap(value);
    setSelected(null);
  };

  const addOwnPlace = () =>
    navigateTo(navigation, t('SCREEN.ADD_FROM_LINK'), {tripId: cart.tripId});

  /** Progress, not a refusal. Always says where they are against the minimum. */
  const verdict = () => {
    if (loading) {
      return t('TRIP.CHECKING');
    }
    if (needed > 0) {
      return t('TRIP.STEP2_PROGRESS', {count: picked, minimum, needed});
    }

    return t('TRIP.STEP2_READY', {count: picked});
  };

  return (
    <View style={s.screen}>
      <SystemBars style="light" />

      <StepHeader
        step={2}
        title={t('TRIP.STEP2_TITLE')}
        caption={
          towns.length
            ? t('TRIP.STEP2_IN', {towns: towns.join(', ')})
            : t('TRIP.STEP_OF', {step: 2, total: 4})
        }
        backLabel={t('TRIP.BACK')}
        onBack={() => navigation.goBack()}
      />

      <View style={s.tools}>
        <View style={s.searchBox}>
          <Ionicons name="search" size={17} color={C.textLight} />
          <TextInput
            style={s.searchInput}
            value={search}
            onChangeText={setSearch}
            placeholder={t('TRIP.STEP2_SEARCH')}
            placeholderTextColor={C.textLight}
          />
          {!!search && (
            <TouchableOpacity
              onPress={() => setSearch('')}
              accessibilityRole="button">
              <Ionicons name="close-circle" size={17} color={C.textLight} />
            </TouchableOpacity>
          )}
        </View>
        {/* Labelled both ways, so it reads as a choice and not a hidden icon. */}
        <View style={s.seg}>
          {[
            {
              map: true,
              icon: 'map-outline',
              label: t('TRIP.STEP2_TAB_MAP'),
              a11y: t('TRIP.STEP2_MAP'),
            },
            {
              map: false,
              icon: 'list',
              label: t('TRIP.STEP2_TAB_LIST'),
              a11y: t('TRIP.STEP2_LIST'),
            },
          ].map(opt => {
            const on = onMap === opt.map;

            return (
              <TouchableOpacity
                key={opt.label}
                style={[s.segBtn, on && s.segOn]}
                onPress={() => showMap(opt.map)}
                accessibilityRole="tab"
                accessibilityState={{selected: on}}
                accessibilityLabel={opt.a11y}>
                <Ionicons
                  name={opt.icon}
                  size={16}
                  color={on ? C.white : C.oceanMid}
                />
                <GlobalText
                  text={opt.label}
                  style={[s.segTxt, on && s.segTxtOn]}
                />
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {loading && places.length === 0 ? (
        <MediaListSkeleton count={6} thumb={64} style={s.skeleton} />
      ) : (
        // The list, or the map in the same space. Once opened, the map stays
        // built under the list (see KeptMap), so switching back is instant.
        <View style={s.content}>
          <KeptMap visible={onMap}>
            <View style={s.mapWrap} onLayout={onMapLayout}>
              <MapView
                ref={mapRef}
                style={s.map}
                initialRegion={region}
                minZoomLevel={minZoom}
                onMapReady={() => {
                  keepToDistrict(mapRef.current);
                  mapReady.current = true;
                  // A new map has been fitted to nothing yet.
                  fittedTo.current = '';
                  fitMap();
                }}
                onRegionChangeComplete={onRegionChangeComplete}
                // Pinch is on by default; the +/- buttons (Android) are not, and a
                // dense beach cluster is easier to pull apart with a tap than a
                // pinch on a phone held one-handed.
                zoomEnabled
                zoomControlEnabled
                rotateEnabled={false}
                pitchEnabled={false}
                toolbarEnabled={false}>
                {visible.map(p => (
                  <PlaceMarker
                    key={p.id}
                    place={p}
                    selected={selected?.id === p.id}
                    inTrip={inCart.has(p.id)}
                    showLabel={labelled}
                    onPress={setSelected}
                  />
                ))}
              </MapView>
              {!selected && (
                <>
                  <View style={s.mapHint} pointerEvents="none">
                    <Ionicons
                      name="hand-left-outline"
                      size={15}
                      color={C.oceanMid}
                    />
                    <GlobalText
                      text={t('TRIP.STEP2_MAP_HINT')}
                      style={s.mapHintTxt}
                    />
                  </View>
                  {/* The list's "add your own place" control, kept reachable now
                      that the map is where people start. */}
                  <TouchableOpacity
                    style={s.mapAddOwn}
                    accessibilityRole="button"
                    onPress={addOwnPlace}>
                    <Ionicons name="link-outline" size={16} color={C.oceanMid} />
                    <GlobalText
                      text={t('TRIP.ADD_OWN_TITLE')}
                      style={s.mapAddOwnTxt}
                    />
                  </TouchableOpacity>
                </>
              )}
              {!!selected && (
                <View style={s.card}>
                  <PlacePickCard
                    place={selected}
                    navigation={navigation}
                    onClose={() => setSelected(null)}
                  />
                </View>
              )}
            </View>
          </KeptMap>
          {!onMap && (
            <FlatList
              data={visible}
              keyExtractor={p => String(p.id)}
              renderItem={({item}) => (
                <PickRow place={item} navigation={navigation} />
              )}
              contentContainerStyle={s.list}
              ListEmptyComponent={
                <GlobalText
                  style={s.empty}
                  text={search ? t('TRIP.STEP2_NO_MATCH') : t('TRIP.STEP2_EMPTY')}
                />
              }
              ListFooterComponent={
                <>
                  {truncated && !search && (
                    <GlobalText style={s.empty} text={t('TRIP.STEP2_TRUNCATED')} />
                  )}
                  {/* The same control, in the same words, as step 3 and the cart:
                      one affordance the traveller learns once. */}
                  <TouchableOpacity
                    style={s.addOwn}
                    accessibilityRole="button"
                    onPress={addOwnPlace}>
                    <Ionicons name="link-outline" size={17} color={C.oceanMid} />
                    <GlobalText
                      text={t('TRIP.ADD_OWN_TITLE')}
                      style={s.addOwnTxt}
                    />
                  </TouchableOpacity>
                </>
              }
            />
          )}
        </View>
      )}

      <StepFooter
        label={t('TRIP.STEP2_NEXT')}
        verdict={verdict()}
        ready={ready}
        onPress={() => navigation.navigate(STRING.SCREEN.TRIP_ARRANGE)}
      />
    </View>
  );
};

const s = StyleSheet.create({
  skeleton: {paddingHorizontal: 16, paddingTop: 12},
  screen: {flex: 1, backgroundColor: C.cream},
  centered: {flex: 1, alignItems: 'center', justifyContent: 'center'},

  tools: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 42,
    paddingHorizontal: 13,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: C.line,
    backgroundColor: C.white,
  },
  searchInput: {flex: 1, fontSize: 14.5, color: C.textDark, padding: 0},
  seg: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: C.line,
    backgroundColor: C.white,
  },
  segBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 36,
    paddingHorizontal: 13,
    borderRadius: 999,
  },
  segOn: {backgroundColor: C.oceanMid},
  segTxt: {fontSize: 13, fontWeight: '700', color: C.oceanMid},
  segTxtOn: {color: C.white},

  list: {paddingHorizontal: 16, paddingBottom: 8, gap: 8},
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 11,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: C.line,
    backgroundColor: C.white,
  },
  rowOn: {borderColor: C.oceanMid, backgroundColor: 'rgba(27,107,123,0.05)'},
  thumb: {
    width: 46,
    height: 46,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: C.sandPale,
  },
  rowBody: {flex: 1, minWidth: 0},
  rowTitle: {flexDirection: 'row', alignItems: 'center', gap: 6},
  rowName: {fontSize: 15, fontWeight: '700', color: C.textDark},
  // GlobalText centres by default, and this one fills the row's flex:1 column.
  rowCats: {fontSize: 12, color: C.textLight, marginTop: 2, textAlign: 'left'},
  empty: {
    fontSize: 13,
    color: C.textLight,
    textAlign: 'center',
    paddingVertical: 26,
  },
  addOwn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 4,
    paddingVertical: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: C.oceanMid,
  },
  addOwnTxt: {fontSize: 15, fontWeight: '600', color: C.oceanMid},

  content: {flex: 1},
  mapWrap: {flex: 1},
  map: {flex: 1},
  mapHint: {
    position: 'absolute',
    top: 12,
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.95)',
    elevation: 3,
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 8,
    shadowOffset: {width: 0, height: 2},
  },
  mapHintTxt: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
    color: C.textMid,
    textAlign: 'left',
  },
  mapAddOwn: {
    position: 'absolute',
    bottom: 16,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 999,
    backgroundColor: C.white,
    // Shadow only: it floats over the map, and a border as well as the
    // elevation ring draws a double edge on Android.
    elevation: 4,
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 10,
    shadowOffset: {width: 0, height: 3},
  },
  mapAddOwnTxt: {fontSize: 14, fontWeight: '700', color: C.oceanMid},
  card: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 16,
    borderRadius: 18,
    backgroundColor: C.white,
    gap: 10,
    elevation: 4,
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 10,
    shadowOffset: {width: 0, height: 3},
  },
});

export default TripPickScreen;
