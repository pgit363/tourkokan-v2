/**
 * The trip map's arithmetic, kept apart from the screen so it can be tested.
 *
 * A day is drawn from its stops' own coordinates. The line between them is
 * the road route when the server has one (an encoded polyline from Google's
 * Routes API, stored on the plan) and straight lines otherwise. Turn-by-turn
 * driving is handed to Google Maps with the day's stops as waypoints, rather
 * than built here.
 */

/**
 * Google Maps takes a destination and up to nine waypoints in a directions
 * link opened in its app, so one "navigate" covers ten stops at most.
 */
export const MAX_NAV_POINTS = 10;

const coordOf = site => {
  const latitude = Number(site?.latitude);
  const longitude = Number(site?.longitude);

  if (
    site?.latitude == null ||
    site?.longitude == null ||
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    (latitude === 0 && longitude === 0)
  ) {
    return null;
  }

  return {latitude, longitude};
};

/**
 * The day's stops that can go on the map, numbered as the plan numbers them
 * (so the third card is pin 3 even when the second has no position), and how
 * many could not.
 */
export const mapStops = day => {
  const points = [];
  let missing = 0;

  (day?.stops || []).forEach((stop, i) => {
    const at = coordOf(stop?.site);
    if (!at) {
      missing += 1;
      return;
    }
    points.push({
      key: `${stop?.site?.id ?? 'stop'}-${i}`,
      number: i + 1,
      stop,
      ...at,
    });
  });

  return {points, missing};
};

/**
 * Google's encoded polyline as map coordinates.
 * https://developers.google.com/maps/documentation/utilities/polylinealgorithm
 */
export const decodePolyline = encoded => {
  const out = [];
  if (typeof encoded !== 'string' || encoded === '') {
    return out;
  }

  let index = 0;
  let lat = 0;
  let lng = 0;

  // The format is defined in bit operations; there is no clearer spelling.
  /* eslint-disable no-bitwise */
  const next = () => {
    let result = 0;
    let shift = 0;
    let byte;
    do {
      if (index >= encoded.length) {
        return null;
      }
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    return result & 1 ? ~(result >> 1) : result >> 1;
  };
  /* eslint-enable no-bitwise */

  while (index < encoded.length) {
    const dLat = next();
    const dLng = next();
    if (dLat == null || dLng == null) {
      break;
    }
    lat += dLat;
    lng += dLng;
    out.push({latitude: lat / 1e5, longitude: lng / 1e5});
  }

  return out;
};

const at = p => `${p.latitude},${p.longitude}`;

/**
 * Directions in Google Maps through the stops in order, starting from
 * wherever the phone is. Past ten stops, the link covers the first ten.
 */
export const navigateUrl = points => {
  const route = (points || []).slice(0, MAX_NAV_POINTS);
  if (route.length === 0) {
    return null;
  }

  const destination = route[route.length - 1];
  const waypoints = route.slice(0, -1).map(at).join('|');

  return (
    'https://www.google.com/maps/dir/?api=1' +
    `&destination=${encodeURIComponent(at(destination))}` +
    (waypoints ? `&waypoints=${encodeURIComponent(waypoints)}` : '') +
    '&travelmode=driving'
  );
};

/** Directions to one stop, from wherever the phone is. */
export const directionsUrl = point => (point ? navigateUrl([point]) : null);

/**
 * A colour for each day on the whole-trip map, distinct from each other and
 * on the map's own greens, blues and sand. Day 1 is the ocean every day map
 * is drawn in.
 */
export const DAY_COLORS = [
  '#1B6B7B',
  '#C2410C',
  '#6D28D9',
  '#15803D',
  '#334155',
  '#BE185D',
  '#1D4ED8',
];

export const dayColor = dayNumber =>
  DAY_COLORS[(Math.max(1, Number(dayNumber) || 1) - 1) % DAY_COLORS.length];

/**
 * The day's road as lines to draw, in order: `{byRoad, coordinates}`.
 *
 * A day Google drove end to end is one road. A day it could not all drive —
 * a fort on an island — comes in pieces from the server: roads on land, and
 * straight pieces where there is no road (over the water to the fort, or on
 * foot inside it), which the map dashes. Nothing to draw: an empty list.
 */
export const roadPieces = road => {
  const whole = decodePolyline(road?.polyline);
  if (whole.length >= 2) {
    return [{byRoad: true, coordinates: whole}];
  }
  return (Array.isArray(road?.pieces) ? road.pieces : [])
    .map(piece => ({
      byRoad: piece?.by_road === true,
      coordinates: decodePolyline(piece?.polyline),
    }))
    .filter(piece => piece.coordinates.length >= 2);
};

/**
 * The plan's legs with road distances where the day's road route is known.
 *
 * A plan measures legs as the crow flies; once the map has fetched the road,
 * the same rows can say how far it really is. Legs the road does not cover (a
 * stop with no position) keep their straight-line figure.
 */
export const withRoadKm = (legs, road) => {
  const byPair = new Map(
    (road?.legs || []).map(l => [`${l.from_site_id}-${l.to_site_id}`, l]),
  );
  if (byPair.size === 0) {
    return legs || [];
  }
  return (legs || []).map(leg => {
    const known = byPair.get(`${leg.from_site_id}-${leg.to_site_id}`);
    return known && known.distance_km != null
      ? {...leg, distance_km: known.distance_km}
      : leg;
  });
};

/** "1 h 20 min", in the reader's language, with the bus screen's strings. */
export const formatDuration = (minutes, t) => {
  if (minutes == null || !Number.isFinite(Number(minutes))) {
    return null;
  }
  const total = Math.max(0, Math.round(Number(minutes)));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (!h) {
    return t('ALL_ROUTES_SCREEN.DURATION_M', {m});
  }
  return m
    ? t('ALL_ROUTES_SCREEN.DURATION_HM', {h, m})
    : t('ALL_ROUTES_SCREEN.DURATION_H', {h});
};

// ── Navigating inside the app ───────────────────────────────────────────────

/** Within this of a stop, the traveller has arrived. */
export const ARRIVE_M = 75;
/** Moved this far from where the route was asked from: ask again. */
export const REROUTE_M = 400;
/** …but not more often than this, so a fast drive is not a request a minute. */
export const REROUTE_MIN_MS = 45000;

/** Metres between two {latitude, longitude}. */
export const metresBetween = (a, b) => {
  if (!a || !b) {
    return Infinity;
  }
  const rad = d => (d * Math.PI) / 180;
  const dLat = rad(b.latitude - a.latitude);
  const dLng = rad(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.latitude)) *
      Math.cos(rad(b.latitude)) *
      Math.sin(dLng / 2) ** 2;
  return 6371000 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
};

/** Is the traveller at this stop? */
export const arrivedAt = (pos, point) =>
  !!pos && !!point && metresBetween(pos, point) <= ARRIVE_M;

/**
 * Should the road to the next stop be asked for again? Yes for a new stop,
 * and once the traveller has moved well away from where it was asked from —
 * but not more often than REROUTE_MIN_MS. `route` is what was last asked:
 * {targetKey, origin, at}.
 */
export const needsRoute = (route, pos, targetKey, now) => {
  if (!pos || targetKey == null) {
    return false;
  }
  if (!route || route.targetKey !== targetKey) {
    return true;
  }
  return (
    metresBetween(route.origin, pos) > REROUTE_M &&
    now - route.at >= REROUTE_MIN_MS
  );
};
