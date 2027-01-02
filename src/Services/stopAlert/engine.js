/**
 * Stop alert (TK-34): the calculations behind "wake me before my stop".
 *
 * Pure functions only, so they are tested without a phone. service.js feeds
 * them GPS readings and turns their events into notifications. The full
 * design is in the backend repo, docs/features/stop-alert.md.
 *
 * A stop is what the route page holds:
 *   {serial_no, site_id, distance (road km from the route's start),
 *    arr_time, dept_time, site: {name, mr_name, position: {lat, lng, approx} | null}}
 */
import {routeSpan, stopArrival, stopTime, toMinutes} from '../busTime';

/** Alert states, in the order a ride moves through them. */
export const STATE = {
  WATCHING: 'watching',
  EARLY_SENT: 'early_sent',
  FINAL_SENT: 'final_sent',
  ARRIVED: 'arrived',
  MISSED: 'missed',
};

/** Readings less accurate than this (metres) are ignored. */
export const MAX_ACCURACY_M = 100;
/** Within this of the stop counts as there. */
export const ARRIVED_KM = 0.15;
/** The final "get off at the next stop" alert. */
export const FINAL_KM = 0.5;
/** The final alert for a stop whose position is an estimate. */
export const FINAL_APPROX_KM = 0.8;
/** The early alert is kept between these, about two stops before. */
export const EARLY_MIN_KM = 1;
export const EARLY_MAX_KM = 5;
/** A stop counts as passed once the traveller came this close... */
const PASS_NEAR_KM = 0.4;
/** ...and is now this far beyond it. */
const PASS_BEYOND_KM = 0.6;
/** Further from the stop than the nearest so far by this: going the wrong way. */
const WRONG_WAY_KM = 3;
/** A GPS alert runs at least this long, and this long is all an alert saved by an older build gets. */
export const MAX_RIDE_MS = 4 * 60 * 60 * 1000;
/** A GPS alert keeps going this long after the timetable's arrival, for a late bus. */
export const LATE_MS = 3 * 60 * 60 * 1000;
/** An alert going by the timetable ends this long after the bus is due. */
export const TIME_GRACE_MS = 15 * 60 * 1000;
/** The longest a GPS alert on a route with no timetable runs. */
const LONGEST_UNTIMED_MS = 30 * 60 * 60 * 1000;
/** A bus's average speed on a route with no timetable, km/h, for how long the ride may take. */
const UNTIMED_KMH = 25;
/** The fastest a bus goes, km/h: how long GPS can wait while the stop is far off. */
const BUS_TOP_KMH = 90;
/** The longest wait between GPS readings, however far off the stop is. */
const LONGEST_CHECK_MS = 5 * 60 * 1000;
/** The timetable's warnings: minutes before the bus is due. */
const EARLY_RING_MIN = 12;
const FINAL_RING_MIN = 4;
/** Between two timed stops no bus takes longer; a longer gap is an error in the timetable. */
const MAX_GAP_MIN = 6 * 60;
/** No ride takes longer; a longer one is an error in the timetable. */
const MAX_RIDE_MIN = 21 * 60;
/** A warning due within this is rung now: notifee can't set a time that has passed. */
const SOON_MS = 5 * 1000;

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MIN = 24 * 60;

const rad = d => (d * Math.PI) / 180;

/** Straight-line km between two {lat, lng}. */
export const kmBetween = (a, b) => {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
};

const positionOf = stop => stop?.site?.position || null;
const roadKm = stop =>
  stop?.distance == null || stop.distance === '' || Number.isNaN(Number(stop.distance)) ? null : Number(stop.distance);

/** Whether the alert can follow GPS to this stop, or must go by the timetable. */
export const canTrack = stop => !!positionOf(stop);

/**
 * How far from the stop (km) each alert fires.
 * early: the road km from two stops before, kept between 1 and 5 km.
 * final: 500 m (800 m for an estimated position), or half the gap to the
 * stop before when that is shorter, so it never fires before that stop.
 */
export const alertDistances = (stops, destIndex) => {
  const dest = stops[destIndex];
  const destKm = roadKm(dest);
  const twoBefore = roadKm(stops[Math.max(0, destIndex - 2)]);
  const before = roadKm(stops[destIndex - 1]);

  let early = destKm != null && twoBefore != null ? destKm - twoBefore : EARLY_MAX_KM;
  early = Math.min(EARLY_MAX_KM, Math.max(EARLY_MIN_KM, early));

  let final = positionOf(dest)?.approx ? FINAL_APPROX_KM : FINAL_KM;
  const gap = destKm != null && before != null ? destKm - before : null;
  if (gap != null && gap > 0 && gap < 1) {
    final = Math.max(ARRIVED_KM * 2, Math.min(final, gap / 2));
  }
  return {early, final: Math.min(final, early)};
};

/**
 * Where the traveller is along the route, from a reading: the two stops they
 * are between (by index), the road km covered, and stops / km left to the
 * destination. Only stops with a position are used; null when fewer than two
 * have one before the destination.
 */
export const progressOn = (stops, destIndex, at) => {
  const known = [];
  for (let i = 0; i <= destIndex; i += 1) {
    if (positionOf(stops[i]) && roadKm(stops[i]) != null) {
      known.push(i);
    }
  }
  if (known.length < 2) {
    return null;
  }

  let best = null;
  for (let k = 0; k < known.length - 1; k += 1) {
    const a = stops[known[k]];
    const b = stops[known[k + 1]];
    const pa = positionOf(a);
    const pb = positionOf(b);
    // Project onto the segment in a flat local frame: fine over a few km.
    const kx = Math.cos(rad((pa.lat + pb.lat) / 2));
    const bx = (pb.lng - pa.lng) * kx;
    const by = pb.lat - pa.lat;
    const px = (at.lng - pa.lng) * kx;
    const py = at.lat - pa.lat;
    const len2 = bx * bx + by * by;
    const t = len2 > 0 ? Math.max(0, Math.min(1, (px * bx + py * by) / len2)) : 0;
    const off = kmBetween(at, {lat: pa.lat + t * by, lng: pa.lng + (t * bx) / (kx || 1)});
    if (!best || off < best.off) {
      best = {off, from: known[k], to: known[k + 1], t};
    }
  }

  const fromKm = roadKm(stops[best.from]);
  const toKm = roadKm(stops[best.to]);
  const covered = fromKm + best.t * (toKm - fromKm);
  // Between two known stops there may be stops with no position: count
  // them by road km, so "stops left" stays right.
  let next = best.to;
  for (let i = best.from + 1; i < best.to; i += 1) {
    const km = roadKm(stops[i]);
    if (km != null && km > covered) {
      next = i;
      break;
    }
  }
  // Standing at a stop (within the arrived distance) counts as having reached
  // it: the next stop is the one after, not the one underfoot.
  while (next < destIndex && roadKm(stops[next]) != null && roadKm(stops[next]) - covered < ARRIVED_KM) {
    next += 1;
  }
  const destKm = roadKm(stops[destIndex]);
  return {
    fromIndex: Math.max(best.from, next - 1),
    toIndex: next,
    kmCovered: covered,
    kmLeft: Math.max(0, destKm - covered),
    stopsLeft: Math.max(0, destIndex - next + 1),
    offRouteKm: best.off,
  };
};

/** Minutes left at the speed seen lately (km/h), else the timetable's speed between the stops. */
export const minutesLeft = (stops, destIndex, progress, speedKmh) => {
  if (!progress) {
    return null;
  }
  let kmh = speedKmh;
  if (!(kmh >= 8)) {
    const a = stops[progress.fromIndex];
    const d = stops[destIndex];
    const mins = toMinutes(stopArrival(d)) - toMinutes(a?.dept_time || a?.arr_time);
    const km = roadKm(d) - roadKm(a);
    kmh = mins > 0 && km > 0 ? (km / mins) * 60 : 30;
  }
  return Math.max(1, Math.round((progress.kmLeft / kmh) * 60));
};

/**
 * How long to wait before the next GPS reading: closer means more often.
 * Far off (at home before the bus, the start of a long ride) it waits as
 * long as even a fast bus needs to come within a km of the early alert's
 * distance (`early`, km), up to 5 minutes, which spares the battery.
 */
export const nextCheckMs = (km, early = EARLY_MAX_KM) => {
  if (km == null) {
    return 25000;
  }
  if (km <= 1) {
    return 5000;
  }
  if (km <= 3) {
    return 10000;
  }
  const spare = ((km - early - 1) / BUS_TOP_KMH) * HOUR_MS;
  return Math.round(Math.min(LONGEST_CHECK_MS, Math.max(25000, spare)));
};

/** The starting memory of an alert for the stop at destIndex; it ends itself at `expiresAt` (ms). */
export const startRide = (stops, destIndex, now, expiresAt = now + MAX_RIDE_MS) => ({
  destIndex,
  siteId: stops[destIndex]?.site_id,
  serialNo: stops[destIndex]?.serial_no,
  state: STATE.WATCHING,
  startedAt: now,
  expiresAt,
  nearestKm: null,
  cameNear: false,
  wrongWaySent: false,
  last: null,
});

/** When an alert (or its ride) ends itself: its own time, or 4 hours on for one saved by an older build. */
export const expiryOf = r => r?.expiresAt ?? (r?.startedAt ?? 0) + MAX_RIDE_MS;

/**
 * One GPS reading, {lat, lng, accuracy (m), speed (m/s), time}, against the
 * ride so far. Returns the updated ride and the events to show, in order:
 * 'early', 'final', 'arrived', 'missed', 'wrong_way', 'expired'.
 * The ride never goes back a state, so an alert fires once.
 */
export const step = (stops, ride, reading) => {
  const events = [];
  if (reading.time > expiryOf(ride)) {
    return {ride: {...ride, state: STATE.MISSED}, events: ['expired']};
  }
  if (reading.accuracy != null && reading.accuracy > MAX_ACCURACY_M) {
    return {ride, events};
  }
  if (ride.state === STATE.ARRIVED || ride.state === STATE.MISSED) {
    return {ride, events};
  }

  const dest = stops[ride.destIndex];
  const at = positionOf(dest);
  if (!at) {
    return {ride, events};
  }
  const d = kmBetween(reading, at);
  const {early, final} = alertDistances(stops, ride.destIndex);
  const next = {...ride, last: {...reading, km: d}};
  next.nearestKm = ride.nearestKm == null ? d : Math.min(ride.nearestKm, d);
  next.cameNear = ride.cameNear || d <= PASS_NEAR_KM;

  if (d <= ARRIVED_KM) {
    next.state = STATE.ARRIVED;
    return {ride: next, events: ['arrived']};
  }

  // Passed it: came close, now well beyond and moving on, nearer the stop
  // after than the destination itself is.
  if (next.cameNear && d > PASS_BEYOND_KM && d > next.nearestKm + 0.2) {
    const after = positionOf(stops[ride.destIndex + 1]);
    if (!after || kmBetween(reading, after) < kmBetween(at, after)) {
      next.state = STATE.MISSED;
      return {ride: next, events: ['missed']};
    }
  }

  if (ride.state === STATE.WATCHING && d <= early) {
    next.state = STATE.EARLY_SENT;
    events.push('early');
  }
  if ((next.state === STATE.WATCHING || next.state === STATE.EARLY_SENT) && d <= final) {
    next.state = STATE.FINAL_SENT;
    events.push('final');
  }

  if (!next.cameNear && !ride.wrongWaySent && d > next.nearestKm + WRONG_WAY_KM) {
    next.wrongWaySent = true;
    events.push('wrong_way');
  }
  return {ride: next, events};
};

// `mins` past midnight on the day of `day`, in ms. setHours carries over
// midnight both ways, so 12 minutes before 00:05 is 11:53 PM the day before.
const onDay = (mins, day) => {
  const d = new Date(day);
  d.setHours(0, mins, 0, 0);
  return d.getTime();
};

/** The first time of day `mins` (minutes past midnight) at or after `from` (ms). */
export const nextAt = (mins, from) => {
  const at = onDay(mins, from);
  return at >= from ? at : onDay(mins + DAY_MIN, from);
};

/**
 * Minutes the bus takes from stop `from` to stop `to` (past midnight on a
 * night bus), by the times at the two ends only, so a wrong time at a stop
 * between doesn't matter. A stop with no time of its own goes by the timed
 * stop before it, the first stop by `startAt`. Null when the timetable can't
 * say: no time at either end, or a ride no bus takes (an error in the
 * timetable).
 */
export const rideMinutes = (stops, from, to, startAt = null) => {
  const arrive = toMinutes(stopArrival(stops[to]));
  let leave = null;
  for (let i = from; i >= 0 && leave == null; i -= 1) {
    leave = toMinutes(stopTime(stops[i]));
  }
  leave = leave ?? toMinutes(startAt);
  if (arrive == null || leave == null) {
    return null;
  }
  const minutes = (arrive - leave + DAY_MIN) % DAY_MIN;
  return minutes <= MAX_RIDE_MIN ? minutes : null;
};

/**
 * When the timetable's two warnings ring for a bus due at the stop at
 * `arrivesAt` (ms): early 12 minutes before; final 4 minutes before, or once
 * the bus has left the stop before when that is later (a minute before at
 * the latest), so "should be the next stop" is true by the timetable. Neither
 * before the bus leaves (`departsAt`): on a short ride the early one is left out.
 */
export const ringTimes = (stops, destIndex, arrivesAt, departsAt = null) => {
  const arrive = toMinutes(stopArrival(stops[destIndex]));
  let final = arrivesAt - FINAL_RING_MIN * MINUTE_MS;
  for (let i = destIndex - 1; i >= 0; i -= 1) {
    const before = toMinutes(stopTime(stops[i]));
    if (before != null) {
      const gap = (arrive - before + DAY_MIN) % DAY_MIN;
      if (arrive != null && gap <= MAX_GAP_MIN) {
        final = Math.max(final, Math.min(arrivesAt - gap * MINUTE_MS, arrivesAt - MINUTE_MS));
      }
      break;
    }
  }
  let early = arrivesAt - EARLY_RING_MIN * MINUTE_MS;
  if (departsAt != null) {
    final = Math.max(final, departsAt);
    early = early > departsAt ? early : null;
  }
  return {early, final, arrival: arrivesAt};
};

/**
 * What the timetable says about an alert set at `now` (ms), for the stop at
 * destIndex, boarding at boardIndex when known:
 *   timed      the route has times of day. false: its stops are timed from
 *              midnight, which is a length of road, not a time.
 *   arrivesAt  when the bus is due at the stop: the first such time since
 *              3 hours ago, so the 6:05 AM bus is this morning's until
 *              9:05 AM (late, or gone) and tomorrow's after that.
 *   departsAt  when it leaves the traveller's stop, else the route's first.
 *   rings      the timetable's warnings, {early, final, arrival}.
 * Times are ms, null where the timetable has none.
 */
export const alertTiming = (stops, destIndex, {route = null, boardIndex = null, now}) => {
  const {startAt} = routeSpan(route, stops);
  const arrive = toMinutes(stopArrival(stops[destIndex]));
  if (!startAt || arrive == null) {
    return {timed: !!startAt, arrivesAt: null, departsAt: null, rings: null};
  }
  const board = Number.isInteger(boardIndex) && boardIndex >= 0 && boardIndex < destIndex ? boardIndex : 0;
  const arrivesAt = nextAt(arrive, now - LATE_MS);
  const minutes = rideMinutes(stops, board, destIndex, startAt);
  const departsAt = minutes == null ? null : arrivesAt - minutes * MINUTE_MS;
  return {timed: true, arrivesAt, departsAt, rings: ringTimes(stops, destIndex, arrivesAt, departsAt)};
};

/**
 * Why an alert going by the timetable can't start, or null when it can:
 * 'no_time' (nothing to go by: no times, or a route timed from midnight) or
 * 'time_gone' (the bus was due already).
 */
export const timeRefusal = (timing, now) => {
  if (!timing?.rings) {
    return 'no_time';
  }
  return timing.arrivesAt <= now ? 'time_gone' : null;
};

/** Road km between two stops; null when their distances aren't known. */
export const roadKmBetween = (stops, from, to) => {
  const a = roadKm(stops[from]);
  const b = roadKm(stops[to]);
  return a == null || b == null ? null : Math.max(0, b - a);
};

/**
 * When an alert set at `now` (ms) ends itself. By the timetable: once the
 * bus is due and gone. By GPS: 3 hours after the bus is due, for a late one,
 * and never under 4 hours; on a route with no timetable, long enough for its
 * km at a bus's pace (up to 30 hours).
 */
export const rideExpiry = ({now, gps, arrivesAt = null, roadKm: km = null}) => {
  if (!gps && arrivesAt != null) {
    return arrivesAt + TIME_GRACE_MS;
  }
  if (arrivesAt != null) {
    return Math.max(now + MAX_RIDE_MS, arrivesAt + LATE_MS);
  }
  const ride = km > 0 ? (km / UNTIMED_KMH + 2) * HOUR_MS : 0;
  return now + Math.min(LONGEST_UNTIMED_MS, Math.max(MAX_RIDE_MS, ride));
};

/** The timetable's warnings, in the order they ring. */
export const RINGS = ['early', 'final'];

/**
 * The timetable's warnings at `now` (ms), those not rung yet (`sent`):
 *   due    whose time has come, in order: the last is the one to show
 *   later  [{kind, at}] still to come, to set ahead
 *   over   the bus is due and gone: the alert ends
 * `settle` (ms): how long after its time a warning set ahead counts as due,
 * so one Android is ringing just now isn't rung twice. 0 for warnings not
 * set ahead yet, which are due a moment early (notifee refuses past times).
 */
export const ringPlan = (rings, sent = {}, now, settle = 0) => {
  const plan = {due: [], later: [], over: !rings || now >= rings.arrival + TIME_GRACE_MS};
  if (plan.over) {
    return plan;
  }
  const dueBy = settle > 0 ? now - settle : now + SOON_MS;
  for (const kind of RINGS) {
    const at = rings[kind];
    if (at != null && !sent?.[kind]) {
      if (at <= dueBy) {
        plan.due.push(kind);
      } else if (at > now + SOON_MS) {
        plan.later.push({kind, at});
      }
    }
  }
  return plan;
};

/** When a timetable alert next rings (ms), the warnings `sent` aside; null when one is due now. */
export const nextRingAt = (rings, now, sent = {}) => {
  const plan = ringPlan(rings, sent, now);
  return plan.due.length || !plan.later.length ? null : plan.later[0].at;
};

/** The timetable's warnings already given, from a GPS ride's state: GPS rang them. */
export const sentFromState = (state, sent = {}) => ({
  ...sent,
  early: !!sent.early || state === STATE.EARLY_SENT || state === STATE.FINAL_SENT,
  final: !!sent.final || state === STATE.FINAL_SENT,
});

/** A GPS ride's state after the timetable rang its warnings: never back, so none rings twice. */
export const stateFromSent = (state, sent = {}) => {
  if (state !== STATE.WATCHING && state !== STATE.EARLY_SENT) {
    return state;
  }
  if (sent.final) {
    return STATE.FINAL_SENT;
  }
  return sent.early ? STATE.EARLY_SENT : state;
};

/**
 * An alert saved earlier, in the shape this build runs (version 2), or null
 * when it is unreadable. One saved by 3.1.0 gets the timetable's times, the
 * GPS flag (its stop has a position) and its expiry; its warnings were never
 * set ahead. `service` is never taken from storage: service.js starts the
 * location service again only through its own checks.
 */
export const upgradeSaved = saved => {
  if (!saved || !Array.isArray(saved.stops) || !saved.stops[saved.destIndex] || !saved.ride) {
    return null;
  }
  if (saved.v === 2) {
    return {...saved, service: false};
  }
  const {stops, destIndex} = saved;
  const gps = canTrack(stops[destIndex]);
  const timing = alertTiming(stops, destIndex, {route: saved.route, now: saved.startedAt});
  const arrivesAt = saved.schedule?.arrival ?? timing.arrivesAt;
  const departsAt = arrivesAt === timing.arrivesAt ? timing.departsAt : null;
  const expiresAt = rideExpiry({
    now: saved.startedAt,
    gps,
    arrivesAt,
    roadKm: roadKmBetween(stops, 0, destIndex),
  });
  return {
    ...saved,
    v: 2,
    gps,
    service: false,
    timed: timing.timed,
    boardIndex: null,
    arrivesAt,
    departsAt,
    schedule: saved.mode === 'time' && arrivesAt != null ? ringTimes(stops, destIndex, arrivesAt, departsAt) : null,
    timeSent: saved.timeSent || {},
    armed: false,
    expiresAt,
    ride: {...saved.ride, expiresAt},
  };
};

/**
 * What an alert saved earlier does at start-up: 'drop' it (over, or gone),
 * or carry on following 'gps' or by the 'time'table.
 */
export const resumeAs = (saved, now) => {
  const state = saved?.ride?.state;
  if (!saved || state === STATE.ARRIVED || state === STATE.MISSED || now > expiryOf(saved)) {
    return 'drop';
  }
  if (saved.gps) {
    return 'gps';
  }
  return ringPlan(saved.schedule, saved.timeSent, now).over ? 'drop' : 'time';
};

/** The traveller's own name for a stop. */
export const stopName = (stop, lang) =>
  (lang === 'mr' && stop?.site?.mr_name) || stop?.site?.name || stop?.name || '';
