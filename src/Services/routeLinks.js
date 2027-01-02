/**
 * A bus route from the website, to open in the app.
 *
 * The "Get the app" button on a route page (tourkokan.com/bus-routes/{from}-to-{to},
 * tourkokan src/lib/busRoutes.ts) carries the route two ways:
 *
 *   tourkokan://route?from={id}&to={id}&from_name=…&to_name=…
 *       Opened on an Android phone that has the app (an intent URL the page
 *       builds for Android only).
 *   Play install referrer: utm_source=tourkokan.com&utm_medium=…&utm_campaign=…
 *       &from={id}&to={id}&from_name=…&to_name=…
 *       The fallback when the app is not installed: Play hands it back on first
 *       launch. A referral code (`code=`) may sit in the same string and is
 *       read separately (deepLinks.parseInstallReferrer).
 *
 * `from` and `to` are site ids, the same ones the bus search sends as
 * source_place_id / destination_place_id. The names only label the results
 * until they load; a route without them still opens.
 *
 * Kept apart from deepLinks.js so it can be read (and tested) without the
 * app's storage and network code.
 */

/** A site id: digits only, and not absurdly long. */
const ID = /^[1-9]\d{0,9}$/;

/** Longest town name kept from a link; anything longer is dropped. */
const MAX_NAME = 80;

/** `a=1&b=x+y` as {a: '1', b: 'x y'}; a pair that will not decode is skipped. */
const readPairs = query => {
  const out = {};
  for (const pair of String(query).split('&')) {
    const [key, ...rest] = pair.split('=');
    if (!key) {
      continue;
    }
    try {
      out[decodeURIComponent(key.trim())] = decodeURIComponent(
        rest.join('=').replace(/\+/g, ' '),
      ).trim();
    } catch (e) {
      // A malformed escape: leave this pair out.
    }
  }
  return out;
};

const name = raw =>
  raw && raw.length <= MAX_NAME && !/[<>]/.test(raw) ? raw : '';

/**
 * The route in a set of query pairs, as the bus search takes it:
 * {source: {id, name}, destination: {id, name}}, or null.
 */
const routeFrom = pairs => {
  if (!ID.test(pairs.from || '') || !ID.test(pairs.to || '')) {
    return null;
  }
  if (pairs.from === pairs.to) {
    return null;
  }
  return {
    source: {id: Number(pairs.from), name: name(pairs.from_name)},
    destination: {id: Number(pairs.to), name: name(pairs.to_name)},
  };
};

/** The route from a tourkokan://route?… link, or null for any other link. */
export const parseRouteLink = url => {
  if (!url || typeof url !== 'string') {
    return null;
  }
  const m = url.trim().match(/^tourkokan:\/\/route\/?\?([^#]*)/i);
  return m ? routeFrom(readPairs(m[1])) : null;
};

/** The route in a Play install referrer, or null when it carries none. */
export const parseRouteReferrer = referrer => {
  if (!referrer || typeof referrer !== 'string') {
    return null;
  }
  return routeFrom(readPairs(referrer));
};
