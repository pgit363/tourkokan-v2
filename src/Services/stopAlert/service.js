/**
 * Stop alert (TK-34): runs the alert while the traveller rides.
 *
 * Two ways to follow a ride:
 *
 * - By GPS (Android, a stop with a position, precise location allowed). The
 *   ongoing notification is a location foreground service (notify.js), which
 *   keeps this JavaScript running with the screen off. Each turn reads GPS,
 *   hands the reading to engine.js, and turns its events into warnings. With
 *   no usable fix for 5 minutes it goes by the timetable until GPS is back.
 * - By the timetable (a stop with no position, location not allowed, or an
 *   iPhone). Its two warnings are set ahead as alarms, which the phone rings
 *   even when the app isn't running, and the ongoing notification is a plain
 *   one. Never a service: Android 14+ stops the whole app when a location
 *   service starts without location allowed, and it did, in a loop, from
 *   3.1.0 (the Jan 2027 QA). A location service also starts only with the
 *   app on screen; otherwise it waits for the app to be on screen again.
 *
 * The ride is saved in AsyncStorage, so opening the app again after Android
 * stopped it carries on where it was (resumeStopAlert, from App.js).
 *
 * Screens follow the alert with subscribe() / getStopAlert(); useStopAlert.js
 * wraps that as a hook. Nothing here talks to the server.
 */
import notifee, {EventType} from '@notifee/react-native';
import Geolocation from '@react-native-community/geolocation';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {AppState, PermissionsAndroid, Platform} from 'react-native';
import i18n from '../../localization/i18n';
import {createLogger} from '../Logger';
import {
  MAX_ACCURACY_M,
  STATE,
  TIME_GRACE_MS,
  alertDistances,
  alertTiming,
  canTrack,
  expiryOf,
  minutesLeft,
  nextCheckMs,
  nextRingAt,
  progressOn,
  resumeAs,
  rideExpiry,
  ringPlan,
  ringTimes,
  roadKmBetween,
  sentFromState,
  startRide,
  stateFromSent,
  step,
  stopName,
  timeRefusal,
  upgradeSaved,
} from './engine';
import {clockText, liveView, upcomingLine} from './live';
import {
  ACTION,
  EARLY_ID,
  FINAL_ID,
  PLAIN_ID,
  RING_ID,
  askExactAlarms,
  askNotifications,
  cancelTimedRings,
  clearShown,
  endOngoing,
  exactAlarmsAllowed,
  hidePlain,
  openAlarmSettings,
  pendingRings,
  renameChannels,
  ring,
  ringAt,
  showNotice,
  showOngoing,
  stopRinging,
  unsetTimedRings,
} from './notify';

const log = createLogger('StopAlert');
const KEY = 'stopAlert.active';
/** No usable GPS fix for this long: go by the timetable. */
const NO_FIX_MS = 5 * 60 * 1000;
/** Time mode checks the clock this often. */
const TIME_TICK_MS = 30 * 1000;
/** A warning set ahead counts as not rung when it is still waiting this long after its time. */
const SETTLE_MS = 60 * 1000;
/** The ids of the timetable's warnings, in the order they ring. */
const RING_IDS = {early: EARLY_ID, final: FINAL_ID};
const RING_KINDS = ['early', 'final'];
/**
 * The early warning is taken away this long before the final one rings:
 * Android 16 groups two warnings showing together, and moving the final one
 * into that group silences its looping ring.
 */
const EARLY_CLEAR_MS = 30 * 1000;
/** With the final warning due sooner than this, the early one isn't rung at all. */
const EARLY_MIN_MS = 90 * 1000;

let current = null; // the running alert
let timer = null; // its next turn, waiting
let turning = null; // its turn running now
let finishing = null; // an alert being ended
let finishService = null; // ends the location service's task
let gpsStarting = null; // {ride, promise}: the location service being started
let shown = null; // what the ongoing notification shows, so the same isn't posted again
let ended = 0; // alerts ended so far: a start-up resume that overlapped a Stop gives up
let arming = Promise.resolve(); // warnings being set ahead (armAhead), one ride at a time
const listeners = new Set();

const t = (key, values) => i18n.t(`STOP_ALERT.${key}`, values);
const tr = (key, values) => i18n.t(key, values);
const lang = () => (i18n.language === 'mr' ? 'mr' : 'en');
const nameOf = ride => stopName(ride.stops[ride.destIndex], lang());
const validBoard = (boardIndex, destIndex) =>
  Number.isInteger(boardIndex) && boardIndex >= 0 && boardIndex < destIndex ? boardIndex : null;

const emit = () => listeners.forEach(fn => fn(current));

/** Follow the alert: fn(alert | null) on every change. Returns the unsubscribe. */
export const subscribe = fn => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

/** The running alert, or null. */
export const getStopAlert = () => current;

/** Whether "Alarms & reminders" is on (Android 12+), for the sheet's note; and its setting. */
export {exactAlarmsAllowed, openAlarmSettings};

// Only what the alert needs from each stop, so the saved ride stays small.
const slim = stop => ({
  serial_no: stop?.serial_no,
  site_id: stop?.site_id,
  distance: stop?.distance ?? null,
  arr_time: stop?.arr_time ?? null,
  dept_time: stop?.dept_time ?? null,
  site: {
    name: stop?.site?.name ?? '',
    mr_name: stop?.site?.mr_name ?? null,
    position: stop?.site?.position ?? null,
  },
});

// The route card fields the route page and its report form read, so the home
// card can open the route again (its stops are fetched there).
const slimRoute = route =>
  route?.id
    ? {
        id: route.id,
        name: route.name ?? '',
        source_place: route.source_place ?? null,
        destination_place: route.destination_place ?? null,
        bus_type: route.bus_type ?? null,
        start_time: route.start_time ?? null,
        end_time: route.end_time ?? null,
        total_time: route.total_time ?? null,
        distance: route.distance ?? null,
      }
    : null;

const save = () => (current ? AsyncStorage.setItem(KEY, JSON.stringify(current)) : AsyncStorage.removeItem(KEY));

const loadSaved = async () => {
  try {
    return upgradeSaved(JSON.parse((await AsyncStorage.getItem(KEY)) || 'null'));
  } catch (e) {
    return null;
  }
};

const readGps = () =>
  new Promise((resolve, reject) =>
    Geolocation.getCurrentPosition(
      p =>
        resolve({
          lat: p.coords.latitude,
          lng: p.coords.longitude,
          accuracy: p.coords.accuracy,
          speed: p.coords.speed,
          time: Date.now(),
        }),
      reject,
      {enableHighAccuracy: true, timeout: 20000, maximumAge: 5000},
    ),
  );

// A reading too rough to place the bus by (approximate location only, a poor fix).
const rough = reading => reading.accuracy != null && reading.accuracy > MAX_ACCURACY_M;

const FINE = PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION;
const COARSE = PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION;

/**
 * Asks for location, precise and approximate together as Android 12+ wants
 * (it may ignore a request for precise alone). True only for precise:
 * approximate can't tell one stop from the next.
 */
const askLocation = async () => {
  const got = await PermissionsAndroid.requestMultiple([FINE, COARSE]);
  return got?.[FINE] === PermissionsAndroid.RESULTS.GRANTED;
};

/** Whether precise location is allowed now. */
const hasLocation = () => PermissionsAndroid.check(FINE).catch(() => false);

/**
 * Whether the app is on screen, the only time Android 14+ lets a location
 * service start. Just after a permission dialog AppState may not have caught
 * up, so this waits a moment for it.
 */
const onScreen = (wait = 2000) =>
  AppState.currentState === 'active'
    ? Promise.resolve(true)
    : new Promise(resolve => {
        let quit = null;
        const sub = AppState.addEventListener('change', state => {
          if (state === 'active') {
            end(true);
          }
        });
        function end(value) {
          clearTimeout(quit);
          sub.remove();
          resolve(value);
        }
        quit = setTimeout(() => end(false), wait);
      });

/** The speed seen lately, km/h: the phone's when it gives one, else from the last two readings. */
const speedFrom = (previous, reading) => {
  if (reading.speed != null && reading.speed >= 0) {
    return reading.speed * 3.6;
  }
  if (previous?.lat == null || !(reading.time > previous.time)) {
    return null;
  }
  const dLat = (reading.lat - previous.lat) * 111;
  const dLng = (reading.lng - previous.lng) * 111 * Math.cos((reading.lat * Math.PI) / 180);
  return (Math.sqrt(dLat * dLat + dLng * dLng) / (reading.time - previous.time)) * 3600000;
};

// How long a plain ongoing notification stays: until the ride is over, even
// if the app isn't running then. None when that is under a minute away.
const ongoingTimeout = (ride, now) => {
  const end = ride.schedule ? ride.schedule.arrival + TIME_GRACE_MS : expiryOf(ride);
  return end - now > 60000 ? end - now : undefined;
};

// Without Alarms & reminders the final warning may ring late, and the early
// one, not given to the phone, comes only if the app is running then (a
// location service keeps it running).
const timetableKey = ride => {
  if (ride.exact !== false || ride.timeSent?.final) {
    return 'BY_TIMETABLE';
  }
  const appOnly = !ride.service && !ride.timeSent?.early && !setAhead(ride, 'early');
  return appOnly ? 'BY_TIMETABLE_APP_EARLY' : 'BY_TIMETABLE_LATE';
};

const updateOngoing = async ride => {
  const now = Date.now();
  const title = t('GOING_TO', {stop: nameOf(ride)});
  let body;
  if (ride.mode === 'time') {
    body = ride.schedule ? t(timetableKey(ride), {time: clockText(ride.schedule.arrival, tr)}) : t('WAITING_GPS');
  } else if (!ride.ride.last) {
    body = t('WAITING_GPS');
  } else if (ride.progress) {
    const p = ride.progress;
    body = t(p.stopsLeft === 1 ? 'LEFT_ONE' : 'LEFT', {
      count: p.stopsLeft,
      km: p.kmLeft.toFixed(p.kmLeft < 10 ? 1 : 0),
      mins: ride.minutes ?? '—',
    });
  } else {
    body = t('KM_AWAY', {km: ride.ride.last.km.toFixed(1)});
  }
  ride.text = {title, body};
  // The delivery-tracker view for the notification: progress bar and the stops to come.
  if (ride.progress && ride.startKmLeft == null) {
    ride.startKmLeft = ride.progress.kmLeft;
  }
  const live = liveView(ride, tr, lang(), now);
  const lines = live.upcoming.map(u => upcomingLine(u, tr));
  const key = JSON.stringify([ride.service, live.title, live.line, live.percent, lines]);
  if (key === shown) {
    return;
  }
  await showOngoing(live.title, live.line, {
    percent: live.percent,
    lines,
    service: ride.service,
    timeoutAfter: ride.service ? undefined : ongoingTimeout(ride, now),
  });
  shown = key;
};

/**
 * Ends the alert: nothing runs, rings or shows for it any more, except a GPS
 * warning already showing (the "You've reached" one). One at a time.
 */
const finish = () => {
  if (!finishing) {
    ended += 1;
    finishing = (async () => {
      const ride = current;
      const service = !!ride?.service || !!finishService;
      current = null;
      clearTimeout(timer);
      timer = null;
      shown = null;
      // The service's task ends first: notifee takes its notification away then.
      const end = finishService;
      finishService = null;
      end?.();
      await save().catch(() => {});
      await endOngoing({service});
      await cancelTimedRings();
      emit();
    })().finally(() => {
      finishing = null;
    });
  }
  return finishing;
};

// A GPS event: ring it, and end the alert once at the stop or past it.
const handle = async (ride, event) => {
  const stop = nameOf(ride);
  switch (event) {
    case 'early':
      await ring(t('EARLY_TITLE', {stop}), t('EARLY_BODY', {stop}));
      break;
    case 'final':
      await ring(t('FINAL_TITLE', {stop}), t('FINAL_BODY', {stop}), {repeat: true});
      break;
    case 'arrived':
      await ring(t('ARRIVED_TITLE', {stop}), t('ARRIVED_BODY'));
      await finish();
      break;
    case 'missed': {
      const next = ride.stops[ride.destIndex + 1];
      await ring(
        t('MISSED_TITLE', {stop}),
        next ? t('MISSED_BODY', {next: stopName(next, lang())}) : t('MISSED_BODY_END'),
      );
      await finish();
      break;
    }
    case 'wrong_way':
      await ring(t('WRONG_WAY_TITLE'), t('WRONG_WAY_BODY', {stop}));
      break;
    case 'expired':
      await finish();
      break;
    default:
  }
};

// One of the timetable's warnings, at `at` (ms): the same shown now or set ahead.
const timedRing = (ride, kind, at) => {
  const stop = nameOf(ride);
  const s = ride.schedule;
  return kind === 'early'
    ? {
        id: EARLY_ID,
        title: t('EARLY_TITLE', {stop}),
        // 12 when it rings on time; fewer when the app rings it late.
        body: t('EARLY_BODY_TIME', {stop, mins: Math.max(1, Math.round((s.arrival - at) / 60000))}),
        canStop: true,
        // Gone just before the final one comes, so the two never show together.
        timeoutAfter: s.final - at - EARLY_CLEAR_MS,
        until: s.final - EARLY_CLEAR_MS,
      }
    : {
        id: FINAL_ID,
        title: t('FINAL_TITLE_TIME', {stop}),
        body: t('FINAL_BODY_TIME', {stop}),
        repeat: true,
        timeoutAfter: s.arrival + TIME_GRACE_MS - at,
        until: s.arrival + TIME_GRACE_MS,
      };
};

// Whether the phone was given this warning to ring. Rides saved before that
// was kept had all of theirs set ahead.
const setAhead = (ride, kind) => (ride.ahead ? !!ride.ahead[kind] : true);

// When it rings first, for the toast: only a warning the phone was given (the
// early one without Alarms & reminders rings only with the app open then).
const firstRingAt = ride => {
  const plan = ringPlan(ride.schedule, ride.timeSent, Date.now());
  return plan.due.length ? null : plan.later.find(({kind}) => setAhead(ride, kind))?.at ?? null;
};

/**
 * The timetable's warnings for a ride going by it. Rings the one whose time
 * has come, unless the phone already rang it (set ahead, and no longer
 * waiting), and sets ahead those still to come, so they ring even when the
 * app isn't running. `rearm` sets them ahead again (after a restart, a new
 * language, Alarms & reminders turned on).
 */
const syncRings = async (ride, {rearm = false} = {}) => {
  const now = Date.now();
  const s = ride.schedule;
  const fresh = !ride.armed;
  const plan = ringPlan(s, ride.timeSent, now, fresh ? 0 : SETTLE_MS);
  if (plan.over) {
    return;
  }
  // One the phone wasn't given (the early one, with Alarms & reminders off)
  // is the app's to ring as soon as its time comes: nothing to wait for.
  const own = fresh ? [] : ringPlan(s, ride.timeSent, now).due.filter(kind => !setAhead(ride, kind));
  const due = RING_KINDS.filter(kind => plan.due.includes(kind) || own.includes(kind));
  if (due.length) {
    const waiting = fresh ? null : await pendingRings();
    // Never set ahead, or still waiting long after its time (Alarms &
    // reminders off, or a phone that dropped it): it didn't ring.
    const missed = due.filter(
      kind => fresh || !setAhead(ride, kind) || !waiting || waiting.has(RING_IDS[kind]),
    );
    due.forEach(kind => {
      ride.timeSent[kind] = true;
    });
    if (missed.length) {
      await unsetTimedRings(missed.map(kind => RING_IDS[kind]));
    }
    const last = due[due.length - 1];
    // Not the early one with the final one about to ring: gone again at once.
    const tooLate = last === 'early' && s.final - now < EARLY_MIN_MS;
    if (current === ride && missed.includes(last) && !tooLate) {
      const r = timedRing(ride, last, now);
      await ring(r.title, r.body, r);
    }
  }
  if (current !== ride) {
    return;
  }
  if (fresh || rearm) {
    // One ride at a time: every ride's warnings have the same two ids.
    const done = arming.then(() => armAhead(ride, plan.later, {fresh, rearm}));
    arming = done.catch(() => {});
    if (!(await done)) {
      return;
    }
  }
  ride.armed = true;
};

/**
 * Sets ahead the timetable's warnings still to come (`later`), so they ring
 * even when the app isn't running, and keeps which ones the phone has. False
 * when the ride was stopped meanwhile: then nothing this set stays.
 */
const armAhead = async (ride, later, {fresh, rearm}) => {
  if (rearm) {
    ride.exact = await exactAlarmsAllowed();
  }
  const ahead = fresh ? {} : {early: setAhead(ride, 'early'), final: setAhead(ride, 'final')};
  const set = [];
  // Stopped, or following GPS again (the app came on screen meanwhile): what
  // this set goes, or the timetable would ring in the middle of a GPS ride.
  const gone = () => current !== ride || ride.mode !== 'time' || !ride.schedule;
  for (const {kind, at} of later) {
    ahead[kind] = false;
    if (gone()) {
      break;
    }
    // Without Alarms & reminders Android rings a warning when it gets round
    // to it: the early one with the final one, and then one short chime
    // plays for both. So only the final one is set ahead; the app rings the
    // early one itself if it is running then.
    if (ride.exact === false && kind === 'early') {
      await unsetTimedRings([EARLY_ID]);
      continue;
    }
    const r = timedRing(ride, kind, at);
    ahead[kind] = await ringAt(r.id, at, r.title, r.body, {...r, exact: ride.exact !== false}).then(
      () => true,
      e => {
        log.warn('[ring at]', e?.message || e);
        return false;
      },
    );
    if (ahead[kind]) {
      set.push(r.id);
    }
  }
  if (gone()) {
    if (set.length) {
      await unsetTimedRings(set);
    }
    return false;
  }
  ride.ahead = ahead;
  return true;
};

/**
 * Alerts by the timetable instead of GPS (no usable fix for 5 minutes). Only
 * while the bus is still due: once its time has gone (a late bus, or GPS
 * lost long after) the timetable says nothing useful, so no warnings; the
 * alert keeps waiting for GPS rather than ringing at once for a stop that
 * may be far away. What GPS already rang counts as rung.
 */
// Back to GPS: the timetable's early warning, if still showing, goes, so GPS's
// final isn't shown with it (grouped, its ring cut). A timetable final that is
// ringing stays: GPS counts it as rung and won't ring it again.
const clearTimetableEarly = () => clearShown([EARLY_ID]);

const toTimeMode = async ride => {
  const now = Date.now();
  ride.mode = 'time';
  ride.schedule =
    ride.arrivesAt != null && ride.arrivesAt > now
      ? ringTimes(ride.stops, ride.destIndex, ride.arrivesAt, ride.departsAt)
      : null;
  ride.timeSent = sentFromState(ride.ride.state, ride.timeSent || {});
  ride.armed = false;
  ride.exact = await exactAlarmsAllowed();
  // A GPS warning still showing goes, or the timetable's final would show with
  // it, and Android 16 groups two warnings showing together, which cuts the
  // final's looping ring. Not GPS's own final: the timetable won't ring another.
  if (ride.ride.state !== STATE.FINAL_SENT) {
    await clearShown([RING_ID]);
  }
  if (ride.schedule && current === ride && ride.mode === 'time') {
    await syncRings(ride);
  }
};

/** GPS back with a usable fix: follow it again; the timetable's warnings still to come are dropped. */
const backToGps = async ride => {
  if (!ride.gps || !ride.service) {
    return;
  }
  let reading;
  try {
    reading = await readGps();
  } catch (e) {
    return; // still no fix
  }
  if (current !== ride || rough(reading)) {
    return;
  }
  ride.mode = 'gps';
  ride.noFixSince = null;
  ride.lastFixAt = reading.time;
  ride.ride = {...ride.ride, state: stateFromSent(ride.ride.state, ride.timeSent)};
  await unsetTimedRings();
  await clearTimetableEarly();
};

const gpsTurn = async ride => {
  let reading = null;
  try {
    reading = await readGps();
  } catch (e) {
    log.warn('[gps]', e?.message || e);
  }
  if (current !== ride) {
    return null;
  }
  // No reading, or one too rough to use: after 5 minutes of that, the timetable.
  if (!reading || rough(reading)) {
    const now = Date.now();
    ride.noFixSince = ride.noFixSince ?? now;
    if (now - ride.noFixSince > NO_FIX_MS) {
      await toTimeMode(ride);
    }
    return current === ride ? 15000 : null;
  }

  ride.noFixSince = null;
  const speed = speedFrom(ride.ride.last, reading);
  ride.speed = speed == null ? ride.speed : speed;
  ride.lastFixAt = reading.time;
  const {ride: next, events} = step(ride.stops, ride.ride, reading);
  ride.ride = next;
  ride.progress = progressOn(ride.stops, ride.destIndex, reading);
  ride.minutes = minutesLeft(ride.stops, ride.destIndex, ride.progress, ride.speed);
  for (const event of events) {
    await handle(ride, event);
    if (current !== ride) {
      return null;
    }
  }
  return nextCheckMs(next.last?.km, alertDistances(ride.stops, ride.destIndex).early);
};

const timeTurn = async ride => {
  if (ride.schedule) {
    // Alarms & reminders turned on meanwhile: set the warnings ahead again, on time now.
    const rearm = ride.exact === false && (await exactAlarmsAllowed());
    await syncRings(ride, {rearm});
    if (current !== ride) {
      return null;
    }
    if (ringPlan(ride.schedule, ride.timeSent, Date.now()).over) {
      if (!ride.gps || !(await hasLocation())) {
        await stopRinging();
        await finish();
        return null;
      }
      // A ride GPS can follow outlives the timetable (a late bus): it waits
      // for GPS until its own expiry, as toTimeMode does once the time has gone.
      // The timetable's warnings came too early for that bus, so only what GPS
      // itself rang counts: back, it warns again as the bus really comes near.
      ride.schedule = null;
      ride.timeSent = sentFromState(ride.ride.state);
      await cancelTimedRings();
      if (current !== ride) {
        return null;
      }
    }
  }
  await backToGps(ride);
  return current === ride ? TIME_TICK_MS : null;
};

/**
 * The alert's turns, one at a time whoever asks: the location service's
 * task, a start, a restart, the app coming back on screen. A turn that ends
 * after its ride was stopped or replaced leaves the new one alone.
 */
const loop = () => {
  if (!current || timer || turning) {
    return;
  }
  turning = turn().finally(() => {
    turning = null;
    // A ride started while that turn ran gets its own.
    if (current && !timer) {
      loop();
    }
  });
};

const later = ms => {
  clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    loop();
  }, ms);
};

const turn = async () => {
  const ride = current;
  try {
    if (Date.now() > expiryOf(ride)) {
      await finish();
      return;
    }
    const wait = ride.mode === 'gps' ? await gpsTurn(ride) : await timeTurn(ride);
    if (current !== ride || wait == null) {
      return;
    }
    await updateOngoing(ride);
    if (current !== ride) {
      return;
    }
    await save();
    if (current !== ride) {
      return;
    }
    emit();
    later(wait);
  } catch (e) {
    log.warn('[turn]', e);
    if (current === ride) {
      later(15000);
    }
  }
};

/**
 * Starts the location service for a ride followed by GPS: only on Android,
 * with precise location allowed and the app on screen. Its task then runs
 * the turns. False when it can't (the ride goes by the timetable meanwhile).
 */
const startGps = ride => {
  if (gpsStarting?.ride === ride) {
    return gpsStarting.promise;
  }
  const before = gpsStarting?.promise;
  const promise = (async () => {
    await before?.catch(() => {});
    if (ride.service) {
      return true;
    }
    if (Platform.OS !== 'android' || !ride.gps || !(await hasLocation()) || !(await onScreen())) {
      return false;
    }
    // Past its end (the app was away meanwhile): the turn ends it, rather than
    // a new location service bringing it back for hours.
    if (current !== ride || Date.now() > expiryOf(ride)) {
      return false;
    }
    const wasTime = ride.mode === 'time';
    const was = {mode: ride.mode, ride: ride.ride, expiresAt: ride.expiresAt};
    ride.service = true;
    ride.mode = 'gps';
    if (wasTime) {
      // Back from the timetable: what it rang counts as rung, and GPS keeps going for a late bus.
      ride.noFixSince = null;
      ride.expiresAt = Math.max(
        expiryOf(ride),
        rideExpiry({
          now: Date.now(),
          gps: true,
          arrivesAt: ride.arrivesAt,
          roadKm: roadKmBetween(ride.stops, ride.boardIndex ?? 0, ride.destIndex),
        }),
      );
      ride.ride = {...ride.ride, state: stateFromSent(ride.ride.state, ride.timeSent), expiresAt: ride.expiresAt};
    }
    shown = null;
    try {
      await updateOngoing(ride);
    } catch (e) {
      log.warn('[gps start]', e?.message || e);
      Object.assign(ride, was, {service: false});
      return false;
    }
    if (wasTime) {
      await unsetTimedRings();
      await clearTimetableEarly();
    }
    await hidePlain();
    return true;
  })();
  gpsStarting = {ride, promise};
  promise
    .finally(() => {
      if (gpsStarting?.promise === promise) {
        gpsStarting = null;
      }
    })
    .catch(() => {});
  return promise;
};

/**
 * A ride followed by GPS that can't have its location service now: it goes
 * by the timetable, warnings set ahead, until the service can start again
 * (the app back on screen with precise location allowed).
 */
const toTimeOnly = async ride => {
  if (ride.service || finishService) {
    ride.service = false;
    const end = finishService;
    finishService = null;
    end?.();
    await endOngoing({service: true});
  }
  shown = null;
  if (ride.mode !== 'time') {
    await toTimeMode(ride);
  } else if (ride.schedule) {
    await syncRings(ride, {rearm: true});
  }
};

// Back on screen: a ride that lost its location service (or never got it)
// can have it again; and a turn, since timers wait while the app is away.
// Going away: saved again, in case something cleared the app's storage
// meanwhile (signing in from a guest gate clears all of it).
const onAppState = state => {
  const ride = current;
  if (ride && state === 'background') {
    save().catch(() => {});
  }
  if (state !== 'active' || !ride) {
    return;
  }
  // Back on screen after its end: its turn now, which ends it.
  if (Date.now() > expiryOf(ride)) {
    clearTimeout(timer);
    timer = null;
    loop();
    return;
  }
  if (ride.gps && !ride.service && Platform.OS === 'android') {
    startGps(ride)
      .then(started => {
        if (started && current === ride) {
          save().catch(() => {});
          emit();
        }
      })
      .catch(e => log.warn('[gps again]', e));
  }
  loop();
};

// The warnings set ahead carry their words: set them again in the new language.
const onLanguage = () => {
  renameChannels();
  const ride = current;
  if (!ride) {
    return;
  }
  shown = null;
  (async () => {
    if (ride.mode === 'time' && ride.schedule) {
      await syncRings(ride, {rearm: true});
    }
    if (current === ride) {
      await updateOngoing(ride);
      emit();
    }
  })().catch(e => log.warn('[language]', e));
};

/**
 * A timetable warning set ahead has rung. The phone sets them again after a
 * restart at their old time, so one can ring long after its alert ended:
 * that one is taken away at once. One with nothing saved about its alert
 * (the app's storage cleared) still belongs while inside its own time.
 */
const onTimedRing = async (id, notification) => {
  const ride = current || (await loadSaved());
  const s = ride?.schedule;
  if (!ride && Date.now() <= Number(notification?.data?.until)) {
    return;
  }
  if (!s || ride.mode !== 'time' || Date.now() > s.arrival + TIME_GRACE_MS) {
    await notifee.cancelNotification(id).catch(() => {});
    return;
  }
  const now = Date.now();
  // The early one given late (the phone was off, or restarting): its time to
  // go is counted from now, so it would still show when the final one comes.
  // Just before the final one it goes; otherwise it is shown again, silently,
  // to go in time, saying the minutes really left.
  if (id === EARLY_ID && s.early != null && now > s.early + EARLY_CLEAR_MS / 2) {
    if (s.final - now < EARLY_MIN_MS) {
      await notifee.cancelNotification(id).catch(() => {});
    } else {
      const r = timedRing(ride, 'early', now);
      await ring(r.title, r.body, {...r, quiet: true}).catch(() => {});
    }
  }
  if (ride === current) {
    ride.timeSent[id === FINAL_ID ? 'final' : 'early'] = true;
    if (id === FINAL_ID) {
      ride.timeSent.early = true;
    }
    await save().catch(() => {});
    emit();
  }
};

/**
 * Registered once at start-up (index.js): the location service's task, and
 * the notifications' buttons and events, also while the app is in the
 * background.
 */
export const registerStopAlertService = () => {
  notifee.registerForegroundService(
    () =>
      new Promise(resolve => {
        // Only ever started for the running ride (startGps); anything else ends at once.
        if (!current?.service) {
          resolve();
          return;
        }
        finishService = resolve;
        loop();
      }),
  );
  notifee.onBackgroundEvent(onEvent);
  notifee.onForegroundEvent(onEvent);
  AppState.addEventListener('change', onAppState);
  i18n.on?.('languageChanged', onLanguage);
};

/** The buttons on the notifications (Stop alert, I'm off), and warnings set ahead ringing. */
export const onEvent = async ({type, detail}) => {
  const id = detail?.notification?.id;
  if (type === EventType.ACTION_PRESS) {
    const action = detail?.pressAction?.id;
    if (action === ACTION.STOP || action === ACTION.OFF) {
      await stopStopAlert();
    }
  } else if (type === EventType.DELIVERED && (id === EARLY_ID || id === FINAL_ID)) {
    await onTimedRing(id, detail.notification);
  } else if (type === EventType.DISMISSED && id === PLAIN_ID) {
    // Android 14+ lets it be swiped away; it stays while the alert runs, for its Stop button.
    const ride = current;
    if (ride && !ride.service && ongoingTimeout(ride, Date.now())) {
      shown = null;
      await updateOngoing(ride).catch(() => {});
    }
  }
};

/**
 * What the sheet can say before anything is asked (pure, no permissions):
 *   gps      the alert can follow GPS (Android, a stop with a position)
 *   refusal  why it can't start at all: 'no_time' or 'time_gone' (by the timetable)
 *   ringAt   by the timetable, when it rings first (ms); null when at once
 *   leavesAt when the bus leaves (ms), or null
 */
export const previewStopAlert = ({route, stops, destIndex, boardIndex = null}, now = Date.now()) => {
  const target = stops?.[destIndex];
  if (!target) {
    return null;
  }
  const timing = alertTiming(stops, destIndex, {route, boardIndex: validBoard(boardIndex, destIndex), now});
  const gps = Platform.OS === 'android' && canTrack(target);
  const refusal = gps ? null : timeRefusal(timing, now);
  return {
    gps,
    refusal,
    ringAt: gps || refusal ? null : nextRingAt(timing.rings, now),
    leavesAt: timing.departsAt,
  };
};

/**
 * Starts the alert for the stop at destIndex of a route's stops; boardIndex
 * is where the traveller gets on, when known. Resolves to {result, ringAt}.
 * result: 'started' (by GPS), 'time' (by the timetable), 'time_no_location'
 * (by the timetable, location not allowed), or why not: 'no_notifications',
 * 'no_location', 'no_alarms', 'no_alarms_no_location' (precise location
 * refused, so it would go by the timetable), 'no_time', 'time_gone', 'failed'. ringAt: when
 * a timetable alert rings first (ms), null when at once.
 */
export const startStopAlert = async ({route, stops, destIndex, boardIndex = null}) => {
  await finishing;
  const target = stops?.[destIndex];
  if (!target) {
    return {result: 'failed'};
  }
  let now = Date.now();
  const board = validBoard(boardIndex, destIndex);
  let timing = alertTiming(stops, destIndex, {route, boardIndex: board, now});
  const canGps = Platform.OS === 'android' && canTrack(target);
  // By the timetable: whether it can go at all, before anything is asked.
  let refusal = timeRefusal(timing, now);
  if (!canGps && refusal) {
    return {result: refusal};
  }
  if (!(await askNotifications())) {
    return {result: 'no_notifications'};
  }
  const gps = canGps && (await askLocation());
  if (canGps && !gps && refusal) {
    return {result: 'no_location'};
  }
  // A warning set ahead needs Alarms & reminders (Android 12+) to ring on
  // time. Its setting opens straight away where the sheet said it would (a
  // stop going by the timetable). After a location answer it doesn't jump
  // there unannounced: the sheet says why, with a button to it.
  if (!gps && !(await (canGps ? exactAlarmsAllowed() : askExactAlarms()))) {
    return {result: canGps ? 'no_alarms_no_location' : 'no_alarms'};
  }
  // The questions can take a while (a settings page): the timetable as it is now.
  now = Date.now();
  timing = alertTiming(stops, destIndex, {route, boardIndex: board, now});
  refusal = timeRefusal(timing, now);
  if (!gps && refusal) {
    return {result: canGps ? 'no_location' : refusal};
  }

  if (current) {
    await stopStopAlert();
  }
  await finishing;
  // What an ended alert left showing ("You've reached…") goes: shown with this
  // one's final warning, Android 16 would group them and cut its looping ring.
  await stopRinging();
  const slimStops = stops.map(slim);
  const expiresAt = rideExpiry({
    now,
    gps,
    arrivesAt: timing.arrivesAt,
    roadKm: roadKmBetween(slimStops, board ?? 0, destIndex),
  });
  const ride = {
    v: 2,
    routeId: route?.id ?? null,
    routeName: route?.name ?? '',
    route: slimRoute(route),
    stops: slimStops,
    destIndex,
    boardIndex: board,
    ride: startRide(slimStops, destIndex, now, expiresAt),
    mode: gps ? 'gps' : 'time',
    // The stop can be followed by GPS: it is again, once location is allowed and the app on screen.
    gps: canGps,
    service: false,
    timed: timing.timed,
    arrivesAt: timing.arrivesAt,
    departsAt: timing.departsAt,
    schedule: gps ? null : timing.rings,
    timeSent: {},
    armed: false,
    exact: true,
    startedAt: now,
    expiresAt,
  };
  current = ride;
  shown = null;
  try {
    if (gps && !(await startGps(ride))) {
      if (refusal) {
        throw new Error('the location service did not start');
      }
      await toTimeOnly(ride);
    } else if (!gps) {
      await syncRings(ride);
    }
    if (current !== ride) {
      return {result: 'failed'};
    }
    if (!ride.service) {
      await updateOngoing(ride);
    }
    await save();
  } catch (e) {
    log.warn('[start]', e?.message || e);
    if (current === ride) {
      await stopStopAlert();
    }
    return {result: 'failed'};
  }
  emit();
  if (!ride.service) {
    loop();
  }
  if (ride.service) {
    return {result: 'started', ringAt: null};
  }
  return {
    result: canGps && !gps ? 'time_no_location' : 'time',
    ringAt: firstRingAt(ride),
  };
};

/** Ends the alert: the Stop alert button, here or on a notification. */
export const stopStopAlert = async () => {
  await stopRinging();
  await finish();
};

/**
 * At start-up: an alert saved by a ride that Android stopped carries on,
 * unless it is over. One followed by GPS gets its location service again
 * only with precise location allowed and the app on screen; otherwise it
 * goes by the timetable, or, with neither, ends with a note saying so.
 * Warnings left from an alert that is over are taken away.
 */
export const resumeStopAlert = async () => {
  try {
    await finishing;
    if (current) {
      return;
    }
    const before = ended;
    const ride = await loadSaved();
    // A Stop (or a new alert) while it was being read: that one stands.
    if (ended !== before || current || finishing) {
      return;
    }
    const verdict = resumeAs(ride, Date.now());
    if (verdict === 'drop') {
      await AsyncStorage.removeItem(KEY).catch(() => {});
      await cancelTimedRings();
      await endOngoing();
      return;
    }
    current = ride;
    shown = null;
    if (Platform.OS !== 'android') {
      ride.gps = false;
    }
    if (verdict === 'gps') {
      if (!(await startGps(ride))) {
        await toTimeOnly(ride);
      }
    } else {
      await syncRings(ride, {rearm: true});
    }
    if (current !== ride) {
      return;
    }
    if (!ride.service && !ride.schedule && !(ride.gps && (await hasLocation()))) {
      // Nothing to go by: no location for GPS, and no timetable.
      await showNotice(t('OFF_TITLE', {stop: nameOf(ride)}), t('OFF_NO_LOCATION'));
      await finish();
      return;
    }
    if (!ride.service) {
      await updateOngoing(ride);
    }
    await save();
    emit();
    if (!ride.service) {
      loop();
    }
  } catch (e) {
    log.warn('[resume]', e);
    // A ride that can't carry on mustn't linger on the home screen.
    if (current) {
      await stopStopAlert();
    }
  }
};
