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
import {stopArrival, toMinutes} from '../busTime';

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
/** The alert ends itself after this long, whatever happens. */
export const MAX_RIDE_MS = 4 * 60 * 60 * 1000;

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

/** How long to wait before the next GPS reading: closer means more often. */
export const nextCheckMs = km => (km == null || km > 3 ? 25000 : km > 1 ? 10000 : 5000);

/** The starting memory of an alert for the stop at destIndex. */
export const startRide = (stops, destIndex, now) => ({
  destIndex,
  siteId: stops[destIndex]?.site_id,
  serialNo: stops[destIndex]?.serial_no,
  state: STATE.WATCHING,
  startedAt: now,
  nearestKm: null,
  cameNear: false,
  wrongWaySent: false,
  last: null,
});

/**
 * One GPS reading, {lat, lng, accuracy (m), speed (m/s), time}, against the
 * ride so far. Returns the updated ride and the events to show, in order:
 * 'early', 'final', 'arrived', 'missed', 'wrong_way', 'expired'.
 * The ride never goes back a state, so an alert fires once.
 */
export const step = (stops, ride, reading) => {
  const events = [];
  if (reading.time - ride.startedAt > MAX_RIDE_MS) {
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

/**
 * When to alert with no GPS (a stop with no position, or GPS off): minutes
 * before the timetable's arrival at the stop, as Date times on the day of
 * `now`. Arrivals already gone are dropped. Null with no arrival time.
 */
export const timetableAlerts = (stops, destIndex, now = new Date()) => {
  const arrive = toMinutes(stopArrival(stops[destIndex]));
  if (arrive == null) {
    return null;
  }
  const at = mins => {
    const d = new Date(now);
    d.setHours(Math.floor(mins / 60), mins % 60, 0, 0);
    // A bus that arrives after midnight on a ride that started before it.
    if (d.getTime() < now.getTime() - 12 * 60 * 60 * 1000) {
      d.setDate(d.getDate() + 1);
    }
    return d;
  };
  return {
    early: at(arrive - 12),
    final: at(arrive - 4),
    arrival: at(arrive),
  };
};

/** The traveller's own name for a stop. */
export const stopName = (stop, lang) =>
  (lang === 'mr' && stop?.site?.mr_name) || stop?.site?.name || stop?.name || '';
