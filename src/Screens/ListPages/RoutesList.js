import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  Linking,
  Modal,
  Pressable,
  useWindowDimensions,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {SystemBars} from 'react-native-edge-to-edge';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import LinearGradient from 'react-native-linear-gradient';
import NetInfo from '@react-native-community/netinfo';
import Ionicons from 'react-native-vector-icons/Ionicons';
import {useTranslation} from 'react-i18next';
import {backPage, checkLogin, clockParts, useGoBackHandler, navigateTo} from '../../Services/CommonMethods';
import {comnPost, getFromStorage} from '../../Services/Api/CommonServices';
import Banner, {footerBannerHeight} from '../../Components/Customs/Banner';
import {useRoutesOfflineGate} from '../../Components/Common/RoutesOfflineGate';
import DataAccuracyNotice from '../../Components/Common/DataAccuracyNotice';
import {buildRouteContext} from '../../Services/reportContext';
import {createLogger} from '../../Services/Logger';
import RouteCard from '../../Components/Common/RouteCard';
import ClockText from '../../Components/Common/ClockText';
import {moderateScale, scaleFontSizes} from '../../Services/responsive';
import {kmValue, placeName, rideOnRoute, routeSpan, stopArrival, stopTime} from '../../Services/busTime';
import {routeStops} from '../../Services/Timetable/offlineTimetable';
import {noteTimetableView, plannerTownFor, shareRoute} from '../../Services/routeGrowth';
import STRING from '../../Services/Constants/STRINGS';
import {Shape, SkeletonGroup} from '../../Components/Common/Skeleton';
import StopAlertSheet from '../../Components/StopAlert/StopAlertSheet';
import StopAlertStrip from '../../Components/StopAlert/StopAlertStrip';
import {useStopAlert} from '../../Services/stopAlert/useStopAlert';

const log = createLogger('RoutesList');

// ─── Constants ────────────────────────────────────────────────────────────────

const C = {
  oceanDeep: '#0D3D4A',
  oceanMid: '#1B6B7B',
  oceanLight: '#4AABB8',
  oceanPale: '#E6F1F3',
  forestDeep: '#1A3320',
  forestMid: '#2E5C3A',
  sandMid: '#C4972A',
  amber: '#F2B84B',
  amberPale: '#FCF1DA',
  amberInk: '#7A5A0E',
  cream: '#FAF7F0',
  white: '#FFFFFF',
  textDark: '#1C1917',
  textMid: '#44403C',
  textLight: '#78716C',
  offlineBg: '#FEF3CD',
  offlineBorder: '#F59E0B',
  offlineText: '#92400E',
};

/**
 * The stop list's time column: wide enough for "12:20 AM" on one line, and
 * scaled with the text so it still is on a tablet. It also widens with the
 * system font size, up to MAX_FONT_SCALE; past that the time shrinks to fit
 * rather than wrap (ClockText).
 */
const TIME_COL = moderateScale(80);
const MAX_FONT_SCALE = 1.3;

// ─── Shimmer hook ─────────────────────────────────────────────────────────────

// ─── Skeleton Components ──────────────────────────────────────────────────────

const SkeletonTimelineRow = () => (
  <View style={sk.timelineRow}>
    <Shape style={sk.time} />
    <View style={sk.dotWrap}>
      <Shape style={sk.dot} />
      <Shape style={sk.line} />
    </View>
    <View style={sk.contentWrap}>
      <Shape style={sk.contentName} />
      <Shape style={sk.contentSub} />
    </View>
  </View>
);

const SkeletonList = () => {
  return (
    <SkeletonGroup style={sk.wrap}>
      {Array.from({length: 8}).map((_, i) => (
        <SkeletonTimelineRow key={i} />
      ))}
    </SkeletonGroup>
  );
};

const sk = StyleSheet.create(scaleFontSizes({
  wrap: {paddingTop: 18},
  timelineRow: {flexDirection: 'row', paddingHorizontal: 16, paddingVertical: 6},
  time: {width: TIME_COL - 18, height: 14, borderRadius: 7, backgroundColor: '#E5E7EB', marginTop: 4, marginRight: 10},
  dotWrap: {alignItems: 'center', width: 24},
  dot: {width: 14, height: 14, borderRadius: 7, backgroundColor: '#E5E7EB', marginTop: 4},
  line: {width: 2, flex: 1, backgroundColor: '#F3F4F6', marginTop: 4, minHeight: 30},
  contentWrap: {flex: 1, paddingBottom: 20, paddingLeft: 12, gap: 6},
  contentName: {height: 14, width: '55%', backgroundColor: '#E5E7EB', borderRadius: 7},
  contentSub: {height: 11, width: '35%', backgroundColor: '#F3F4F6', borderRadius: 6},
}));

// ─── The traveller's own ride ────────────────────────────────────────────────

/** A depot's name in the reader's language. */
const depotName = (depot, lang) => (lang === 'mr' && depot?.mr_name ? depot.mr_name : depot?.name);

/**
 * The ⋮ menu in the header: share the route, call the MSRTC depot that runs
 * it, report a correction. "Call" shows only when the depot has a number, which is entered in the admin panel; never a guessed one.
 */
const RouteMenu = ({open, anchor, onClose, onShare, onReport, depot, lang, t}) => {
  if (!open) return null;
  const phone = depot?.phone ? String(depot.phone).trim() : '';
  const name = depotName(depot, lang);
  const run = fn => () => {
    onClose();
    fn();
  };
  const openUrl = url => Linking.openURL(url).catch(e => log.warn('[depot] could not open', e));
  const items = [
    {key: 'share', icon: 'share-social-outline', label: t('ROUTES_LIST_SCREEN.MENU_SHARE'), onPress: onShare},
    !!phone && {
      key: 'call',
      icon: 'call-outline',
      label: t('ROUTES_LIST_SCREEN.MENU_CALL_DEPOT', {name}),
      sub: t('ROUTES_LIST_SCREEN.DEPOT_NOTE'),
      onPress: () => openUrl(`tel:${phone.replace(/[^\d+]/g, '')}`),
    },
    {key: 'report', icon: 'create-outline', label: t('ROUTES_LIST_SCREEN.MENU_REPORT'), onPress: onReport},
  ].filter(Boolean);

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <Pressable style={s.menuBackdrop} onPress={onClose}>
        <View style={[s.menu, {top: anchor.top, right: anchor.right}]}>
          {items.map((it, i) => (
            <TouchableOpacity
              key={it.key}
              style={[s.menuItem, i > 0 && s.menuItemLine]}
              onPress={run(it.onPress)}
              activeOpacity={0.7}
              accessibilityRole="menuitem">
              <Ionicons name={it.icon} size={19} color={C.oceanMid} />
              <View style={s.menuText}>
                <Text style={s.menuLabel} numberOfLines={2}>{it.label}</Text>
                {!!it.sub && <Text style={s.menuSub}>{it.sub}</Text>}
              </View>
            </TouchableOpacity>
          ))}
        </View>
      </Pressable>
    </Modal>
  );
};

const YourRide = ({board, alight, lang, t, onAlert}) => {
  const at = time => {
    const c = clockParts(time, t);
    return c ? ` · ${c.time} ${c.suffix}` : '';
  };
  return (
    <View style={yr.card}>
      <View style={yr.icon}>
        <Ionicons name="person" size={16} color={C.amberInk} />
      </View>
      <View style={yr.text}>
        <Text style={yr.eyebrow}>{t('ROUTES_LIST_SCREEN.YOUR_RIDE')}</Text>
        <Text style={yr.line} numberOfLines={2}>
          {t('ROUTES_LIST_SCREEN.BOARD_AT', {place: placeName(board?.site, lang) || '—'})}
          {at(stopTime(board))}
        </Text>
        {!!alight && (
          <Text style={yr.line} numberOfLines={2}>
            {t('ROUTES_LIST_SCREEN.GET_OFF_AT', {place: placeName(alight?.site, lang) || '—'})}
            {at(stopArrival(alight))}
          </Text>
        )}
      </View>
      {!!alight && !!onAlert && (
        <TouchableOpacity
          style={yr.alert}
          onPress={onAlert}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel={t('STOP_ALERT.SET', {stop: placeName(alight?.site, lang)})}>
          <Ionicons name="notifications-outline" size={15} color={C.white} />
          <Text style={yr.alertText}>{t('STOP_ALERT.SET_SHORT')}</Text>
        </TouchableOpacity>
      )}
    </View>
  );
};

const yr = StyleSheet.create(scaleFontSizes({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginHorizontal: 16,
    marginTop: 12,
    padding: 12,
    borderRadius: 16,
    backgroundColor: C.amberPale,
    borderWidth: 1,
    borderColor: 'rgba(196,151,42,0.28)',
  },
  icon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: C.amber,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {flex: 1, gap: 2},
  eyebrow: {fontSize: 10.5, fontWeight: '800', letterSpacing: 0.8, textTransform: 'uppercase', color: C.amberInk},
  line: {fontSize: 14, fontWeight: '700', color: C.textDark},
  alert: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#C42A2E',
  },
  alertText: {fontSize: 12.5, fontWeight: '800', color: C.white},
}));

// ─── Timeline ─────────────────────────────────────────────────────────────────

/**
 * One stop: its time on one line in its own column, a dot on the line, its
 * name and how far along the route it is. The traveller's own stretch is
 * drawn solid; the stops before and after it fade. The time is when the bus
 * leaves the stop — when it gets there, for the last stop and the one the
 * traveller gets off at — and "—" on a route with no timetable (`timed`).
 */
const TimelineStop = React.memo(({item, index, total, board, alight, timed, timeCol, lang, t, onAlert, mark}) => {
  const isFirst = index === 0;
  const isLast = index === total - 1;
  const hasRide = board >= 0;
  const rideEnd = alight >= 0 ? alight : total - 1;
  const inRide = !hasRide || (index >= board && index <= rideEnd);
  const lineInRide = !hasRide || (index >= board && index < rideEnd);
  const isBoard = hasRide && index === board;
  const isAlight = hasRide && alight >= 0 && index === alight;
  const clock = timed
    ? clockParts(isAlight || isLast ? stopArrival(item) : stopTime(item), t)
    : null;
  const distance = kmValue(item?.distance);

  const label = isBoard
    ? {text: t('ROUTES_LIST_SCREEN.BOARD_HERE'), style: tl.labelBoard, textStyle: tl.labelBoardText}
    : isAlight
    ? {text: t('ROUTES_LIST_SCREEN.GET_OFF'), style: tl.labelBoard, textStyle: tl.labelBoardText}
    : isFirst
    ? {text: t('ROUTES_LIST_SCREEN.START'), style: tl.labelEnd, textStyle: tl.labelEndText}
    : isLast
    ? {text: t('ROUTES_LIST_SCREEN.END'), style: tl.labelEnd, textStyle: tl.labelEndText}
    : null;

  const big = isFirst || isLast || isBoard || isAlight;

  // Stop alert (TK-34): tap a stop to be woken before it. The stop being
  // alerted for has a bell; the next stop on the way has the bus.
  return (
    <Pressable
      style={[tl.row, !inRide && tl.faded]}
      onPress={index > 0 && onAlert ? () => onAlert(index) : undefined}
      android_ripple={index > 0 && onAlert ? {color: 'rgba(13,61,74,0.08)'} : undefined}
      accessibilityHint={index > 0 && onAlert ? t('STOP_ALERT.SET', {stop: placeName(item?.site, lang)}) : undefined}>
      <View style={[tl.timeCol, {width: timeCol}]}>
        {clock ? (
          <ClockText
            clock={clock}
            timeStyle={[tl.time, big && tl.timeBig]}
            suffixStyle={tl.suffix}
            align="right"
            style={tl.clock}
          />
        ) : (
          <Text style={tl.noTime}>—</Text>
        )}
      </View>

      <View style={tl.dotCol}>
        {mark === 'next' ? (
          <View style={tl.busDot}>
            <Ionicons name="bus" size={12} color={C.white} />
          </View>
        ) : (
          <View
            style={[
              tl.dot,
              big && tl.dotBig,
              (isBoard || isAlight) && tl.dotRide,
              !inRide && tl.dotFaded,
            ]}
          />
        )}
        {!isLast && <View style={[tl.line, lineInRide ? tl.lineRide : tl.lineFaded]} />}
      </View>

      <View style={[tl.content, !isLast && tl.contentPadded]}>
        <View style={tl.nameLine}>
          <Text style={[tl.name, big && tl.nameBig]} numberOfLines={2}>
            {placeName(item?.site, lang) || '—'}
          </Text>
          {!!label && (
            <View style={[tl.label, label.style]}>
              <Text style={[tl.labelText, label.textStyle]}>{label.text}</Text>
            </View>
          )}
          {mark === 'dest' && <Ionicons name="notifications" size={15} color="#C42A2E" />}
        </View>
        {!!distance && (
          <Text style={tl.dist}>
            {distance} {t('ROUTES_LIST_SCREEN.KM')}
          </Text>
        )}
      </View>
    </Pressable>
  );
});

const tl = StyleSheet.create(scaleFontSizes({
  row: {flexDirection: 'row', paddingHorizontal: 16},
  faded: {opacity: 0.55},
  timeCol: {width: TIME_COL, alignItems: 'flex-end', paddingTop: 2, paddingRight: 10},
  clock: {alignSelf: 'stretch'},
  time: {fontSize: 13.5, fontWeight: '700', color: C.textDark, fontVariant: ['tabular-nums']},
  timeBig: {fontSize: 15, color: C.oceanDeep},
  suffix: {fontSize: 10, fontWeight: '700', color: C.textLight},
  noTime: {fontSize: 13, color: C.textLight},
  dotCol: {width: 24, alignItems: 'center'},
  dot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: C.white,
    borderWidth: 3,
    borderColor: C.oceanMid,
    marginTop: 4,
    zIndex: 2,
  },
  dotBig: {width: 18, height: 18, borderRadius: 9, borderWidth: 4, marginTop: 1, borderColor: C.oceanDeep},
  dotRide: {borderColor: C.sandMid, backgroundColor: C.amberPale},
  dotFaded: {borderColor: '#B8C4C7'},
  busDot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#C42A2E',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 0,
    zIndex: 2,
  },
  line: {width: 3, flex: 1, borderRadius: 2, marginTop: 2, minHeight: 24},
  lineRide: {backgroundColor: C.oceanLight},
  lineFaded: {backgroundColor: '#D6DDDF'},
  content: {flex: 1, paddingLeft: 12, paddingTop: 1, gap: 3},
  contentPadded: {paddingBottom: 20},
  nameLine: {flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8},
  name: {flexShrink: 1, fontSize: 15, fontWeight: '600', color: C.textDark},
  nameBig: {fontSize: 16, fontWeight: '800', color: C.oceanDeep},
  label: {height: 20, paddingHorizontal: 8, borderRadius: 10, justifyContent: 'center'},
  labelText: {fontSize: 10, fontWeight: '800', letterSpacing: 0.6, textTransform: 'uppercase'},
  labelEnd: {backgroundColor: C.oceanPale},
  labelEndText: {color: C.oceanMid},
  labelBoard: {backgroundColor: C.amber},
  labelBoardText: {color: C.textDark},
  dist: {fontSize: 12, fontWeight: '600', color: C.oceanMid},
}));

// ─── Main Component ────────────────────────────────────────────────────────────

/** Room left above the boarding stop when the page moves to it: the stop before stays in sight. */
const BOARD_HEADROOM = 64;

const RoutesList = ({navigation, route}) => {
  const {t, i18n} = useTranslation();
  const insets = useSafeAreaInsets();
  const {modal: offlineModal, visible: offlineGateUp} = useRoutesOfflineGate();
  const {width: winW, fontScale} = useWindowDimensions();
  // bannerWrap has marginHorizontal:16 on each side → inner width = winW - 32
  const bannerW = winW - 32;
  // The stop list's panel has a 12 margin and a 1 border, and the banner in
  // it an 8 margin, on each side.
  const inlineBannerW = winW - 42;
  const timeCol = Math.round(TIME_COL * Math.min(Math.max(fontScale, 1), MAX_FONT_SCALE));

  const routeItem = route?.params?.item;

  // The route the user is looking at, carried into the correction form so they
  // never have to describe which route they mean.
  const reportContext = buildRouteContext(routeItem);
  const openReport = () =>
    navigateTo(navigation, t('SCREEN.QUERIES_LIST'), {
      step: 1,
      route_id: routeItem?.id,
      reportContext,
    });

  const [stops, setStops] = useState([]);
  const [depot, setDepot] = useState(null);
  const [menuOpen, setMenuOpen] = useState(false);
  // Just under the ⋮ button: the header's top padding plus the button.
  // measureInWindow leaves out the status bar on edge-to-edge Android.
  const menuAnchor = {top: insets.top + 10 + 36 + 6, right: 16};
  const openMenu = () => setMenuOpen(true);
  const [isLoading, setIsLoading] = useState(true);
  const [isOffline, setIsOffline] = useState(false);
  // Stop alert (TK-34): the stop whose sheet is open, and the running alert.
  const [alertFor, setAlertFor] = useState(null);
  const stopAlert = useStopAlert();
  const openAlert = useCallback(index => setAlertFor(index), []);
  const [bannerObject, setBannerObject] = useState({});

  useGoBackHandler(navigation);

  useEffect(() => {
    checkLogin(navigation);

    const init = async () => {
      const netState = await NetInfo.fetch();
      setIsOffline(!netState.isConnected);

      // Load banner and fetch stops in parallel for speed
      const [landingData, stopsRes] = await Promise.all([
        getFromStorage(t('STORAGE.LANDING_RESPONSE')).catch(() => null),
        netState.isConnected && routeItem?.id
          ? comnPost('v2/getRouteStops', {route_id: routeItem.id}).catch(() => null)
          : Promise.resolve(null),
      ]);

      if (landingData) {
        try {
          const parsed = JSON.parse(landingData);
          if (parsed?.banners) setBannerObject(parsed.banners);
        } catch (e) { log.warn("[caught]", e); }
      }

      if (stopsRes?.data?.success && Array.isArray(stopsRes.data.data)) {
        setStops(stopsRes.data.data);
        setDepot(stopsRes.data.depot ?? null);
        if (stopsRes.data.data.length) {
          noteTimetableView();
        }
      } else if (routeItem?.id) {
        // No connection, or the server can't be reached: the stops from the
        // timetable saved on the phone (TK-11). No depot number there.
        const local = await routeStops(routeItem.id);
        if (local) {
          setStops(local);
        }
      }

      setIsLoading(false);
    };
    init();
  }, []);

  // The traveller's own stops, when they came from Next buses or a search.
  // Boarding at the first stop and riding to the last is the route itself,
  // which the card above already says.
  const {board, alight} = useMemo(() => {
    const ride = rideOnRoute(stops, routeItem);
    return ride.board === 0 && ride.alight < 0 ? {board: -1, alight: -1} : ride;
  }, [stops, routeItem]);

  // The card takes its times from the stops. Until they load, a route opened
  // from the home screen already carries its own (the landing page sends
  // them), so the card does not change under the traveller's eyes.
  const cardStops = useMemo(() => {
    if (stops.length) {
      return stops;
    }
    const own = routeItem?.route_stops;
    return Array.isArray(own)
      ? [...own].sort((a, b) => (a?.serial_no ?? 0) - (b?.serial_no ?? 0))
      : [];
  }, [stops, routeItem]);

  // A route with no start time has its stops timed from midnight by the
  // importer: lengths of road, not times of day. The card above shows "—" for
  // it, and so does every stop.
  const timed = !!routeSpan(routeItem, stops).startAt;

  // Stop alert on this route: the bell on its stop, the bus on the next one.
  const alertHere = stopAlert?.routeId === routeItem?.id ? stopAlert : null;
  const markFor = index => {
    if (!alertHere) {
      return null;
    }
    if (alertHere.stops[alertHere.destIndex]?.serial_no === stops[index]?.serial_no) {
      return 'dest';
    }
    const next = alertHere.mode === 'gps' ? alertHere.progress?.toIndex : null;
    return next != null && alertHere.stops[next]?.serial_no === stops[index]?.serial_no ? 'next' : null;
  };

  // Opened for a ride between two stops, the page moves to the stop they get
  // on at: on a long route it can be forty stops down. Once, when both the
  // list and that stop have been laid out; after that the scrolling is theirs.
  const scrollRef = useRef(null);
  const timelineY = useRef(null);
  const boardY = useRef(null);
  const shownBoard = useRef(false);
  const showBoardingStop = () => {
    if (shownBoard.current || timelineY.current == null || boardY.current == null) {
      return;
    }
    shownBoard.current = true;
    scrollRef.current?.scrollTo({
      y: Math.max(0, timelineY.current + boardY.current - BOARD_HEADROOM),
      animated: true,
    });
  };

  // A route ending in a town the trip planner covers offers to plan a trip
  // there: whoever is checking the bus to Malvan may be going to stay.
  const [plannerTown, setPlannerTown] = useState(null);
  useEffect(() => {
    if (!stops.length) {
      return;
    }
    let live = true;
    plannerTownFor(routeItem, stops, alight).then(town => live && setPlannerTown(town));
    return () => {
      live = false;
    };
  }, [stops, alight]); // eslint-disable-line react-hooks/exhaustive-deps

  const onShare = () =>
    shareRoute({t, lang: i18n.language, route: routeItem, stops: cardStops, board, alight});

  const hasBannerFooter = bannerObject?.ROUTE_DETAIL_FOOTER?.length > 0;
  const hasBannerMiddle = bannerObject?.ROUTE_DETAIL_MIDDLE?.length > 0;
  const midBannerIndex = Math.floor(stops.length / 2);

  // ── Render ─────────────────────────────────────────────────────────────────

  const renderEmpty = () => (
    <View style={s.emptyWrap}>
      <Ionicons name="bus-outline" size={44} color={C.textLight} />
      <Text style={s.emptyTitle}>{t('ROUTES_LIST_SCREEN.NO_STOPS')}</Text>
      <Text style={s.emptySub}>{t('ROUTES_LIST_SCREEN.NO_STOPS_SUB')}</Text>
    </View>
  );

  return (
    <View style={s.root}>
      <SystemBars style="light" />

      {/* ── Header ── */}
      <LinearGradient
        colors={[C.oceanDeep, C.forestDeep]}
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

          <Text style={s.headerTitle} numberOfLines={1}>
            {t('ROUTES_LIST_SCREEN.TITLE')}
          </Text>

          <TouchableOpacity
            style={s.backBtn}
            onPress={openMenu}
            activeOpacity={0.8}
            hitSlop={{top: 8, bottom: 8, left: 8, right: 8}}
            accessibilityRole="button"
            accessibilityLabel={t('ROUTES_LIST_SCREEN.MENU_A11Y')}>
            <Ionicons name="ellipsis-vertical" size={18} color={C.white} />
          </TouchableOpacity>
        </View>

        <View style={s.headerCurve} pointerEvents="none" />
      </LinearGradient>

      {/* The route card stays put, overlapping the header's curve; the stops
          scroll beneath it. */}
      <View style={s.fixedTop}>
        <RouteCard route={routeItem} stops={cardStops} />
      </View>

      {/* ── Content ── */}
      <ScrollView
        ref={scrollRef}
        style={s.list}
        contentContainerStyle={stops.length === 0 && !isLoading && s.emptyContainer}
        showsVerticalScrollIndicator={false}>
        <StopAlertStrip alert={stopAlert} routeId={routeItem?.id} />

        {board >= 0 && (
          <YourRide
            board={stops[board]}
            alight={alight >= 0 ? stops[alight] : null}
            lang={i18n.language}
            t={t}
            onAlert={stopAlert?.routeId === routeItem?.id ? undefined : () => setAlertFor(alight)}
          />
        )}

        {isOffline && (
          <View style={s.offlineBanner}>
            <Ionicons name="cloud-offline-outline" size={16} color={C.offlineText} />
            <Text style={s.offlineText}>{t('ROUTES_LIST_SCREEN.OFFLINE_MSG')}</Text>
          </View>
        )}

        {isLoading ? (
          <SkeletonList />
        ) : stops.length === 0 ? (
          renderEmpty()
        ) : (
          <>
            <View style={s.sectionHeader}>
              <Text style={s.sectionTitle}>
                {t('ROUTES_LIST_SCREEN.ALL_STOPS')} · {stops.length}
              </Text>
            </View>

            <View
              style={s.timeline}
              onLayout={e => {
                timelineY.current = e.nativeEvent.layout.y;
                showBoardingStop();
              }}>
              {stops.map((item, index) => (
                <View
                  key={item?.id?.toString() || index.toString()}
                  onLayout={
                    index === board
                      ? e => {
                          boardY.current = e.nativeEvent.layout.y;
                          showBoardingStop();
                        }
                      : undefined
                  }>
                  <TimelineStop
                    item={item}
                    index={index}
                    total={stops.length}
                    board={board}
                    alight={alight}
                    timed={timed}
                    timeCol={timeCol}
                    lang={i18n.language}
                    t={t}
                    onAlert={openAlert}
                    mark={markFor(index)}
                  />
                  {index === midBannerIndex && hasBannerMiddle && (
                    <View style={s.bannerWrapInline}>
                      <Banner bannerImages={bannerObject.ROUTE_DETAIL_MIDDLE} width={inlineBannerW} />
                    </View>
                  )}
                </View>
              ))}
            </View>

            {!!plannerTown && (
              <TouchableOpacity
                style={s.planCard}
                activeOpacity={0.85}
                accessibilityRole="button"
                onPress={() =>
                  navigation.navigate(STRING.SCREEN.TRIP_WHERE, {town: plannerTown.site_id})
                }>
                <View style={s.planIcon}>
                  <Ionicons name="map-outline" size={20} color={C.amberInk} />
                </View>
                <View style={s.planText}>
                  <Text style={s.planTitle}>
                    {t('ROUTES_LIST_SCREEN.PLAN_TITLE', {
                      town: placeName(plannerTown, i18n.language),
                    })}
                  </Text>
                  <Text style={s.planSub}>{t('ROUTES_LIST_SCREEN.PLAN_SUB')}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={C.amberInk} />
              </TouchableOpacity>
            )}

            {hasBannerFooter && (
              <View style={s.bannerWrap}>
                <Banner
                  bannerImages={bannerObject.ROUTE_DETAIL_FOOTER}
                  width={bannerW}
                  minHeight={footerBannerHeight(bannerW)}
                />
              </View>
            )}
          </>
        )}
        <View style={{height: insets.bottom + 24}} />
      </ScrollView>
      {offlineModal}
      <StopAlertSheet
        visible={alertFor != null}
        route={routeItem}
        stops={stops}
        destIndex={alertFor ?? -1}
        boardIndex={alertFor != null && board >= 0 && board < alertFor ? board : null}
        onClose={() => setAlertFor(null)}
      />
      <RouteMenu
        open={menuOpen}
        anchor={menuAnchor}
        onClose={() => setMenuOpen(false)}
        onShare={onShare}
        onReport={openReport}
        depot={depot}
        lang={i18n.language}
        t={t}
      />
      <DataAccuracyNotice
        onReport={openReport}
        deferWhile={offlineGateUp || menuOpen || alertFor != null}
      />
    </View>
  );
};

// ─── Styles ────────────────────────────────────────────────────────────────────

const s = StyleSheet.create(scaleFontSizes({
  root: {flex: 1, backgroundColor: C.cream},

  // Header
  header: {
    paddingHorizontal: 20,
    paddingBottom: 60,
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
  },
  headerTitle: {
    flex: 1,
    fontSize: 18,
    fontWeight: '700',
    color: C.white,
    letterSpacing: 0.2,
  },
  planCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginHorizontal: 16,
    marginTop: 16,
    padding: 14,
    borderRadius: 14,
    backgroundColor: C.amberPale,
  },
  planIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: C.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  planText: {flex: 1},
  planTitle: {fontSize: 15, fontWeight: '700', color: C.textDark},
  planSub: {fontSize: 13, color: C.textMid, marginTop: 2},

  headerCurve: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 44,
    backgroundColor: C.cream,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
  },

  // List
  fixedTop: {marginTop: -24, marginHorizontal: 16, zIndex: 1},
  list: {flex: 1},
  emptyContainer: {flexGrow: 1},

  // The ⋮ menu
  menuBackdrop: {flex: 1},
  menu: {
    position: 'absolute',
    width: 290,
    borderRadius: 14,
    backgroundColor: C.white,
    paddingVertical: 4,
    elevation: 8,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 12,
    shadowOffset: {width: 0, height: 4},
  },
  menuItem: {flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 12, paddingHorizontal: 14},
  menuItemLine: {borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#E7E1D6'},
  menuText: {flex: 1, flexShrink: 1},
  menuLabel: {fontSize: 15, fontWeight: '600', color: C.textDark},
  menuSub: {fontSize: 12, color: C.textLight, marginTop: 2},


  // Offline banner
  offlineBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginTop: 12,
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

  // Section header
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 10,
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: C.textLight,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },

  timeline: {
    marginHorizontal: 12,
    paddingTop: 16,
    paddingBottom: 4,
    borderRadius: 20,
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: 'rgba(13,61,74,0.06)',
  },

  // Empty state
  emptyWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 80,
    gap: 8,
  },
  emptyTitle: {fontSize: 17, fontWeight: '700', color: C.textDark},
  emptySub: {fontSize: 14, color: C.textLight},

  // Banner — overflow:hidden clips the full-width carousel to the rounded container
  bannerWrap: {
    marginHorizontal: 16,
    marginTop: 24,
    borderRadius: 16,
    overflow: 'hidden',
  },
  bannerWrapInline: {
    marginHorizontal: 8,
    marginBottom: 20,
    borderRadius: 14,
    overflow: 'hidden',
  },
}));

export default RoutesList;
