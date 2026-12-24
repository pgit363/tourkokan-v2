/**
 * Stop alert (TK-34): runs the alert while the traveller rides.
 *
 * Starting an alert shows the ongoing notification as a foreground service
 * (notify.js), which keeps this JavaScript running with the screen off. Each
 * turn reads GPS, hands the reading to engine.js, and turns its events into
 * alerts. A stop with no position, or a phone with no GPS fix for 5 minutes,
 * goes by the timetable instead ("time mode").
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
import {PermissionsAndroid, Platform} from 'react-native';
import i18n from '../../localization/i18n';
import {createLogger} from '../Logger';
import {
  MAX_RIDE_MS,
  STATE,
  canTrack,
  minutesLeft,
  nextCheckMs,
  progressOn,
  startRide,
  step,
  stopName,
  timetableAlerts,
} from './engine';
import {liveView, upcomingLine} from './live';
import {ACTION, askNotifications, endOngoing, ring, showOngoing, stopRinging} from './notify';

const log = createLogger('StopAlert');
const KEY = 'stopAlert.active';
/** No GPS fix for this long: go by the timetable. */
const NO_FIX_MS = 5 * 60 * 1000;
/** Time mode checks the clock this often. */
const TIME_TICK_MS = 30 * 1000;
/** Time mode ends this long after the timetable's arrival. */
const TIME_GRACE_MS = 15 * 60 * 1000;

let current = null;
let timer = null;
let finishService = null;
const listeners = new Set();

const t = (key, values) => i18n.t(`STOP_ALERT.${key}`, values);
const lang = () => (i18n.language === 'mr' ? 'mr' : 'en');
const dest = () => current.stops[current.destIndex];
const destName = () => stopName(dest(), lang());

const emit = () => listeners.forEach(fn => fn(current));

/** Follow the alert: fn(alert | null) on every change. Returns the unsubscribe. */
export const subscribe = fn => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

/** The running alert, or null. */
export const getStopAlert = () => current;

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

const askLocation = async () => {
  if (Platform.OS !== 'android') {
    return true;
  }
  const granted = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION);
  return granted === PermissionsAndroid.RESULTS.GRANTED;
};

const clock = date => {
  const h = date.getHours();
  const m = String(date.getMinutes()).padStart(2, '0');
  return `${h % 12 || 12}:${m} ${h < 12 ? 'AM' : 'PM'}`;
};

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

const updateOngoing = async () => {
  const title = t('GOING_TO', {stop: destName()});
  let body;
  if (current.mode === 'time') {
    body = current.schedule
      ? t('BY_TIMETABLE', {time: clock(new Date(current.schedule.arrival))})
      : t('WAITING_GPS');
  } else if (!current.ride.last) {
    body = t('WAITING_GPS');
  } else if (current.progress) {
    const p = current.progress;
    body = t(p.stopsLeft === 1 ? 'LEFT_ONE' : 'LEFT', {
      count: p.stopsLeft,
      km: p.kmLeft.toFixed(p.kmLeft < 10 ? 1 : 0),
      mins: current.minutes ?? '—',
    });
  } else {
    body = t('KM_AWAY', {km: current.ride.last.km.toFixed(1)});
  }
  current.text = {title, body};
  // The delivery-tracker view for the notification: progress bar and the stops to come.
  if (current.progress && current.startKmLeft == null) {
    current.startKmLeft = current.progress.kmLeft;
  }
  const live = liveView(current, i18n.t.bind(i18n), lang());
  await showOngoing(live.title, live.line, {
    percent: live.percent,
    lines: live.upcoming.map(u => upcomingLine(u, i18n.t.bind(i18n))),
  });
};

const finish = async () => {
  clearTimeout(timer);
  timer = null;
  current = null;
  await save().catch(() => {});
  await endOngoing();
  finishService?.();
  finishService = null;
  emit();
};

const handle = async event => {
  const stop = destName();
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
      const next = current.stops[current.destIndex + 1];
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

/**
 * Alerts by the timetable instead of GPS. Only while the bus is still due:
 * once its arrival time has gone (a late bus, or GPS lost long after), the
 * timetable says nothing useful, so no schedule; the alert keeps waiting for
 * GPS rather than ringing at once for a stop that may be far away.
 */
const toTimeMode = () => {
  const s = timetableAlerts(current.stops, current.destIndex, new Date());
  current.mode = 'time';
  current.schedule =
    s && s.arrival.getTime() > Date.now()
      ? {early: s.early.getTime(), final: s.final.getTime(), arrival: s.arrival.getTime()}
      : null;
  current.timeSent = current.timeSent || {};
};

/** GPS back with a usable fix and the stop has a position: follow it again. */
const backToGps = async () => {
  if (!canTrack(dest())) {
    return;
  }
  try {
    const reading = await readGps();
    if (current && reading.accuracy <= 100) {
      current.mode = 'gps';
      current.lastFixAt = reading.time;
    }
  } catch (e) {
    // still no fix
  }
};

const gpsTurn = async () => {
  let reading = null;
  try {
    reading = await readGps();
  } catch (e) {
    log.warn('[gps]', e?.message || e);
  }
  if (!current) {
    return null;
  }
  if (!reading) {
    if (Date.now() - (current.lastFixAt || current.startedAt) > NO_FIX_MS) {
      toTimeMode();
    }
    return 15000;
  }

  const speed = speedFrom(current.ride.last, reading);
  current.speed = speed == null ? current.speed : speed;
  current.lastFixAt = reading.time;
  const {ride, events} = step(current.stops, current.ride, reading);
  current.ride = ride;
  current.progress = progressOn(current.stops, current.destIndex, reading);
  current.minutes = minutesLeft(current.stops, current.destIndex, current.progress, current.speed);
  for (const event of events) {
    await handle(event);
    if (!current) {
      return null;
    }
  }
  return nextCheckMs(ride.last?.km);
};

const timeTurn = async () => {
  const s = current.schedule;
  const now = Date.now();
  if (!s) {
    await backToGps();
    return TIME_TICK_MS;
  }
  const stop = destName();
  if (!current.timeSent.early && now >= s.early) {
    current.timeSent.early = true;
    await ring(t('EARLY_TITLE', {stop}), t('EARLY_BODY_TIME', {stop}));
  }
  if (!current.timeSent.final && now >= s.final) {
    current.timeSent.final = true;
    await ring(t('FINAL_TITLE', {stop}), t('FINAL_BODY_TIME', {stop}), {repeat: true});
  }
  if (now >= s.arrival + TIME_GRACE_MS) {
    await stopRinging();
    await finish();
    return null;
  }
  await backToGps();
  return TIME_TICK_MS;
};

const turn = async () => {
  timer = null;
  if (!current) {
    return;
  }
  try {
    if (Date.now() - current.startedAt > MAX_RIDE_MS) {
      await finish();
      return;
    }
    const wait = current.mode === 'gps' ? await gpsTurn() : await timeTurn();
    if (!current || wait == null) {
      return;
    }
    await updateOngoing();
    await save();
    emit();
    timer = setTimeout(turn, wait);
  } catch (e) {
    log.warn('[turn]', e);
    if (current) {
      timer = setTimeout(turn, 15000);
    }
  }
};

/**
 * Registered once at start-up (index.js): the foreground service's task and
 * the notification buttons while the app is in the background.
 */
export const registerStopAlertService = () => {
  notifee.registerForegroundService(
    () =>
      new Promise(resolve => {
        finishService = resolve;
        (async () => {
          // Android started the service again after stopping the app: pick up
          // the saved ride, or end at once when there is none.
          if (!current) {
            current = JSON.parse((await AsyncStorage.getItem(KEY).catch(() => null)) || 'null');
          }
          if (!current) {
            await finish();
            return;
          }
          if (!timer) {
            turn();
          }
        })();
      }),
  );
  notifee.onBackgroundEvent(onEvent);
  notifee.onForegroundEvent(onEvent);
};

/** The buttons on the notifications: Stop alert, I'm off. */
export const onEvent = async ({type, detail}) => {
  if (type !== EventType.ACTION_PRESS) {
    return;
  }
  const id = detail?.pressAction?.id;
  if (id === ACTION.STOP) {
    await stopRinging();
    await stopStopAlert();
  } else if (id === ACTION.OFF) {
    await stopRinging();
    await stopStopAlert();
  }
};

/**
 * Starts the alert for the stop at destIndex of a route's stops.
 * Resolves to 'started', 'time' (started, by the timetable), or why not:
 * 'no_notifications', 'no_location', 'no_time' (no position and no time).
 */
export const startStopAlert = async ({route, stops, destIndex}) => {
  const target = stops[destIndex];
  const tracked = canTrack(target);
  if (!(await askNotifications())) {
    return 'no_notifications';
  }
  const located = tracked ? await askLocation() : false;
  if (tracked && !located) {
    return 'no_location';
  }

  if (current) {
    await stopStopAlert();
  }
  const now = Date.now();
  const slimStops = stops.map(slim);
  current = {
    routeId: route?.id ?? null,
    routeName: route?.name ?? '',
    route: slimRoute(route),
    stops: slimStops,
    destIndex,
    ride: startRide(slimStops, destIndex, now),
    mode: 'gps',
    startedAt: now,
    timeSent: {},
  };
  if (!tracked) {
    toTimeMode();
    if (!current.schedule) {
      const hasTime = timetableAlerts(slimStops, destIndex, new Date()) != null;
      current = null;
      return hasTime ? 'time_gone' : 'no_time';
    }
  }
  await save();
  await updateOngoing();
  emit();
  return tracked ? 'started' : 'time';
};

/** Ends the alert: the Stop alert button, here or on the notification. */
export const stopStopAlert = async () => {
  await stopRinging();
  await finish();
};

/**
 * At start-up: an alert saved by a ride that Android stopped carries on,
 * unless it is older than the 4-hour limit.
 */
export const resumeStopAlert = async () => {
  try {
    if (current) {
      return;
    }
    const saved = JSON.parse((await AsyncStorage.getItem(KEY)) || 'null');
    if (!saved) {
      return;
    }
    if (Date.now() - saved.startedAt > MAX_RIDE_MS || saved.ride?.state === STATE.ARRIVED) {
      await AsyncStorage.removeItem(KEY);
      return;
    }
    current = saved;
    await updateOngoing();
    emit();
  } catch (e) {
    log.warn('[resume]', e);
  }
};
