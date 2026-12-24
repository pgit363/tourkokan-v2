/**
 * Stop alert (TK-34): the live ride summary shared by the status-bar
 * notification and the home screen card, like a delivery tracker:
 * "Halwal Giran · about 9 min", a progress bar from where the alert started
 * to the stop, the next stop, and the stops still to come with their times.
 *
 * Pure: takes the running alert (service.js) and a translate function.
 */
import {stopArrival} from '../busTime';
import {stopName} from './engine';

// The stops still to come listed in the notification and on the card.
const UPCOMING = 3;

const kmText = km => km.toFixed(km < 10 ? 1 : 0);

// "11:48 AM" from the stop's "11:48:00"; null with no time.
const timeOf = (stop, t) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(stopArrival(stop) ?? '').trim());
  const h = m ? Number(m[1]) : NaN;
  if (!(h >= 0 && h <= 23)) {
    return null;
  }
  return `${((h + 11) % 12) + 1}:${m[2]} ${t(h < 12 ? 'TRIP.TIME_AM' : 'TRIP.TIME_PM')}`;
};

/**
 * How far along the ride is, 0–100, from the km left now against the km left
 * when tracking began. Null before the first reading.
 */
export const ridePercent = (startKmLeft, kmLeft) => {
  if (!(startKmLeft > 0) || kmLeft == null) {
    return null;
  }
  const done = 1 - kmLeft / startKmLeft;
  return Math.round(Math.min(1, Math.max(0, done)) * 100);
};

/**
 * The live summary, or null with no alert:
 *   stop      the destination's name
 *   title     "Halwal Giran · about 9 min" (or "Going to Halwal Giran")
 *   line      "Next: Shirval · 2 stops left · 4.5 km", the timetable line, or waiting for GPS
 *   percent   0–100, or null when unknown (timetable mode, no reading yet)
 *   upcoming  [{name, time, getOff}] from the next stop to the destination
 */
export const liveView = (alert, t, lang) => {
  if (!alert) {
    return null;
  }
  const {stops, destIndex} = alert;
  const stop = stopName(stops[destIndex], lang);
  const p = alert.mode === 'gps' ? alert.progress : null;

  let title = t('STOP_ALERT.GOING_TO', {stop});
  if (p && alert.minutes != null) {
    title = t('STOP_ALERT.LIVE_NOTE_TITLE', {stop, mins: alert.minutes});
  }

  let line;
  if (p) {
    const next = stops[p.toIndex];
    line =
      p.toIndex >= destIndex
        ? t('STOP_ALERT.LIVE_NOTE_LAST', {stop, km: kmText(p.kmLeft)})
        : t('STOP_ALERT.LIVE_NOTE_NEXT', {
            next: stopName(next, lang),
            count: p.stopsLeft,
            km: kmText(p.kmLeft),
          });
  } else {
    line = alert.text?.body || t('STOP_ALERT.WAITING_GPS');
  }

  const from = p ? p.toIndex : destIndex;
  const upcoming = [];
  for (let i = from; i <= destIndex && upcoming.length < UPCOMING; i += 1) {
    upcoming.push({name: stopName(stops[i], lang), time: timeOf(stops[i], t), getOff: i === destIndex});
  }
  // Always end on the destination, even when more than three stops are left.
  if (upcoming.length && !upcoming[upcoming.length - 1].getOff) {
    upcoming[upcoming.length - 1] = {
      name: stop,
      time: timeOf(stops[destIndex], t),
      getOff: true,
    };
  }

  return {
    stop,
    title,
    line,
    percent: p ? ridePercent(alert.startKmLeft, p.kmLeft) : null,
    upcoming,
  };
};

/** One upcoming stop as a notification line: "11:48 AM · Shirval". */
export const upcomingLine = (u, t) => {
  const name = u.getOff ? t('STOP_ALERT.LIVE_NOTE_GET_OFF', {stop: u.name}) : u.name;
  return u.time ? `${u.time} · ${name}` : name;
};
