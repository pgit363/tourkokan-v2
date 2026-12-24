/**
 * Deep links — referral invites, places, and bus routes.
 *
 * A link to a place (see placeLinks.js) opens that place's page, and a bus
 * route from the website (see routeLinks.js) opens the buses between its two
 * towns. Either can only be opened once the traveller is in the app proper: on
 * a cold start the link arrives before anything is on screen, and before the
 * intro (with its terms) and sign-in there is no page to show. So it is parked,
 * and Home opens it when it mounts (`homeIsUp`) — at once if Home is already
 * there.
 *
 * Two URL shapes resolve to the same thing:
 *
 *   https://tourkokan.com/invite/{code}   Android App Link (verified via
 *                                         /.well-known/assetlinks.json). Opens
 *                                         the app when installed, the website
 *                                         when not — which is why referral
 *                                         links use it: most recipients are not
 *                                         users yet.
 *   tourkokan://invite/{code}             Custom scheme. Needs no domain
 *                                         verification, so it works for testing
 *                                         before the well-known file is hosted.
 *                                         Fails silently without the app, so it
 *                                         is a fallback, never the shared link.
 *
 * parseReferral is deliberately host-agnostic: a production build must still
 * resolve a test.tourkokan.com link that someone pasted, and vice versa. Only
 * the manifest decides which hosts the OS routes into the app.
 *
 * The handler deliberately only PARKS the code in storage. The referral plumbing
 * already exists — OnboardingScreen writes STORAGE.REFERRAL_CODE, Email.js reads
 * it for googleAuth, and SignUp prefills its field from it — so parking is
 * enough, and it avoids driving navigation from outside the navigator.
 */
import {Linking, Platform} from 'react-native';
import DeviceInfo from 'react-native-device-info';
import {DEEP_LINK_HOST} from '@env';
import {parsePlace, placeUrl} from './placeLinks';
import {parseRouteLink, parseRouteReferrer} from './routeLinks';
import {
  getFromStorage,
  removeFromStorage,
  saveToStorage,
} from './Api/CommonServices';
import STRING from './Constants/STRINGS';
import {createLogger} from './Logger';

const log = createLogger('deepLinks');

/** Referral codes are the user's `uid` — alphanumeric, dashes/underscores. */
const CODE = /^[A-Za-z0-9_-]{3,64}$/;

/**
 * Pull a referral code out of a deep link, or null if the URL isn't one.
 * Tolerates a trailing slash, a query string, and either URL shape.
 */
export const parseReferral = url => {
  if (!url || typeof url !== 'string') return null;
  const m = url.match(/(?:^tourkokan:\/\/|\/\/[^/]+\/)?invite\/([^/?#]+)/i);
  if (!m) return null;
  const code = decodeURIComponent(m[1]).trim();
  return CODE.test(code) ? code : null;
};

/**
 * The referral code from the Play install referrer, or null.
 *
 * The website's invite page sends people to the Play Store with
 * `referrer=code%3D{code}` (tourkokan src/lib/deeplinks.ts, playStoreUrl), and
 * Play hands that back to the app after install as `code={code}`. An install
 * from anywhere else reads like `utm_source=google-play&utm_medium=organic`.
 */
export const parseInstallReferrer = referrer => {
  if (!referrer || typeof referrer !== 'string') return null;
  for (const pair of referrer.split('&')) {
    const [key, ...rest] = pair.split('=');
    if (key.trim() !== 'code') continue;
    let code = rest.join('=');
    try {
      code = decodeURIComponent(code.replace(/\+/g, ' '));
    } catch (e) {
      return null;
    }
    code = code.trim();
    return CODE.test(code) ? code : null;
  }
  return null;
};

// A place waiting to be opened, and Home's way of opening it.
/**
 * The intro screen listens here, so a referral link that arrives while it is
 * already open (or whose cold-start URL resolves after it mounted) fills its
 * field. Without this the field stayed empty and, on Done, was saved over the
 * code the link had stored.
 */
let referralListener = null;
export const onReferralCode = cb => {
  referralListener = cb;
  return () => {
    if (referralListener === cb) referralListener = null;
  };
};

let pendingPlaceId = null;
let openPlace = null;

const openPendingPlace = () => {
  if (pendingPlaceId === null || !openPlace) {
    return;
  }
  const id = pendingPlaceId;
  pendingPlaceId = null;
  openPlace(id);
};

// A bus route waiting to be opened ({source, destination}), and Home's way of
// opening it.
let pendingRoute = null;
let openRoute = null;

/**
 * A route from the install referrer is read once, on the first launch, which
 * is also when the intro and sign-in stand between it and Home. So it is kept
 * on the phone too, in case the app is closed before Home is reached, and
 * forgotten once opened or once it is a day old.
 */
const ROUTE_KEPT_MS = 24 * 60 * 60 * 1000;

const openPendingRoute = () => {
  if (!pendingRoute || !openRoute) {
    return;
  }
  const route = pendingRoute;
  pendingRoute = null;
  removeFromStorage(STRING.STORAGE.PENDING_ROUTE);
  openRoute(route);
};

/**
 * Home is on screen and can open places and routes: `open(id)` shows a
 * place's page, `showRoute({source, destination})` the buses between two
 * towns. Opens one that was waiting. Returns the cleanup for when Home goes
 * (sign out), after which a link waits for the next Home.
 */
export const homeIsUp = (open, showRoute) => {
  openPlace = open;
  openRoute = showRoute || null;
  openPendingPlace();
  openPendingRoute();
  return () => {
    if (openPlace === open) {
      openPlace = null;
    }
    if (openRoute === showRoute) {
      openRoute = null;
    }
  };
};

/** A route kept from the install referrer on an earlier launch, if any. */
const restorePendingRoute = async () => {
  try {
    const kept = JSON.parse(
      (await getFromStorage(STRING.STORAGE.PENDING_ROUTE)) || 'null',
    );
    if (!kept?.route) {
      return;
    }
    if (!(Date.now() - kept.at < ROUTE_KEPT_MS)) {
      removeFromStorage(STRING.STORAGE.PENDING_ROUTE);
      return;
    }
    // A link tapped on this launch is newer: it wins.
    if (!pendingRoute) {
      pendingRoute = kept.route;
      openPendingRoute();
    }
  } catch (e) {
    log.warn('[deeplink] kept route could not be read', e);
  }
};

/**
 * First launch after installing from an invite or a bus route page: the link
 * that would have carried the code or the route opened the Play Store instead,
 * so it comes from the install referrer. Read once; a code from a link (or
 * typed) wins, and so does a route from a link tapped meanwhile.
 */
const readInstallReferral = async () => {
  if (Platform.OS !== 'android') return;
  try {
    if (await getFromStorage(STRING.STORAGE.INSTALL_REFERRER_READ)) return;
    await saveToStorage(STRING.STORAGE.INSTALL_REFERRER_READ, 'true');
    const referrer = await DeviceInfo.getInstallReferrer();

    const route = parseRouteReferrer(referrer);
    if (route && !pendingRoute) {
      log.flow('[deeplink] bus route from the install');
      await saveToStorage(
        STRING.STORAGE.PENDING_ROUTE,
        JSON.stringify({route, at: Date.now()}),
      );
      pendingRoute = route;
      openPendingRoute();
    }

    if (await getFromStorage(STRING.STORAGE.REFERRAL_CODE)) return;
    const code = parseInstallReferrer(referrer);
    if (!code) return;
    await saveToStorage(STRING.STORAGE.REFERRAL_CODE, code);
    log.flow('[deeplink] referral code from the install');
    referralListener?.(code);
  } catch (e) {
    log.warn('[deeplink] install referrer could not be read', e);
  }
};

const handleUrl = async url => {
  const placeId = parsePlace(url);
  if (placeId !== null) {
    log.flow('[deeplink] place link');
    pendingPlaceId = placeId;
    openPendingPlace();
    return true;
  }

  const route = parseRouteLink(url);
  if (route) {
    log.flow('[deeplink] bus route link');
    pendingRoute = route;
    openPendingRoute();
    return true;
  }

  const code = parseReferral(url);
  if (!code) return false;
  try {
    await saveToStorage(STRING.STORAGE.REFERRAL_CODE, code);
    log.flow('[deeplink] referral code stored');
    referralListener?.(code);
    return true;
  } catch (e) {
    log.warn('[deeplink] could not store referral code', e);
    return false;
  }
};

/**
 * Wire up both entry points. Returns an unsubscribe function.
 *
 * Both are required and they are NOT interchangeable: getInitialURL covers a
 * cold start (the app was not running, so no event ever fires), addEventListener
 * covers a warm one (already running/backgrounded, so there is no initial URL).
 * Handling only one silently drops half the taps.
 */
export const initDeepLinks = () => {
  Linking.getInitialURL()
    .then(url => url && handleUrl(url))
    .catch(e => log.warn('[deeplink] getInitialURL failed', e));

  const sub = Linking.addEventListener('url', ({url}) => handleUrl(url));
  restorePendingRoute().then(readInstallReferral);
  return () => sub.remove();
};

/**
 * The link to share. https form, so it still works for a recipient without the
 * app installed.
 *
 * The host is per-flavor (test.tourkokan.com for local/qa, tourkokan.com for
 * production) and comes from the same DEEP_LINK_HOST value that feeds the
 * manifest's App Link intent filter via manifestPlaceholders — so a QA build can
 * never share a link its own manifest would not claim.
 */
const HOST = String(DEEP_LINK_HOST || 'tourkokan.com').trim();

export const referralLink = code =>
  `https://${HOST}/invite/${encodeURIComponent(code)}`;

/** A page on this build's website, e.g. siteUrl('/bus-routes'). */
export const siteUrl = path => `https://${HOST}${path}`;

/** The link to share for a place; null for something that is not one. */
export const placeLink = id => placeUrl(HOST, id);

/**
 * The link to share for an event: its page on the website, or the events list
 * when it has no slug. The app does not claim these links, so they open in the
 * browser.
 */
export const eventLink = slug =>
  slug ? siteUrl(`/events/${encodeURIComponent(slug)}`) : siteUrl('/events');

/** The link to share for the app itself: the website's download page. */
export const appLink = () => siteUrl('/download');

export default initDeepLinks;
