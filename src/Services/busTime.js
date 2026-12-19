/**
 * Bus timetable helpers shared by the home screen's Next buses, the route
 * cards and the route stops page: when a bus leaves or reaches a stop,
 * minutes between two times, when a route leaves and arrives, how long until
 * a departure, whether two place names are the same town, and the traveller's
 * own stops on a route.
 */

/**
 * The phone's date and time, "YYYY-MM-DD HH:mm:ss". Sent with the landing
 * request it makes the page's `routes` the next buses leaving (NextBuses);
 * sent with a routes list, the list starts at the next bus.
 */
export const localDateTime = (d = new Date()) => {
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
};

/** "HH:MM[:SS]" → minutes since midnight; null for a missing time (00:00). */
export const toMinutes = value => {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(value ?? '').trim());
  if (!m || (m[1] === '00' && m[2] === '00') || Number(m[1]) > 23) {
    return null;
  }
  return Number(m[1]) * 60 + Number(m[2]);
};

/**
 * When the bus leaves a stop: its departure, else its arrival. 00:00 is how a
 * missing time was imported, so it is no time at all.
 */
export const stopTime = stop =>
  [stop?.dept_time, stop?.arr_time].find(v => toMinutes(v) != null) || null;

/**
 * When the bus reaches a stop: its arrival, else its departure. For the stop
 * a traveller gets off at and a route's last stop, as the server reports them
 * (a stop on the way is left a minute after it is reached).
 */
export const stopArrival = stop =>
  [stop?.arr_time, stop?.dept_time].find(v => toMinutes(v) != null) || null;

/** Minutes from one time to the next, across midnight when it has to. */
export const minutesBetween = (from, to) => {
  const a = toMinutes(from);
  const b = toMinutes(to);
  if (a == null || b == null) {
    return null;
  }
  return b >= a ? b - a : b + 24 * 60 - a;
};

/**
 * When a route leaves its first stop and reaches its last, and the minutes
 * between. Its stops say so when they are known (the route's own page). A
 * list has only the route row: its `arrival_time` (the last stop's time) and,
 * from a server that does not send one, its `end_time` — which disagrees with
 * the stops on some long routes. Either end is null when no time is recorded,
 * and a route with no departure has no arrival: its stops are then timed from
 * midnight, which is a length of road, not a time of day.
 */
export const routeSpan = (route, stops = []) => {
  const real = v => (toMinutes(v) != null ? v : null);
  const startAt = stopTime(stops[0]) || real(route?.start_time);
  const endAt = startAt
    ? stopArrival(stops[stops.length - 1]) ||
      real(route?.arrival_time) ||
      real(route?.end_time)
    : null;
  return {startAt, endAt, minutes: minutesBetween(startAt, endAt)};
};

const localDate = value => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value ?? ''));
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
};

/** A departure is "Tomorrow" from this many minutes away; nearer, it counts down. */
const SOON_MINUTES = 180;

/**
 * How long until a home-screen departure leaves, by the phone's clock:
 * {minutes, tomorrow}, or null once it has left.
 *
 * A departure carries a time and whether it is the day after the list was
 * asked for; `fetchedAt` ("YYYY-MM-DD HH:mm:ss") is when that was. Without
 * it (a copy saved by an older build) the list is taken to be today's.
 * `tomorrow` is for a bus on another day that is not about to leave: the
 * 12:10 AM bus at 11:50 PM is "in 20 min", not "Tomorrow".
 */
export const departureCountdown = (departure, fetchedAt, now) => {
  const at = toMinutes(departure?.time);
  if (at == null) {
    return null;
  }
  const day = localDate(fetchedAt) || now;
  const leaves = new Date(
    day.getFullYear(),
    day.getMonth(),
    day.getDate() + (departure.tomorrow ? 1 : 0),
    Math.floor(at / 60),
    at % 60,
  );
  const thisMinute = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    now.getHours(),
    now.getMinutes(),
  );
  const minutes = Math.round((leaves - thisMinute) / 60000);
  if (minutes < 0) {
    return null;
  }
  const sameDay =
    leaves.getFullYear() === now.getFullYear() &&
    leaves.getMonth() === now.getMonth() &&
    leaves.getDate() === now.getDate();
  return {minutes, tomorrow: !sameDay && minutes >= SOON_MINUTES};
};

/** A place's name in the app's language, falling back to its English name. */
export const placeName = (place, lang) =>
  (lang === 'mr' && place?.mr_name) || place?.name || '';

/** "55.7", "30" — a distance for display; null when there is none. */
export const kmValue = value => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n.toFixed(1).replace(/\.0$/, '') : null;
};

/**
 * Whether two place names are the same town: "Kudal", "Kudal St Depot".
 * A bus leaving Kudal "via Kudal" says nothing.
 */
export const sameTown = (a, b) => {
  const norm = v => (v || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const x = norm(a);
  const y = norm(b);
  return !!x && !!y && (x === y || x.startsWith(`${y} `) || y.startsWith(`${x} `));
};

/** Where on a route's stops a named stop at a given time is; -1 when unknown. */
const findStop = (stops, name, time) => {
  const hhmm = time ? String(time).slice(0, 5) : null;
  const at = s => (stopTime(s) || '').slice(0, 5);
  let i = -1;
  if (hhmm) {
    i = stops.findIndex(s => at(s) === hhmm && (!name || sameTown(s?.site?.name, name)));
    if (i < 0) {
      i = stops.findIndex(s => at(s) === hhmm);
    }
  }
  if (i < 0 && name) {
    i = stops.findIndex(s => sameTown(s?.site?.name, name));
  }
  return i;
};

/**
 * Where a site is on a route's stops, preferring the visit at the given time
 * (a route can call at one place twice); -1 when it is not on the route.
 */
const bySite = (stops, siteId, time, timeOf = stopTime) => {
  if (!siteId) {
    return -1;
  }
  const here = s => Number(s?.site_id) === Number(siteId);
  const hhmm = time ? String(time).slice(0, 5) : null;
  const then = hhmm
    ? stops.findIndex(s => here(s) && (timeOf(s) || '').slice(0, 5) === hhmm)
    : -1;
  return then >= 0 ? then : stops.findIndex(here);
};

/**
 * The traveller's own stops on a route: where they get on (`board`) and off
 * (`alight`), as indexes into its stops; -1 for either that is not known.
 *
 * A bus search between two stops carries a `journey` (each end's site, name
 * and time); the home screen's next buses carry a `departure` (a time, the
 * stop it leaves from and the town, with no end: the ride is to the end of
 * the line). The stop's id is what matches; names are a fallback for a
 * server that does not send it, and only work in English.
 */
export const rideOnRoute = (stops, routeItem) => {
  const journey = routeItem?.journey;
  const departure = routeItem?.departure;
  if (!stops?.length || (!journey && !departure)) {
    return {board: -1, alight: -1};
  }
  if (!journey) {
    const board = bySite(stops, departure.stop_id, departure.time);
    return {
      board: board >= 0 ? board : findStop(stops, departure.from?.name, departure.time),
      alight: -1,
    };
  }
  let board = bySite(stops, journey.from?.site_id, journey.from?.time);
  if (board < 0) {
    board = findStop(stops, journey.from?.name, journey.from?.time);
  }
  if (board < 0) {
    return {board: -1, alight: -1};
  }
  const rest = stops.slice(board + 1);
  let alight = bySite(rest, journey.to?.site_id, journey.to?.time, stopArrival);
  if (alight < 0) {
    alight = findStop(rest, journey.to?.name, journey.to?.time);
  }
  return {board, alight: alight >= 0 ? board + 1 + alight : -1};
};

/** A bus type's colour, from its meta_data; the app's teal when it has none. */
export const busTypeColor = (busType, fallback = '#1B6B7B') => {
  try {
    return JSON.parse(busType?.meta_data || '')?.[0]?.color_code || fallback;
  } catch {
    return fallback;
  }
};

/**
 * The text colour on a bus type's band: dark on a pale colour (the AC buses
 * are a light grey), white on the rest.
 */
export const busTypeTextColor = background => {
  const hex = /^#([0-9a-f]{6})$/i.exec(background || '')?.[1];
  if (!hex) {
    return '#FFFFFF';
  }
  const [r, g, b] = [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  return 0.299 * r + 0.587 * g + 0.114 * b > 0.65 ? '#0D3D4A' : '#FFFFFF';
};
