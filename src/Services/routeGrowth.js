/**
 * What a bus route's page does beyond showing the timetable: share it, point
 * a traveller at the trip planner, and ask for a Play Store review once the
 * timetable has been useful.
 *
 * All three run quietly: a failure here must never get in the way of reading
 * the timings, so each one swallows its own errors.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import {Platform, Share} from 'react-native';
import InAppReview from 'react-native-in-app-review';
import {getFromStorage} from './Api/CommonServices';
import {tripQuestionSet} from './Api/TripServices';
import {referralLink, siteUrl} from './deepLinks';
import {placeName, routeSpan, sameTown, stopArrival, stopTime} from './busTime';
import {clockParts} from './CommonMethods';
import {isGuestUser} from '../Components/Common/GuestGateModal';
import {createLogger} from './Logger';

const log = createLogger('routeGrowth');

const clock = (time, t) => {
  const c = clockParts(time, t);
  return c ? `${c.time} ${c.suffix}` : null;
};

/** The signed-in traveller's referral code, if they have one. */
const ownCode = async () => {
  if (await isGuestUser()) {
    return null;
  }
  try {
    const raw = await getFromStorage('profileResponse');
    return JSON.parse(raw || 'null')?.uid || null;
  } catch {
    return null;
  }
};

/**
 * The message a shared route sends: where it runs, when it leaves and
 * arrives, the traveller's own ride when they came from a search, and a link.
 * Signed in, the link is their invite, so a share also refers.
 */
export const buildRouteShare = async ({t, lang, route, stops, board, alight}) => {
  const from = placeName(route?.source_place, lang) || placeName(stops[0]?.site, lang);
  const to =
    placeName(route?.destination_place, lang) ||
    placeName(stops[stops.length - 1]?.site, lang);
  const {startAt, endAt} = routeSpan(route, stops);

  const lines = [t('ROUTES_LIST_SCREEN.SHARE_TITLE', {from, to})];
  const leaves = clock(startAt, t);
  const reaches = clock(endAt, t);
  if (leaves) {
    lines.push(t('ROUTES_LIST_SCREEN.SHARE_LEAVES', {place: from, time: leaves}));
  }
  if (reaches) {
    lines.push(t('ROUTES_LIST_SCREEN.SHARE_REACHES', {place: to, time: reaches}));
  }

  const on = board >= 0 ? stops[board] : null;
  const off = alight >= 0 ? stops[alight] : null;
  if (on) {
    const at = clock(stopTime(on), t);
    lines.push('');
    lines.push(
      t('ROUTES_LIST_SCREEN.BOARD_AT', {place: placeName(on.site, lang)}) +
        (at ? ` · ${at}` : ''),
    );
    if (off) {
      const offAt = clock(stopArrival(off), t);
      lines.push(
        t('ROUTES_LIST_SCREEN.GET_OFF_AT', {place: placeName(off.site, lang)}) +
          (offAt ? ` · ${offAt}` : ''),
      );
    }
  }

  const code = await ownCode();
  const link = code ? referralLink(code) : siteUrl('/bus-routes');
  lines.push('', t('ROUTES_LIST_SCREEN.SHARE_NOTE'), t('ROUTES_LIST_SCREEN.SHARE_FOOTER'), link);

  return {message: lines.join('\n'), link};
};

export const shareRoute = async args => {
  try {
    const {message, link} = await buildRouteShare(args);
    // Android sends only `message`, so the link is already in it; iOS takes
    // the url separately and would show it twice.
    await Share.share(
      Platform.OS === 'android' ? {message} : {message: message.replace(`\n${link}`, ''), url: link},
    );
  } catch (e) {
    log.warn('share failed', e);
  }
};

// ─── The trip planner, offered on routes that end in a town it plans ──────────

const TOWNS_KEY = 'plannerTowns';
const TOWNS_FOR = 7 * 24 * 60 * 60 * 1000;

/** The planner's towns: kept for a week, as they rarely change. */
const plannerTowns = async () => {
  try {
    const kept = JSON.parse((await AsyncStorage.getItem(TOWNS_KEY)) || 'null');
    if (kept && Date.now() - kept.at < TOWNS_FOR && Array.isArray(kept.towns)) {
      return kept.towns;
    }
    const res = await tripQuestionSet();
    const towns = res?.data?.data?.towns;
    if (!Array.isArray(towns)) {
      return [];
    }
    const slim = towns.map(({site_id, name, mr_name}) => ({site_id, name, mr_name}));
    await AsyncStorage.setItem(TOWNS_KEY, JSON.stringify({at: Date.now(), towns: slim}));
    return slim;
  } catch (e) {
    log.warn('planner towns unavailable', e);
    return [];
  }
};

/**
 * The town the traveller is heading to, when the planner can plan it: where
 * they get off, or else where the bus ends. Null otherwise.
 */
export const plannerTownFor = async (route, stops, alight) => {
  const stop = alight >= 0 ? stops[alight] : stops[stops.length - 1];
  const siteId = stop?.site_id ?? (alight >= 0 ? null : route?.destination_place_id);
  const name = stop?.site?.name || (alight >= 0 ? null : route?.destination_place?.name);
  if (!siteId && !name) {
    return null;
  }
  const towns = await plannerTowns();
  return (
    towns.find(town => town.site_id === siteId) ||
    towns.find(town => name && sameTown(town.name, name)) ||
    null
  );
};

// ─── Asking for a review once the timetable has helped ────────────────────────

const REVIEW_KEY = 'reviewPrompt';
const VIEWS_BEFORE_ASKING = 3;
const ASK_AGAIN_AFTER = 120 * 24 * 60 * 60 * 1000;

/**
 * Counts a timetable that loaded. On the third, asks Google Play to show its
 * review card; then waits 120 days before counting again. Play also decides
 * on its own whether to show the card, so asking costs nothing.
 */
export const noteTimetableView = async () => {
  try {
    if (!InAppReview.isAvailable()) {
      return;
    }
    const state = JSON.parse((await AsyncStorage.getItem(REVIEW_KEY)) || '{}');
    if (state.askedAt && Date.now() - state.askedAt < ASK_AGAIN_AFTER) {
      return;
    }
    const views = (state.views || 0) + 1;
    if (views < VIEWS_BEFORE_ASKING) {
      await AsyncStorage.setItem(REVIEW_KEY, JSON.stringify({views}));
      return;
    }
    await AsyncStorage.setItem(REVIEW_KEY, JSON.stringify({views: 0, askedAt: Date.now()}));
    await InAppReview.RequestInAppReview();
  } catch (e) {
    log.warn('review prompt failed', e);
  }
};
