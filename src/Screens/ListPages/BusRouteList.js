import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  FlatList,
  Image,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import {SystemBars} from 'react-native-edge-to-edge';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import LinearGradient from 'react-native-linear-gradient';
import Ionicons from 'react-native-vector-icons/Ionicons';
import {useTranslation} from 'react-i18next';
import {comnPost, getFromStorage, saveToStorage} from '../../Services/Api/CommonServices';
import {backPage, checkLogin, useGoBackHandler, navigateTo} from '../../Services/CommonMethods';
import {useConnectivityGate} from '../../Components/Common/useConnectivityGate';
import {useGuestGate, isGuestUser} from '../../Components/Common/GuestGateModal';
import RouteCard, {BUS_IMAGES} from '../../Components/Common/RouteCard';
import {localDateTime} from '../../Services/busTime';
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import {allRoutes} from '../../Services/Timetable/offlineTimetable';
import {clockOf} from '../../Services/Timetable/timetableRows';
import {RouteListSkeleton} from '../../Components/Common/Skeleton';
import {createLogger} from '../../Services/Logger';
import AskInMarathiButton from '../../Components/Common/AskInMarathiButton';
import {scaleFontSizes} from '../../Services/responsive';

const log = createLogger('BusRouteList');

// Dash geometry for the vertical road centre-line (one repeating cycle = DASH+GAP).
const DASH_H = 26;
const DASH_GAP = 22;
const DASH_CYCLE = DASH_H + DASH_GAP;

// Animated "Coming Soon" empty state — a bus driving forward on a VERTICAL road:
// the centre-line dashes flow downward to sell the motion while the bus sways
// gently. Self-contained (no Lottie asset), runs on the native driver, and all
// sizes scale to the device width so it stays centred on phones and tablets.
const ComingSoon = () => {
  const {t} = useTranslation();
  const {width} = useWindowDimensions();

  // Responsive sizing — clamp so it looks right from small phones to tablets.
  // Bus is the hero; the road is a compact two-lane strip sized around it.
  const busW = Math.max(150, Math.min(width * 0.5, 220));
  const busH = busW * 0.74;
  const roadW = busW * 1.55; // two-lane road, a touch wider than the bus
  const stageH = Math.max(220, Math.min(width * 0.7, 320));
  // Bus rides in the right lane — offset to the right of the centre line.
  const busOffsetX = roadW * 0.22;
  // Enough dashes to fill the lane plus one extra cycle for the seamless loop.
  const dashCount = Math.ceil(stageH / DASH_CYCLE) + 2;

  const sway = useRef(new Animated.Value(0)).current;
  const bob = useRef(new Animated.Value(0)).current;
  const road = useRef(new Animated.Value(0)).current;
  const dots = useRef([0, 1, 2].map(() => new Animated.Value(0))).current;

  useEffect(() => {
    const swayLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(sway, {toValue: 1, duration: 1100, easing: Easing.inOut(Easing.quad), useNativeDriver: true}),
        Animated.timing(sway, {toValue: -1, duration: 1100, easing: Easing.inOut(Easing.quad), useNativeDriver: true}),
      ]),
    );
    const bobLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(bob, {toValue: 1, duration: 600, easing: Easing.inOut(Easing.quad), useNativeDriver: true}),
        Animated.timing(bob, {toValue: 0, duration: 600, easing: Easing.inOut(Easing.quad), useNativeDriver: true}),
      ]),
    );
    const roadLoop = Animated.loop(
      Animated.timing(road, {toValue: 1, duration: 700, easing: Easing.linear, useNativeDriver: true}),
    );
    // Staggered dots — each lights up in turn like a "loading" sequence.
    const dotLoops = dots.map((v, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(i * 200),
          Animated.timing(v, {toValue: 1, duration: 350, easing: Easing.out(Easing.ease), useNativeDriver: true}),
          Animated.timing(v, {toValue: 0, duration: 350, easing: Easing.in(Easing.ease), useNativeDriver: true}),
          Animated.delay((dots.length - 1 - i) * 200),
        ]),
      ),
    );
    swayLoop.start();
    bobLoop.start();
    roadLoop.start();
    dotLoops.forEach(l => l.start());
    return () => {
      swayLoop.stop();
      bobLoop.stop();
      roadLoop.stop();
      dotLoops.forEach(l => l.stop());
    };
  }, [sway, bob, road, dots]);

  // Dashes slide DOWN by one cycle then reset — bus appears to move forward.
  const roadShift = road.interpolate({inputRange: [0, 1], outputRange: [0, DASH_CYCLE]});
  // Subtle steering sway around the right-lane offset — keeps the bus alive.
  const busSway = sway.interpolate({
    inputRange: [-1, 1],
    outputRange: [busOffsetX - 4, busOffsetX + 4],
  });
  // Gentle vertical bob — the bus feels like it's rolling over the road.
  const busBob = bob.interpolate({inputRange: [0, 1], outputRange: [0, -5]});

  return (
    <View style={s.csWrap}>
      <View style={[s.csStage, {height: stageH}]}>
        {/* Vertical road: solid white edge lines + downward-flowing centre line */}
        <View style={[s.csRoad, {width: roadW}]}>
          <View style={[s.csEdge, s.csEdgeLeft]} />
          <View style={[s.csEdge, s.csEdgeRight]} />
          <Animated.View
            style={[
              s.csDashes,
              {top: -DASH_CYCLE, transform: [{translateY: roadShift}]},
            ]}>
            {Array.from({length: dashCount}).map((_, i) => (
              <View key={i} style={s.csDash} />
            ))}
          </Animated.View>
        </View>
        {/* Bus sits centred on the lane */}
        <Animated.View style={[s.csBus, {transform: [{translateX: busSway}, {translateY: busBob}]}]}>
          <Image
            source={BUS_IMAGES.default}
            style={{width: busW, height: busH}}
            resizeMode="contain"
          />
        </Animated.View>
      </View>

      <View style={s.csBadge}>
        <Ionicons name="time-outline" size={14} color="#1B6B7B" />
        <Text style={s.csBadgeText}>{t('BUS_ROUTE_SCREEN.COMING_SOON_TITLE')}</Text>
        <View style={s.csDots}>
          {dots.map((v, i) => (
            <Animated.View
              key={i}
              style={[
                s.csDotPulse,
                {
                  opacity: v.interpolate({inputRange: [0, 1], outputRange: [0.3, 1]}),
                  transform: [{scale: v.interpolate({inputRange: [0, 1], outputRange: [1, 1.55]})}],
                },
              ]}
            />
          ))}
        </View>
      </View>

      <Text style={s.csSub}>{t('BUS_ROUTE_SCREEN.COMING_SOON_SUB')}</Text>
    </View>
  );
};

/** Pages of bus routes a guest sees before being asked to sign in (as the server). */
const GUEST_PAGES = 2;
/** The server's page size for route lists. */
const PAGE_SIZE = 15;

const BusRouteList = ({navigation}) => {
  const {t} = useTranslation();
  const insets = useSafeAreaInsets();
  const {modal: connectivityModal, ensureOnline} = useConnectivityGate();
  const {show: showGuestPopup, modal: guestModal} = useGuestGate(navigation);

  const [list, setList] = useState([]);
  // The server's count of every route, not the length of what has loaded:
  // the list pages in 30 at a time, so `list.length` said "30 routes".
  const [total, setTotal] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);

  const listRef = useRef([]);
  const currentPageRef = useRef(1);
  const askedAtRef = useRef(null);
  const lastPageRef = useRef(null);
  const isLoadingMoreRef = useRef(false);
  const isMounted = useRef(true);
  const autoLoadedRef = useRef(false);

  useGoBackHandler(navigation);

  useEffect(() => {
    checkLogin(navigation);
    init();
    return () => {
      isMounted.current = false;
    };
  }, []);

  // Every route from the timetable saved on the phone (TK-11), on one page.
  // A guest gets the same two pages the server gives them, then the popup.
  const showFromPhone = async () => {
    const local = await allRoutes(clockOf(new Date()));
    if (!local || !isMounted.current) {
      return false;
    }
    const all = local.data.data.data;
    const guest = await isGuestUser();
    const pageData = guest ? all.slice(0, GUEST_PAGES * PAGE_SIZE) : all;
    listRef.current = pageData;
    setList(pageData);
    setTotal(all.length);
    currentPageRef.current = guest ? GUEST_PAGES : 1;
    lastPageRef.current = pageData.length < all.length ? GUEST_PAGES + 1 : currentPageRef.current;
    setIsLoading(false);
    return true;
  };

  const init = async () => {
    // No connection, or offline mode: the phone's timetable, with no "go
    // online" prompt. Without one on the phone, as before.
    const net = await NetInfo.fetch();
    const mode = await AsyncStorage.getItem('mode').catch(() => null);
    if ((!net.isConnected || mode === 'false') && (await showFromPhone())) {
      return;
    }

    const cached = await getFromStorage(t('STORAGE.BUS_ROUTES_RESPONSE'));
    if (cached) {
      try {
        const parsed = JSON.parse(cached);
        const paginatedData = parsed?.data?.data;
        const pageData = paginatedData?.data;
        if (Array.isArray(pageData) && pageData.length > 0 && isMounted.current) {
          listRef.current = pageData;
          setList(pageData);
          currentPageRef.current = paginatedData?.current_page ?? 1;
          lastPageRef.current = paginatedData?.last_page ?? null;
          setTotal(paginatedData?.total ?? null);
          setIsLoading(false);
        }
      } catch (e) { log.warn("[caught]", e); }
    }

    // Routes need live data — gate the network fetch by mode/connectivity.
    // (Cached routes above are still shown; offline → "Go Online" popup.)
    ensureOnline(async () => {
      await fetchRoutes(false);

      setTimeout(() => {
        if (
          !autoLoadedRef.current &&
          lastPageRef.current !== null &&
          lastPageRef.current > 1 &&
          isMounted.current &&
          !isLoadingMoreRef.current
        ) {
          autoLoadedRef.current = true;
          fetchRoutes(true);
        }
      }, 50);
    });
  };

  const fetchRoutes = async (loadMore = false) => {
    const page = loadMore ? currentPageRef.current + 1 : 1;

    if (loadMore) {
      isLoadingMoreRef.current = true;
      setIsLoadingMore(true);
    } else {
      setIsLoading(true);
    }

    // One time for the whole list, so later pages keep today's buses first
    // and tomorrow's after in the same places.
    if (!loadMore) {
      askedAtRef.current = localDateTime();
    }

    try {
      const res = await comnPost(
        `v2/routes?page=${page}`,
        {datetime: askedAtRef.current},
        navigation,
      );
      if (!isMounted.current) return;

      // The server can't be reached: the timetable saved on the phone.
      if (!res?.data?.success && !loadMore && (await showFromPhone())) {
        return;
      }

      if (res?.data?.success) {
        const pageData = res.data.data?.data || [];
        const last = res.data.data?.last_page ?? 1;
        const current = res.data.data?.current_page ?? 1;
        setTotal(res.data.data?.total ?? null);

        if (loadMore) {
          const existingIds = new Set(listRef.current.map(r => r.id));
          const unique = pageData.filter(r => !existingIds.has(r.id));
          const merged = [...listRef.current, ...unique];
          listRef.current = merged;
          setList(merged);
        } else {
          listRef.current = pageData;
          setList(pageData);
          saveToStorage(t('STORAGE.BUS_ROUTES_RESPONSE'), JSON.stringify(res));
        }

        currentPageRef.current = current;
        lastPageRef.current = last;
      }
    } catch (e) { log.warn("[caught]", e); }
    finally {
      if (isMounted.current) {
        setIsLoading(false);
        setIsLoadingMore(false);
        isLoadingMoreRef.current = false;
      }
    }
  };

  const loadMore = async () => {
    if (
      !isLoadingMoreRef.current &&
      lastPageRef.current &&
      currentPageRef.current < lastPageRef.current
    ) {
      if (currentPageRef.current >= GUEST_PAGES && (await isGuestUser())) {
        showGuestPopup(t('GUEST_GATE.MORE_ROUTES'));
        return;
      }
      // Offline mode → prompt to go online before loading the next page.
      ensureOnline(() => fetchRoutes(true));
    }
  };

  const openRoute = useCallback(
    item => navigateTo(navigation, t('SCREEN.ROUTES_LIST'), {item}),
    [navigation, t],
  );

  // The same card as the route's own page and the bus search (RouteCard).
  const renderItem = useCallback(
    ({item}) => <RouteCard route={item} onPress={openRoute} style={s.card} />,
    [openRoute],
  );

  return (
    <View style={s.root}>
      <SystemBars style="light" />

      <LinearGradient
        colors={['#0D3D4A', '#1A3320']}
        start={{x: 0, y: 0}}
        end={{x: 1, y: 1}}
        style={[s.header, {paddingTop: insets.top + 10}]}>
        <View style={s.headerRow}>
          <TouchableOpacity
            style={s.backBtn}
            onPress={() => backPage(navigation)}
            activeOpacity={0.8}
            hitSlop={{top: 8, bottom: 8, left: 8, right: 8}}>
            <Ionicons name="arrow-back" size={20} color="#fff" />
          </TouchableOpacity>
          <View style={s.headerTextWrap}>
            <Text style={s.headerTitle}>{t('BUS_ROUTE_SCREEN.TITLE')}</Text>
            {!isLoading && list.length > 0 && (
              <Text style={s.headerSubtitle}>
                {total ?? list.length} {t('BUS_ROUTE_SCREEN.ROUTES_AVAILABLE')}
              </Text>
            )}
          </View>
          <TouchableOpacity
            style={s.filterBtn}
            onPress={() => navigateTo(navigation, t('SCREEN.ROUTES'))}
            activeOpacity={0.85}
            hitSlop={{top: 8, bottom: 8, left: 8, right: 8}}>
            <Ionicons name="options-outline" size={18} color="#fff" />
          </TouchableOpacity>
        </View>
        <View style={s.headerCurve} pointerEvents="none" />
      </LinearGradient>

      <FlatList
        data={list}
        extraData={list.length}
        keyExtractor={item => item.id.toString()}
        renderItem={renderItem}
        onEndReached={loadMore}
        onEndReachedThreshold={0.3}
        // Loading: the header is already there, and cards the size of the
        // real ones hold their place, so nothing jumps when the routes land.
        ListEmptyComponent={
          isLoading ? <RouteListSkeleton count={5} cardStyle={s.card} /> : <ComingSoon />
        }
        ListFooterComponent={
          isLoadingMore ? (
            <View style={s.footer}>
              <ActivityIndicator size="small" color="#1B6B7B" />
            </View>
          ) : null
        }
        contentContainerStyle={[
          s.listContent,
          list.length === 0 && !isLoading && s.emptyContainer,
        ]}
        showsVerticalScrollIndicator={false}
      />
      {connectivityModal}
      <AskInMarathiButton cat="bus" />
      {guestModal}
    </View>
  );
};

const s = StyleSheet.create(scaleFontSizes({
  root: {flex: 1, backgroundColor: '#FAF7F0'},
  header: {
    paddingHorizontal: 20,
    paddingBottom: 48,
    position: 'relative',
    overflow: 'hidden',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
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
    color: '#FFFFFF',
    letterSpacing: 0.2,
  },
  headerSubtitle: {fontSize: 12, color: '#B8E4EA', opacity: 0.9, marginTop: 2},
  filterBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  headerCurve: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 36,
    backgroundColor: '#FAF7F0',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
  },
  listContent: {paddingHorizontal: 20, paddingVertical: 12},
  list: {flex: 1},

  emptyContainer: {flexGrow: 1, justifyContent: 'center'},

  // ── Coming soon (empty state) ──
  csWrap: {alignItems: 'center', justifyContent: 'center', paddingVertical: 50, paddingHorizontal: 24},
  csStage: {
    width: '100%',
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 28,
  },
  // Vertical black road lane behind the bus (height fills the stage)
  csRoad: {
    height: '100%',
    borderRadius: 12,
    backgroundColor: '#262626',
    overflow: 'hidden',
    alignItems: 'center',
  },
  // Solid white road edge lines
  csEdge: {
    position: 'absolute',
    top: 12,
    bottom: 12,
    width: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.55)',
  },
  csEdgeLeft: {left: 14},
  csEdgeRight: {right: 14},
  // Column of white centre-line dashes that scroll downward
  csDashes: {position: 'absolute', alignItems: 'center'},
  csDash: {
    width: 6,
    height: DASH_H,
    borderRadius: 3,
    backgroundColor: '#FFFFFF',
    marginBottom: DASH_GAP,
  },
  // Bus overlays the lane, centred horizontally and nudged slightly upward
  csBus: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: 56,
    zIndex: 2,
  },
  csBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: 'rgba(27,107,123,0.10)',
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 22,
    marginBottom: 12,
  },
  csBadgeText: {fontSize: 15, fontWeight: '700', color: '#1B6B7B', letterSpacing: 0.3},
  csDots: {flexDirection: 'row', alignItems: 'center', gap: 4, marginLeft: 2},
  csDotPulse: {width: 5, height: 5, borderRadius: 3, backgroundColor: '#1B6B7B'},
  csSub: {fontSize: 13.5, color: '#78716C', textAlign: 'center', lineHeight: 20, paddingHorizontal: 16},

  card: {marginBottom: 12},

  footer: {paddingVertical: 16, alignItems: 'center'},
}));

export default BusRouteList;
