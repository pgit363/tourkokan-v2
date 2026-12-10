import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  ActivityIndicator,
  Animated,
  FlatList,
  Image,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import {SystemBars} from 'react-native-edge-to-edge';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import LinearGradient from 'react-native-linear-gradient';
import NetInfo from '@react-native-community/netinfo';
import Ionicons from 'react-native-vector-icons/Ionicons';
import {connect} from 'react-redux';
import {useTranslation} from 'react-i18next';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {useFocusEffect} from '@react-navigation/native';
import {
  comnPost,
  getFromStorage,
  saveToStorage,
} from '../../Services/Api/CommonServices';
import {setLoader, setMode} from '../../Reducers/CommonActions';
import {useGuestGate, isGuestUser} from '../../Components/Common/GuestGateModal';
import {
  backPage,
  checkLogin,
  formatClock,
  goBackHandler,
  navigateTo,
} from '../../Services/CommonMethods';
import Banner, {footerBannerHeight} from '../../Components/Customs/Banner';
import {useRoutesOfflineGate} from '../../Components/Common/RoutesOfflineGate';
import {createLogger} from '../../Services/Logger';
import {scaleFontSizes} from '../../Services/responsive';

const log = createLogger('AllRoutesSearch');

// ─── Constants ────────────────────────────────────────────────────────────────


const C = {
  oceanDeep: '#0D3D4A',
  oceanMid: '#1B6B7B',
  forestDeep: '#1A3320',
  sandMid: '#C4972A',
  sandPale: '#FBF3DC',
  cream: '#FAF7F0',
  white: '#FFFFFF',
  textDark: '#1C1917',
  textMid: '#44403C',
  textLight: '#78716C',
  offlineBg: '#FEF3CD',
  offlineBorder: '#F59E0B',
  offlineText: '#92400E',
};

const RECENT_KEY = 'recent_routes';
const MAX_RECENT = 5;

// ─── Bus image map (static requires for Metro bundler) ────────────────────────

const BUS_IMAGES = {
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

const getBusImage = (typeName = '') => {
  const n = typeName.toLowerCase();
  if (n.includes('shivshahi')) return BUS_IMAGES.shivshahi;
  if (n.includes('semi luxury') || n.includes('hirkani semi'))
    return BUS_IMAGES.hirkaniSemi;
  if (n.includes('hirkani')) return BUS_IMAGES.hirkani;
  if (n.includes('volvo')) return BUS_IMAGES.volvo;
  if (n.includes('shivnery')) return BUS_IMAGES.shivnery;
  if (n.includes('ashwamedh')) return BUS_IMAGES.ashwamedh;
  if (n.includes('sheetal')) return BUS_IMAGES.sheetal;
  if (n.includes('night')) return BUS_IMAGES.nightExpress;
  if (n.includes('day ordinary') || (n.includes('day') && n.includes('ordinary')))
    return BUS_IMAGES.dayOrdinary;
  return BUS_IMAGES.default;
};

const getBadgeColor = (metaData = '') => {
  try {
    const parsed = JSON.parse(metaData);
    return parsed?.[0]?.color_code || C.oceanMid;
  } catch {
    return C.oceanMid;
  }
};

// ─── Shimmer hook ─────────────────────────────────────────────────────────────

const useShimmer = () => {
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(anim, {toValue: 1, duration: 800, useNativeDriver: true}),
        Animated.timing(anim, {toValue: 0, duration: 800, useNativeDriver: true}),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [anim]);
  return anim.interpolate({inputRange: [0, 1], outputRange: [0.35, 0.82]});
};

// ─── Skeleton ─────────────────────────────────────────────────────────────────

const SkeletonCard = ({opacity}) => (
  <Animated.View style={[sk.card, {opacity}]}>
    {/* Type bar skeleton */}
    <View style={sk.typeBar} />
    {/* Body */}
    <View style={sk.body}>
      <View style={sk.headerRow}>
        <View style={sk.icon} />
        <View style={sk.titleBlock}>
          <View style={sk.titleLine} />
          <View style={sk.titleLineSm} />
        </View>
      </View>
      <View style={sk.divider} />
      <View style={sk.statsRow}>
        <View style={sk.statBlock} />
        <View style={sk.statBlock} />
        <View style={sk.statBlock} />
      </View>
    </View>
  </Animated.View>
);

const SkeletonList = () => {
  const opacity = useShimmer();
  return (
    <>
      {Array.from({length: 5}).map((_, i) => (
        <SkeletonCard key={i} opacity={opacity} />
      ))}
    </>
  );
};

const sk = StyleSheet.create(scaleFontSizes({
  card: {
    backgroundColor: C.white,
    borderRadius: 18,
    marginHorizontal: 20,
    marginBottom: 12,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: 'rgba(0,0,0,0.07)',
  },
  typeBar: {height: 34, backgroundColor: '#E5E7EB'},
  body: {padding: 16},
  headerRow: {flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12},
  icon: {width: 82, height: 82, borderRadius: 8, backgroundColor: '#F3F4F6'},
  titleBlock: {flex: 1, gap: 8},
  titleLine: {height: 16, width: '75%', backgroundColor: '#E5E7EB', borderRadius: 7},
  titleLineSm: {height: 14, width: '55%', backgroundColor: '#F3F4F6', borderRadius: 7},
  divider: {height: 1, backgroundColor: '#F3F4F6', marginBottom: 12},
  statsRow: {flexDirection: 'row', gap: 8},
  statBlock: {flex: 1, height: 40, backgroundColor: '#F3F4F6', borderRadius: 10},
}));

// ─── Route Card ───────────────────────────────────────────────────────────────

/** A timetable time as "10:40 AM", or null — 00:00 is how a missing time was imported. */
const clock = (value, t) =>
  value && !/^00:00(:00)?$/.test(String(value)) ? formatClock(value, t) : null;

const duration = (minutes, t) => {
  if (minutes == null) {
    return null;
  }
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) {
    return t('ALL_ROUTES_SCREEN.DURATION_M', {m});
  }
  return m
    ? t('ALL_ROUTES_SCREEN.DURATION_HM', {h, m})
    : t('ALL_ROUTES_SCREEN.DURATION_H', {h});
};

/**
 * The traveller's own ride on this route: where they get on and off, and when.
 * The card used to show only the route from its origin to its terminus, with
 * the origin's departure — useless to someone boarding mid-way.
 */
const Journey = ({journey, t}) => {
  const between = [
    duration(journey.minutes, t),
    journey.stops === 1
      ? t('ALL_ROUTES_SCREEN.ONE_STOP', {count: 1})
      : t('ALL_ROUTES_SCREEN.N_STOPS', {count: journey.stops}),
    journey.distance != null ? `${parseFloat(journey.distance).toFixed(1)} km` : null,
  ].filter(Boolean);

  return (
    <View style={s.journey}>
      <Text style={s.journeyEyebrow}>{t('ALL_ROUTES_SCREEN.YOUR_JOURNEY')}</Text>
      <View style={s.journeyRow}>
        <View style={s.journeyEnd}>
          <Text style={s.journeyTime}>{clock(journey.from?.time, t) || '—'}</Text>
          <Text style={s.journeyStop} numberOfLines={2}>
            {journey.from?.name}
          </Text>
        </View>
        <View style={s.journeyMid}>
          <View style={s.journeyTrack}>
            <View style={s.journeyDot} />
            <View style={s.journeyLine} />
            <Ionicons name="bus" size={14} color={C.oceanMid} />
            <View style={s.journeyLine} />
            <View style={[s.journeyDot, s.journeyDotEnd]} />
          </View>
          <Text style={s.journeyBetween} numberOfLines={2}>
            {between.join(' · ')}
          </Text>
        </View>
        <View style={[s.journeyEnd, s.journeyEndRight]}>
          <Text style={[s.journeyTime, s.textRight]}>
            {clock(journey.to?.time, t) || '—'}
          </Text>
          <Text style={[s.journeyStop, s.textRight]} numberOfLines={2}>
            {journey.to?.name}
          </Text>
        </View>
      </View>
    </View>
  );
};

const RouteCard = ({item, onPress, t}) => {
  const busImage = getBusImage(item?.bus_type?.type || '');
  const badgeColor = getBadgeColor(item?.bus_type?.meta_data || '');
  const routeName = `${item?.source_place?.name || ''} → ${item?.destination_place?.name || ''}`;
  const stopsCount = item?.route_stops_count ?? item?.route_stops?.length ?? 0;
  const distance = item?.distance != null ? `${parseFloat(item.distance).toFixed(1)} km` : '—';
  const departure = clock(item?.start_time, t) || '—';
  const busType = item?.bus_type?.type || '';
  const journey = item?.journey;
  const routeTimes = [clock(item?.start_time, t), clock(item?.end_time, t)]
    .filter(Boolean)
    .join(' – ');

  return (
    <TouchableOpacity
      style={s.card}
      onPress={onPress}
      activeOpacity={0.75}>

      {/* ── Colored type bar at top (mirrors old RouteHeadCard bottom bar) ── */}
      <View style={[s.cardTypeBar, {backgroundColor: badgeColor}]}>
        <Text style={s.cardTypeBarText}>{busType}</Text>
      </View>

      {/* ── Searched between two stops: their ride first, the whole route below ── */}
      {journey ? (
        <View style={s.cardBody}>
          <Journey journey={journey} t={t} />
          <View style={s.fullRoute}>
            <Image source={busImage} style={s.fullRouteIcon} resizeMode="contain" />
            <View style={s.fullRouteText}>
              <Text style={s.fullRouteLabel}>{t('ALL_ROUTES_SCREEN.FULL_ROUTE')}</Text>
              <Text style={s.fullRouteName} numberOfLines={2}>
                {routeName}
              </Text>
              <Text style={s.fullRouteMeta} numberOfLines={1}>
                {[
                  routeTimes,
                  distance !== '—' ? distance : null,
                  stopsCount === 1
                    ? t('ALL_ROUTES_SCREEN.ONE_STOP', {count: 1})
                    : t('ALL_ROUTES_SCREEN.N_STOPS', {count: stopsCount}),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            </View>
          </View>
        </View>
      ) : (
        <View style={s.cardBody}>
          {/* Bus icon + route name */}
          <View style={s.cardHeader}>
            <View style={s.busIconWrap}>
              <View style={s.busIconBg} />
              <Image source={busImage} style={s.busIcon} resizeMode="contain" />
            </View>
            <Text style={s.cardRouteName} numberOfLines={2}>{routeName}</Text>
          </View>

          {/* Divider */}
          <View style={s.cardDivider} />

          {/* Stats row */}
          <View style={s.statsRow}>
            <View style={s.statItem}>
              <Text style={s.statValue}>{distance}</Text>
              <Text style={s.statLabel}>{t('ALL_ROUTES_SCREEN.DISTANCE')}</Text>
            </View>
            <View style={s.statDivider} />
            <View style={s.statItem}>
              <Text style={s.statValue}>{stopsCount}</Text>
              <Text style={s.statLabel}>{t('ALL_ROUTES_SCREEN.STOPS')}</Text>
            </View>
            <View style={s.statDivider} />
            <View style={s.statItem}>
              <Text style={s.statValue}>{departure}</Text>
              <Text style={s.statLabel}>{t('ALL_ROUTES_SCREEN.DEPARTURE')}</Text>
            </View>
          </View>
        </View>
      )}
    </TouchableOpacity>
  );
};

// ─── Main Component ────────────────────────────────────────────────────────────

const AllRoutesSearch = ({navigation, route, ...props}) => {
  const {t} = useTranslation();
  const {modal: offlineModal} = useRoutesOfflineGate({
    mode: props.mode,
    onModeChange: props.setMode,
  });
  const {width: winW} = useWindowDimensions();
  // adBannerOuter has marginHorizontal:20 → inner width = winW - 40
  const bannerW = winW - 40;
  const insets = useSafeAreaInsets();

  const source = route?.params?.source;
  const destination = route?.params?.destination;

  const [list, setList] = useState([]);
  // The server's count of matching routes — see BusRouteList.
  const [total, setTotal] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const {show: showGuestPopup, modal: guestModal} = useGuestGate(navigation);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [isOffline, setIsOffline] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [lastPage, setLastPage] = useState(null);
  const [bannerObject, setBannerObject] = useState({});
  const isMounted = useRef(true);
  const currentPageRef = useRef(1);
  const lastPageRef = useRef(null);
  const isLoadingMoreRef = useRef(false);
  const listRef = useRef([]);

  // ── Init ───────────────────────────────────────────────────────────────────

  useEffect(() => {
    const backHandler = goBackHandler(navigation);
    checkLogin(navigation);

    const init = async () => {
      const netState = await NetInfo.fetch();
      setIsOffline(!netState.isConnected);
      await loadBanner();

      // Show cached data immediately — no long skeleton wait
      let cacheLoaded = false;
      const cached = await getFromStorage(t('STORAGE.ROUTES_RESPONSE'));
      if (cached) {
        try {
          const parsed = JSON.parse(cached);
          const paginatedData = parsed?.data?.data;
          const pageData = paginatedData?.data;
          if (Array.isArray(pageData) && pageData.length > 0 && isMounted.current) {
            const cachedCurrent = paginatedData?.current_page ?? 1;
            const cachedLast = paginatedData?.last_page ?? null;
            listRef.current = pageData;
            setList(pageData);
            setTotal(paginatedData?.total ?? null);
            setCurrentPage(cachedCurrent);
            setLastPage(cachedLast);
            currentPageRef.current = cachedCurrent;
            lastPageRef.current = cachedLast;
            setIsLoading(false);
            cacheLoaded = true;
          }
        } catch (e) { log.warn("[caught]", e); }
      }

      // Fetch fresh from API
      await fetchRoutes(false);

      // First load only: onEndReached doesn't fire on the very first FlatList mount
      // (React Native VirtualizedList quirk — works on remount/restart via cache path).
      // Explicitly trigger page 2 here so first load behaves like restart.
      if (!cacheLoaded && isMounted.current && !isLoadingMoreRef.current
          && lastPageRef.current !== null && lastPageRef.current > 1) {
        fetchRoutes(true);
      }
    };
    init();

    return () => {
      isMounted.current = false;
      backHandler.remove();
    };
  }, []);

  // Re-search if language changed
  useFocusEffect(
    useCallback(() => {
      const checkLangChange = async () => {
        const changed = await AsyncStorage.getItem('isLangChanged');
        if (changed === 'true') fetchRoutes(false);
      };
      checkLangChange();
    }, []),
  );

  const loadBanner = async () => {
    try {
      const raw = await getFromStorage(t('STORAGE.LANDING_RESPONSE'));
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.banners && isMounted.current) setBannerObject(parsed.banners);
      }
    } catch (e) { log.warn("[caught]", e); }
  };

  // ── API ────────────────────────────────────────────────────────────────────

  const fetchRoutes = async (loadMore = false) => {
    AsyncStorage.setItem('isLangChanged', 'false');
    const page = loadMore ? currentPageRef.current + 1 : 1;

    if (loadMore) {
      isLoadingMoreRef.current = true;
      setIsLoadingMore(true);
    } else {
      setIsLoading(true);
    }

    const payload = {
      source_place_id: source?.id,
      destination_place_id: destination?.id,
    };

    try {
      const res = await comnPost(`v2/routes?page=${page}`, payload, navigation);
      if (!isMounted.current) return;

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
          saveToStorage(t('STORAGE.ROUTES_RESPONSE'), JSON.stringify(res));

          // Save to recent routes for MSRTCSearch history
          if (source?.id && destination?.id) {
            try {
              const raw = await AsyncStorage.getItem(RECENT_KEY);
              const existing = raw ? JSON.parse(raw) : [];
              const entry = {
                sourceId: source.id,
                sourceName: source.name,
                destId: destination.id,
                destName: destination.name,
                ts: Date.now(),
              };
              // Remove duplicate same route then prepend
              const filtered = existing.filter(
                r => !(r.sourceId === entry.sourceId && r.destId === entry.destId),
              );
              await AsyncStorage.setItem(
                RECENT_KEY,
                JSON.stringify([entry, ...filtered].slice(0, MAX_RECENT)),
              );
            } catch (e) { log.warn("[caught]", e); }
          }
        }
        setCurrentPage(current);
        setLastPage(last);
        currentPageRef.current = current;
        lastPageRef.current = last;
      }
    } catch {
      // If first load failed, try cache
      if (!loadMore) {
        try {
          const cached = await getFromStorage(t('STORAGE.ROUTES_RESPONSE'));
          if (cached && isMounted.current) {
            const parsed = JSON.parse(cached);
            const pageData = parsed?.data?.data?.data;
            if (Array.isArray(pageData)) {
              setList(pageData);
              setTotal(parsed?.data?.data?.total ?? null);
              setIsOffline(true);
            }
          }
        } catch (e) { log.warn("[caught]", e); }
      }
    } finally {
      if (isMounted.current) {
        setIsLoading(false);
        setIsLoadingMore(false);
        isLoadingMoreRef.current = false;
      }
    }
  };

  const onEndReached = async () => {
    if (
      !isLoadingMoreRef.current &&
      lastPageRef.current &&
      currentPageRef.current < lastPageRef.current
    ) {
      if (currentPageRef.current >= 2 && (await isGuestUser())) {
        showGuestPopup('Login to explore more routes beyond page 2.');
        return;
      }
      fetchRoutes(true);
    }
  };

  const onScrollEnd = useCallback(({nativeEvent}) => {
    const {layoutMeasurement, contentOffset, contentSize} = nativeEvent;
    const isNearBottom =
      layoutMeasurement.height + contentOffset.y >= contentSize.height - 100;
    if (
      isNearBottom &&
      !isLoadingMoreRef.current &&
      lastPageRef.current &&
      currentPageRef.current < lastPageRef.current
    ) {
      fetchRoutes(true);
    }
  }, []);

  const openRouteDetail = useCallback(
    item => navigateTo(navigation, t('SCREEN.ROUTES_LIST'), {item}),
    [navigation, t],
  );

  // ── Render helpers ─────────────────────────────────────────────────────────

  const hasBannerFooter = bannerObject?.ROUTE_LIST_FOOTER?.length > 0;
  const hasBannerMiddle = bannerObject?.ROUTE_LIST_MIDDLE?.length > 0;

  const headerTitle =
    source?.name && destination?.name
      ? `${source.name} → ${destination.name}`
      : t('HEADER.ROUTES');

  const ListHeader = () => (
    <>
      {isOffline && (
        <View style={s.offlineBanner}>
          <Ionicons name="cloud-offline-outline" size={15} color={C.offlineText} />
          <Text style={s.offlineText}>{t('ALL_ROUTES_SCREEN.OFFLINE_MSG')}</Text>
        </View>
      )}
    </>
  );

  const ListFooter = () => (
    <>
      {isLoadingMore && (
        <View style={s.loadMoreRow}>
          <ActivityIndicator size="small" color={C.oceanMid} />
          <Text style={s.loadMoreText}>{t('ALL_ROUTES_SCREEN.LOADING_MORE')}</Text>
        </View>
      )}
      {hasBannerFooter && (
        <View style={s.adBannerOuter}>
          <View style={s.adLabelBadge}>
            <Text style={s.adLabelText}>{t('HOME.AD_LABEL')}</Text>
          </View>
          <View style={s.bannerWrap}>
            <Banner
              bannerImages={bannerObject.ROUTE_LIST_FOOTER}
              width={bannerW}
              minHeight={footerBannerHeight(bannerW)}
            />
          </View>
        </View>
      )}
      <View style={{height: insets.bottom + 24}} />
    </>
  );

  const renderEmpty = () => {
    if (isLoading) return null;
    return (
      <View style={s.emptyWrap}>
        <Text style={s.emptyIcon}>🚌</Text>
        <Text style={s.emptyTitle}>{t('ALL_ROUTES_SCREEN.NO_ROUTES')}</Text>
        <Text style={s.emptySub}>{t('ALL_ROUTES_SCREEN.NO_ROUTES_SUB')}</Text>
      </View>
    );
  };

  const renderItem = useCallback(
    ({item, index}) => (
      <>
        <RouteCard item={item} onPress={() => openRouteDetail(item)} t={t} />
        {index === 4 && hasBannerMiddle && (
          <View style={s.adBannerOuter}>
            <View style={s.adLabelBadge}>
              <Text style={s.adLabelText}>{t('HOME.AD_LABEL')}</Text>
            </View>
            <View style={s.bannerWrap}>
              <Banner
                bannerImages={bannerObject.ROUTE_LIST_MIDDLE}
                width={bannerW}
              />
            </View>
          </View>
        )}
      </>
    ),
    [openRouteDetail, t, hasBannerMiddle, bannerObject],
  );

  // ── JSX ────────────────────────────────────────────────────────────────────

  return (
    <View style={s.root}>
      <SystemBars style="light" />

      {/* ── Header ── */}
      <LinearGradient
        colors={[C.oceanDeep, C.forestDeep]}
        start={{x: 0, y: 0}}
        end={{x: 1, y: 1}}
        style={[s.header, {paddingTop: insets.top + 10}]}>

        <TouchableOpacity
          style={s.backBtn}
          onPress={() => backPage(navigation)}
          activeOpacity={0.8}
          hitSlop={{top: 8, bottom: 8, left: 8, right: 8}}>
          <Ionicons name="arrow-back" size={20} color={C.white} />
        </TouchableOpacity>

        <Text style={s.headerTitle} numberOfLines={2}>{headerTitle}</Text>
        {!isLoading && (
          <Text style={s.headerSubtitle}>
            {total ?? list.length} {t('ALL_ROUTES_SCREEN.ROUTES_AVAILABLE')}
          </Text>
        )}

        <View style={s.headerCurve} pointerEvents="none" />
      </LinearGradient>

      {/* ── List ── */}
      {isLoading ? (
        <FlatList
          style={s.list}
          contentContainerStyle={s.listContent}
          data={[]}
          renderItem={null}
          ListHeaderComponent={<SkeletonList />}
          showsVerticalScrollIndicator={false}
        />
      ) : (
        <FlatList
          style={s.list}
          contentContainerStyle={[
            s.listContent,
            list.length === 0 && s.emptyContainer,
          ]}
          data={list}
          extraData={list.length}
          keyExtractor={item => item.id.toString()}
          renderItem={renderItem}
          onEndReached={onEndReached}
          onEndReachedThreshold={0.3}
          onMomentumScrollEnd={onScrollEnd}
          onScrollEndDrag={onScrollEnd}
          ListHeaderComponent={<ListHeader />}
          ListFooterComponent={<ListFooter />}
          ListEmptyComponent={renderEmpty}
          windowSize={5}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        />
      )}
      {guestModal}
      {offlineModal}
    </View>
  );
};

// ─── Styles ────────────────────────────────────────────────────────────────────

const s = StyleSheet.create(scaleFontSizes({
  root: {flex: 1, backgroundColor: C.cream},

  // Header
  header: {
    paddingHorizontal: 20,
    paddingBottom: 48,
    position: 'relative',
    overflow: 'hidden',
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: C.white,
    letterSpacing: 0.2,
    marginBottom: 4,
  },
  headerSubtitle: {
    fontSize: 12,
    color: '#B8E4EA',
    opacity: 0.9,
  },
  headerCurve: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 36,
    backgroundColor: C.cream,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
  },

  // List
  list: {flex: 1},
  listContent: {paddingTop: 12},
  emptyContainer: {flex: 1},

  // Offline banner
  offlineBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 20,
    marginBottom: 12,
    padding: 12,
    backgroundColor: C.offlineBg,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: C.offlineBorder,
  },
  offlineText: {
    flex: 1,
    fontSize: 12,
    color: C.offlineText,
    fontWeight: '500',
  },

  // Route card
  card: {
    backgroundColor: C.white,
    borderRadius: 18,
    marginHorizontal: 20,
    marginBottom: 12,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: 'rgba(0,0,0,0.10)',
    ...Platform.select({
      ios: {
        shadowColor: '#0D3D4A',
        shadowOffset: {width: 0, height: 4},
        shadowOpacity: 0.1,
        shadowRadius: 14,
      },
    }),
  },
  // Rounded to the border's inner edge — see BusRouteList's cardTypeBar.
  cardTypeBar: {
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderTopLeftRadius: 16.5,
    borderTopRightRadius: 16.5,
  },
  cardTypeBarText: {
    fontSize: 11,
    fontWeight: '700',
    color: C.white,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  cardBody: {
    padding: 12,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 8,
  },
  busIconWrap: {
    width: 80,
    height: 80,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  busIconBg: {
    position: 'absolute',
    width: 63,
    height: 63,
    borderRadius: 16,
    backgroundColor: 'rgba(27,107,123,0.10)',
  },
  busIcon: {width: 82, height: 82},
  cardRouteName: {
    flex: 1,
    fontSize: 17,
    fontWeight: '600',
    color: C.textDark,
    lineHeight: 23,
  },
  // Divider inside card
  cardDivider: {
    height: 1,
    backgroundColor: 'rgba(0,0,0,0.05)',
    marginBottom: 8,
  },

  // Stats
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  statItem: {
    flex: 1,
    alignItems: 'center',
  },
  statDivider: {
    width: 1,
    height: 28,
    backgroundColor: 'rgba(0,0,0,0.07)',
  },
  statValue: {
    fontSize: 14,
    fontWeight: '600',
    color: C.oceanMid,
    marginBottom: 2,
  },
  // ── The traveller's ride (searched between two stops) ──
  journey: {
    backgroundColor: 'rgba(27,107,123,0.07)',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 12,
  },
  journeyEyebrow: {
    fontSize: 10,
    fontWeight: '800',
    color: C.oceanMid,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 8,
    textAlign: 'left',
  },
  journeyRow: {flexDirection: 'row', alignItems: 'flex-start', gap: 8},
  journeyEnd: {flex: 1, minWidth: 0},
  journeyEndRight: {alignItems: 'flex-end'},
  journeyTime: {
    fontSize: 19,
    fontWeight: '800',
    color: C.textDark,
    lineHeight: 26,
    textAlign: 'left',
  },
  journeyStop: {
    fontSize: 13,
    fontWeight: '600',
    color: C.textMid,
    lineHeight: 18,
    marginTop: 2,
    textAlign: 'left',
  },
  textRight: {textAlign: 'right'},
  journeyMid: {flex: 1.1, alignItems: 'center', paddingTop: 8},
  journeyTrack: {flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch', gap: 3},
  journeyDot: {width: 7, height: 7, borderRadius: 4, backgroundColor: C.oceanMid},
  journeyDotEnd: {backgroundColor: C.white, borderWidth: 2, borderColor: C.oceanMid},
  journeyLine: {flex: 1, height: 2, borderRadius: 1, backgroundColor: 'rgba(27,107,123,0.35)'},
  journeyBetween: {
    fontSize: 11.5,
    fontWeight: '600',
    color: C.textMid,
    lineHeight: 16,
    marginTop: 6,
    textAlign: 'center',
  },
  // ── The whole route, under the ride ──
  fullRoute: {flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10, paddingHorizontal: 2},
  fullRouteIcon: {width: 44, height: 44, flexShrink: 0},
  fullRouteText: {flex: 1, minWidth: 0},
  fullRouteLabel: {
    fontSize: 10,
    color: C.textLight,
    textTransform: 'uppercase',
    letterSpacing: 0.3,
    textAlign: 'left',
  },
  fullRouteName: {
    fontSize: 13.5,
    fontWeight: '600',
    color: C.textDark,
    lineHeight: 19,
    textAlign: 'left',
  },
  fullRouteMeta: {fontSize: 11.5, color: C.textLight, lineHeight: 16, marginTop: 1, textAlign: 'left'},
  statLabel: {
    fontSize: 10,
    color: C.textLight,
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },

  // Load more footer
  loadMoreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 20,
  },
  loadMoreText: {fontSize: 13, color: C.textLight},

  // Empty state
  emptyWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 80,
  },
  emptyIcon: {fontSize: 48, marginBottom: 16},
  emptyTitle: {fontSize: 17, fontWeight: '700', color: C.textDark, marginBottom: 6},
  emptySub: {fontSize: 14, color: C.textLight, textAlign: 'center', paddingHorizontal: 32},

  // Banner — dashed outline matches MSRTCSearch ad-banner style
  adBannerOuter: {
    marginHorizontal: 20,
    marginTop: 16,
    backgroundColor: C.sandPale,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: C.sandMid,
    borderStyle: 'dashed',
    overflow: 'hidden',
    position: 'relative',
  },
  adLabelBadge: {
    position: 'absolute',
    top: 10,
    right: 10,
    zIndex: 10,
    backgroundColor: C.sandMid,
    borderRadius: 50,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  adLabelText: {
    fontSize: 10,
    fontWeight: '700',
    color: C.white,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  bannerWrap: {
    borderRadius: 16,
    overflow: 'hidden',
  },
}));

// ─── Redux ─────────────────────────────────────────────────────────────────────

const mapStateToProps = state => ({
  mode: state.commonState.mode,
  isLoading: state.commonState.isLoading,
});

const mapDispatchToProps = dispatch => ({
  setLoader: data => dispatch(setLoader(data)),
  setMode: data => dispatch(setMode(data)),
});

export default connect(mapStateToProps, mapDispatchToProps)(AllRoutesSearch);
