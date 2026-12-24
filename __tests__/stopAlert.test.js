/**
 * Stop alert (TK-34): when each alert fires, where the traveller is along
 * the route, and the missed-stop and wrong-way checks
 * (src/Services/stopAlert/engine.js).
 */
import {
  STATE,
  alertDistances,
  canTrack,
  kmBetween,
  minutesLeft,
  nextCheckMs,
  progressOn,
  startRide,
  step,
  timetableAlerts,
} from '../src/Services/stopAlert/engine';

// A straight road north from (16.0, 73.6): 0.009° of latitude is about 1 km.
const north = km => ({lat: 16 + km * 0.009, lng: 73.6});
const stop = (serial, km, opts = {}) => ({
  serial_no: serial,
  site_id: 100 + serial,
  distance: km,
  arr_time: opts.arr ?? null,
  dept_time: opts.dept ?? null,
  site: {
    name: `Stop ${serial}`,
    position: opts.noPosition ? null : {...north(km), approx: !!opts.approx},
  },
});

// Kudal (0 km) … Malvan (20 km), with a short village gap before Malvan.
const route = [
  stop(1, 0, {dept: '06:00:00'}),
  stop(2, 6),
  stop(3, 12),
  stop(4, 17),
  stop(5, 19.4),
  stop(6, 20, {arr: '06:40:00'}),
  stop(7, 26),
];
const MALVAN = 5;
const at = (km, extra = {}) => ({...north(km), accuracy: 15, speed: 10, time: 1000, ...extra});

const ride = (stops = route, dest = MALVAN) => {
  let r = startRide(stops, dest, 0);
  return (km, extra) => {
    const out = step(stops, r, at(km, extra));
    r = out.ride;
    return out;
  };
};

describe('kmBetween', () => {
  it('measures about 1 km per 0.009° of latitude', () => {
    expect(kmBetween(north(0), north(1))).toBeCloseTo(1, 1);
  });
});

describe('alertDistances', () => {
  it('warns about two stops before, and halves a short last gap for the final alert', () => {
    // Two stops before Malvan is 17 km: 3 km. The gap before Malvan is 0.6 km.
    const {early, final} = alertDistances(route, MALVAN);
    expect(early).toBe(3);
    expect(final).toBeCloseTo(0.3, 6);
  });

  it('keeps the early alert between 1 and 5 km', () => {
    const far = [stop(1, 0), stop(2, 20), stop(3, 40)];
    const close = [stop(1, 0), stop(2, 0.3), stop(3, 0.6)];
    expect(alertDistances(far, 2).early).toBe(5);
    expect(alertDistances(close, 2).early).toBe(1);
  });

  it('widens the final alert for an estimated position', () => {
    const stops = [stop(1, 0), stop(2, 5), stop(3, 10, {approx: true})];
    expect(alertDistances(stops, 2).final).toBe(0.8);
  });
});

describe('step', () => {
  it('sends the early alert, then the final one, then arrives, each once', () => {
    const go = ride();
    expect(go(10).events).toEqual([]);
    expect(go(17.5).events).toEqual(['early']);
    expect(go(17.8).events).toEqual([]);
    expect(go(19.75).events).toEqual(['final']);
    const end = go(19.95);
    expect(end.events).toEqual(['arrived']);
    expect(end.ride.state).toBe(STATE.ARRIVED);
    expect(go(19.95).events).toEqual([]);
  });

  it('sends both alerts at once when the alert is set close to the stop', () => {
    expect(ride()(19.72).events).toEqual(['early', 'final']);
  });

  it('ignores a reading with poor accuracy', () => {
    const out = ride()(19.7, {accuracy: 300});
    expect(out.events).toEqual([]);
    expect(out.ride.state).toBe(STATE.WATCHING);
  });

  it('says the stop was missed once the bus is well past it', () => {
    const go = ride();
    go(19.72);
    expect(go(20.25).events).toEqual([]);
    const out = go(21.2);
    expect(out.events).toEqual(['missed']);
    expect(out.ride.state).toBe(STATE.MISSED);
  });

  it('warns once when the traveller is going away from the stop', () => {
    const go = ride();
    go(10);
    expect(go(8).events).toEqual([]);
    expect(go(6.5).events).toEqual(['wrong_way']);
    expect(go(5).events).toEqual([]);
  });

  it('ends itself after four hours', () => {
    const out = ride()(10, {time: 5 * 60 * 60 * 1000});
    expect(out.events).toEqual(['expired']);
  });
});

describe('progressOn', () => {
  it('counts a stop the traveller stands at as reached', () => {
    const p = progressOn(route, MALVAN, at(12));
    expect(p.toIndex).toBe(3); // Stop 4, not Stop 3 underfoot
    expect(p.stopsLeft).toBe(3);
  });

  it('says which stops the traveller is between and what is left', () => {
    const p = progressOn(route, MALVAN, north(14));
    expect(p.fromIndex).toBe(2);
    expect(p.toIndex).toBe(3);
    expect(p.kmCovered).toBeCloseTo(14, 1);
    expect(p.kmLeft).toBeCloseTo(6, 1);
    expect(p.stopsLeft).toBe(3);
  });

  it('counts a stop with no position by its road km', () => {
    const stops = [stop(1, 0), stop(2, 5, {noPosition: true}), stop(3, 10)];
    const p = progressOn(stops, 2, north(6));
    expect(p.fromIndex).toBe(1);
    expect(p.toIndex).toBe(2);
    expect(p.stopsLeft).toBe(1);
  });

  it('needs two stops with a position', () => {
    const stops = [stop(1, 0, {noPosition: true}), stop(2, 5)];
    expect(progressOn(stops, 1, north(2))).toBeNull();
  });
});

describe('minutesLeft', () => {
  it('uses the speed seen lately', () => {
    const p = progressOn(route, MALVAN, north(14));
    expect(minutesLeft(route, MALVAN, p, 36)).toBe(10);
  });

  it('falls back to the timetable speed while the bus is standing', () => {
    // Stop 3 has no time, so the timetable gives no speed: 30 km/h.
    const p = progressOn(route, MALVAN, north(14));
    expect(minutesLeft(route, MALVAN, p, 0)).toBeGreaterThan(0);
  });
});

describe('nextCheckMs', () => {
  it('reads GPS more often near the stop', () => {
    expect(nextCheckMs(8)).toBe(25000);
    expect(nextCheckMs(2)).toBe(10000);
    expect(nextCheckMs(0.5)).toBe(5000);
  });
});

describe('timetable mode', () => {
  it('cannot follow GPS to a stop with no position', () => {
    expect(canTrack(stop(1, 0, {noPosition: true}))).toBe(false);
    expect(canTrack(stop(1, 0))).toBe(true);
  });

  it('alerts 12 and 4 minutes before the timetable arrival', () => {
    const stops = [stop(1, 0), stop(2, 10, {arr: '07:10:00'})];
    const t = timetableAlerts(stops, 1, new Date(2026, 11, 22, 6, 0));
    expect([t.early.getHours(), t.early.getMinutes()]).toEqual([6, 58]);
    expect([t.final.getHours(), t.final.getMinutes()]).toEqual([7, 6]);
  });

  it('puts an arrival after midnight on the next day', () => {
    const stops = [stop(1, 0), stop(2, 10, {arr: '00:30:00'})];
    const t = timetableAlerts(stops, 1, new Date(2026, 11, 22, 23, 30));
    expect(t.arrival.getDate()).toBe(23);
  });

  it('has nothing to go by without an arrival time', () => {
    expect(timetableAlerts([stop(1, 0)], 0)).toBeNull();
  });
});

describe('live ride summary (notification and home card)', () => {
  // A stand-in for i18next: the key and its values, so the tests read the choice made.
  const t = (key, v = {}) =>
    ({
      'TRIP.TIME_AM': 'AM',
      'TRIP.TIME_PM': 'PM',
    })[key] ?? `${key.replace('STOP_ALERT.', '')}${Object.keys(v).length ? ` ${JSON.stringify(v)}` : ''}`;
  const {liveView, ridePercent, upcomingLine} = require('../src/Services/stopAlert/live');
  const alertAt = (km, extra = {}) => {
    const progress = progressOn(route, MALVAN, at(km));
    return {stops: route, destIndex: MALVAN, mode: 'gps', progress, minutes: 9, startKmLeft: 20, ...extra};
  };

  it('fills the bar from the km covered since tracking began', () => {
    expect(ridePercent(20, 20)).toBe(0);
    expect(ridePercent(20, 5)).toBe(75);
    expect(ridePercent(20, 25)).toBe(0); // going the wrong way
    expect(ridePercent(null, 5)).toBeNull();
  });

  it('names the next stop and lists the stops to come, ending on the destination', () => {
    const v = liveView(alertAt(13), t, 'en');
    expect(v.title).toBe('LIVE_NOTE_TITLE {"stop":"Stop 6","mins":9}');
    expect(v.line).toContain('"next":"Stop 4"');
    expect(v.percent).toBe(65);
    expect(v.upcoming.map(u => u.name)).toEqual(['Stop 4', 'Stop 5', 'Stop 6']);
    expect(v.upcoming[2]).toEqual({name: 'Stop 6', time: '6:40 AM', getOff: true});
  });

  it('always ends the list on the destination when more stops are left', () => {
    const v = liveView(alertAt(1), t, 'en');
    expect(v.upcoming).toHaveLength(3);
    expect(v.upcoming[2].getOff).toBe(true);
    expect(v.upcoming[2].name).toBe('Stop 6');
  });

  it('says "next stop" once the destination is next', () => {
    expect(liveView(alertAt(19.7), t, 'en').line).toContain('LIVE_NOTE_LAST');
  });

  it('shows no bar and the timetable line in timetable mode', () => {
    const v = liveView(
      {stops: route, destIndex: MALVAN, mode: 'time', text: {body: 'By the timetable'}},
      t,
      'en',
    );
    expect(v.percent).toBeNull();
    expect(v.line).toBe('By the timetable');
    expect(v.title).toBe('GOING_TO {"stop":"Stop 6"}');
  });

  it('writes a notification line with the time and a get-off mark', () => {
    expect(upcomingLine({name: 'Stop 6', time: '6:40 AM', getOff: true}, t)).toBe(
      '6:40 AM · LIVE_NOTE_GET_OFF {"stop":"Stop 6"}',
    );
    expect(upcomingLine({name: 'Stop 4', time: null, getOff: false}, t)).toBe('Stop 4');
  });

  it('is null with no alert', () => {
    expect(liveView(null, t, 'en')).toBeNull();
  });
});
