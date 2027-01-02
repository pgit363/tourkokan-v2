/**
 * Stop alert (TK-34): when each alert fires, where the traveller is along
 * the route, the missed-stop and wrong-way checks, and what the timetable
 * says when there is no GPS (src/Services/stopAlert/engine.js).
 */
import {
  MAX_RIDE_MS,
  STATE,
  alertDistances,
  alertTiming,
  canTrack,
  expiryOf,
  kmBetween,
  minutesLeft,
  nextAt,
  nextCheckMs,
  nextRingAt,
  progressOn,
  resumeAs,
  rideExpiry,
  rideMinutes,
  ringPlan,
  ringTimes,
  sentFromState,
  startRide,
  stateFromSent,
  step,
  timeRefusal,
  upgradeSaved,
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

  it('ends itself at its own expiry, not four hours after it was set', () => {
    // Set the night before: it runs until 3 hours after the bus is due.
    const r = startRide(route, MALVAN, 0, 10 * 60 * 60 * 1000);
    expect(step(route, r, at(10, {time: 5 * 60 * 60 * 1000})).events).toEqual([]);
    expect(step(route, r, at(10, {time: 11 * 60 * 60 * 1000})).events).toEqual(['expired']);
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
    expect(nextCheckMs(6)).toBe(25000);
    expect(nextCheckMs(2)).toBe(10000);
    expect(nextCheckMs(0.5)).toBe(5000);
    expect(nextCheckMs(null)).toBe(25000);
  });

  it('waits longer far off, never so long a fast bus could reach the early alert unseen', () => {
    // 8 km off, early alert at 5 km: 2 km to spare at 90 km/h is 80 s.
    expect(nextCheckMs(8)).toBe(80000);
    expect(nextCheckMs(8, 3)).toBe(160000);
    // At home 30 km away: every 5 minutes at most.
    expect(nextCheckMs(30)).toBe(300000);
  });
});

describe('timetable mode', () => {
  it('cannot follow GPS to a stop with no position', () => {
    expect(canTrack(stop(1, 0, {noPosition: true}))).toBe(false);
    expect(canTrack(stop(1, 0))).toBe(true);
  });
});

// The phone's clock on a day: 2 Jan 2027, or `day`.
const clock = (h, m, day = 2) => new Date(2027, 0, day, h, m).getTime();
const MIN = 60 * 1000;
const HOUR = 60 * MIN;

// A morning bus: leaves at 5:30, reaches Katta (no position yet) at 6:05.
const bus = [
  stop(1, 0, {dept: '05:30:00'}),
  stop(2, 8, {dept: '05:45:00'}),
  stop(3, 14, {dept: '05:58:00'}),
  stop(4, 18, {arr: '06:05:00', noPosition: true}),
  stop(5, 25, {arr: '06:20:00'}),
];
const KATTA = 3;
const busRoute = {id: 7, name: 'Kudal - Malvan', start_time: '05:30:00'};

describe('the timetable', () => {
  it('takes the next time of day at or after a moment, across midnight', () => {
    expect(nextAt(6 * 60 + 5, clock(23, 26, 1))).toBe(clock(6, 5, 2));
    expect(nextAt(6 * 60 + 5, clock(6, 5))).toBe(clock(6, 5));
  });

  it('counts a ride over its timed stops, past midnight on a night bus', () => {
    expect(rideMinutes(bus, 0, KATTA)).toBe(35);
    expect(rideMinutes(bus, 2, KATTA)).toBe(7);
    const night = [stop(1, 0, {dept: '21:00:00'}), stop(2, 200, {dept: '01:10:00'}), stop(3, 350, {arr: '06:05:00'})];
    expect(rideMinutes(night, 0, 2)).toBe(545);
  });

  it('goes by the two ends of a ride, so a wrong time at a stop between does not matter', () => {
    // Stop 3 typed in as 5:44, a minute before the stop before it.
    const typo = bus.map((s, i) => (i === 2 ? stop(3, 14, {dept: '05:44:00'}) : s));
    expect(rideMinutes(typo, 0, KATTA)).toBe(35);
    expect(rideMinutes(typo, 1, KATTA)).toBe(20);
    const timing = alertTiming(typo, KATTA, {route: busRoute, boardIndex: 1, now: clock(23, 26, 1)});
    expect(timing.departsAt).toBe(clock(5, 45, 2));
  });

  it('cannot say how long a ride takes when no bus takes that long (an error in the timetable)', () => {
    const broken = [stop(1, 0, {dept: '05:30:00'}), stop(2, 10, {arr: '05:00:00'})];
    expect(rideMinutes(broken, 0, 1)).toBeNull();
  });

  it('puts the QA case (set at 11:26 PM for the 5:30 AM bus) on the next morning', () => {
    const at2326 = clock(23, 26, 1);
    const timing = alertTiming(bus, KATTA, {route: busRoute, now: at2326});
    expect(timing.timed).toBe(true);
    expect(timing.arrivesAt).toBe(clock(6, 5, 2));
    expect(timing.departsAt).toBe(clock(5, 30, 2));
    expect(timing.rings).toEqual({early: clock(5, 53, 2), final: clock(6, 1, 2), arrival: clock(6, 5, 2)});
    expect(timeRefusal(timing, at2326)).toBeNull();
  });

  it("is tomorrow's bus when set in the evening, today's for 3 hours after it was due", () => {
    expect(alertTiming(bus, KATTA, {route: busRoute, now: clock(17, 0)}).arrivesAt).toBe(clock(6, 5, 3));
    const late = alertTiming(bus, KATTA, {route: busRoute, now: clock(6, 30)});
    expect(late.arrivesAt).toBe(clock(6, 5, 2));
    expect(timeRefusal(late, clock(6, 30))).toBe('time_gone');
    expect(alertTiming(bus, KATTA, {route: busRoute, now: clock(9, 10)}).arrivesAt).toBe(clock(6, 5, 3));
  });

  it('keeps a ride longer than 12 hours on the day it left', () => {
    const long = [
      stop(1, 0, {dept: '17:00:00'}),
      stop(2, 200, {dept: '22:00:00'}),
      stop(3, 400, {dept: '03:00:00'}),
      stop(4, 600, {arr: '08:00:00'}),
    ];
    // 12.5 hours in, on the bus: it left yesterday at 5 PM, it isn't "tomorrow".
    const timing = alertTiming(long, 3, {route: null, now: clock(5, 30)});
    expect(timing.arrivesAt).toBe(clock(8, 0));
    expect(timing.departsAt).toBe(clock(17, 0, 1));
  });

  it('goes from where the traveller boards when known', () => {
    const timing = alertTiming(bus, KATTA, {route: busRoute, boardIndex: 2, now: clock(5, 40)});
    expect(timing.departsAt).toBe(clock(5, 58));
    // A 7-minute ride: no early warning before the bus has even left.
    expect(timing.rings.early).toBeNull();
    expect(timing.rings.final).toBe(clock(6, 1));
  });

  it('has nothing to go by on a route timed from midnight (lengths of road, not times)', () => {
    const untimed = [stop(1, 0, {dept: '00:00:00'}), stop(2, 10, {arr: '00:25:00'})];
    const timing = alertTiming(untimed, 1, {route: {id: 9, start_time: null}, now: clock(5, 40)});
    expect(timing).toEqual({timed: false, arrivesAt: null, departsAt: null, rings: null});
    expect(timeRefusal(timing, clock(5, 40))).toBe('no_time');
  });

  it('has nothing to go by without an arrival time', () => {
    const timing = alertTiming([stop(1, 0, {dept: '05:30:00'}), stop(2, 5)], 1, {now: clock(5, 0)});
    expect(timing.rings).toBeNull();
    expect(timeRefusal(timing, clock(5, 0))).toBe('no_time');
  });

  it('rings the last warning once the bus has left the stop before, a minute before at the latest', () => {
    const close = [stop(1, 0, {dept: '05:30:00'}), stop(2, 5, {dept: '06:03:00'}), stop(3, 6, {arr: '06:05:00'})];
    expect(ringTimes(close, 2, clock(6, 5)).final).toBe(clock(6, 3));
    const same = [stop(1, 0, {dept: '05:30:00'}), stop(2, 5, {dept: '06:05:00'}), stop(3, 6, {arr: '06:05:00'})];
    expect(ringTimes(same, 2, clock(6, 5)).final).toBe(clock(6, 4));
    expect(ringTimes(bus, KATTA, clock(6, 5)).final).toBe(clock(6, 1));
  });

  it('puts the warnings for a bus due just after midnight on the evening before', () => {
    const night = [stop(1, 0, {dept: '23:00:00'}), stop(2, 20, {arr: '00:05:00'})];
    const rings = ringTimes(night, 1, clock(0, 5, 3));
    expect(rings.early).toBe(clock(23, 53, 2));
    expect(rings.final).toBe(clock(0, 1, 3));
  });

  it('plans the warnings: due now, still to come, or over', () => {
    const rings = {early: clock(5, 53), final: clock(6, 1), arrival: clock(6, 5)};
    expect(ringPlan(rings, {}, clock(5, 40))).toEqual({
      due: [],
      later: [
        {kind: 'early', at: clock(5, 53)},
        {kind: 'final', at: clock(6, 1)},
      ],
      over: false,
    });
    expect(ringPlan(rings, {}, clock(5, 58)).due).toEqual(['early']);
    expect(ringPlan(rings, {}, clock(6, 2)).due).toEqual(['early', 'final']);
    expect(ringPlan(rings, {early: true}, clock(6, 2)).due).toEqual(['final']);
    // Set ahead: not due until it is a minute late, so one ringing now isn't rung twice.
    expect(ringPlan(rings, {}, clock(5, 53) + 30000, 60000).due).toEqual([]);
    expect(ringPlan(rings, {}, clock(5, 54) + 1000, 60000).due).toEqual(['early']);
    expect(ringPlan(rings, {}, clock(6, 20)).over).toBe(true);
    expect(ringPlan(null, {}, clock(5, 40)).over).toBe(true);
  });

  it('says when it rings first, or null when a warning is due now', () => {
    const rings = {early: clock(5, 53), final: clock(6, 1), arrival: clock(6, 5)};
    expect(nextRingAt(rings, clock(5, 40))).toBe(clock(5, 53));
    expect(nextRingAt(rings, clock(5, 58))).toBeNull();
  });

  it('ends a timetable alert once the bus is due and gone, a GPS one 3 hours after', () => {
    expect(rideExpiry({now: clock(23, 26, 1), gps: false, arrivesAt: clock(6, 5)})).toBe(clock(6, 20));
    expect(rideExpiry({now: clock(23, 26, 1), gps: true, arrivesAt: clock(6, 5)})).toBe(clock(9, 5));
    expect(rideExpiry({now: clock(6, 0), gps: true, arrivesAt: clock(6, 5)})).toBe(clock(10, 0));
  });

  it('gives a GPS alert with no timetable long enough for its km', () => {
    const now = clock(8, 0);
    expect(rideExpiry({now, gps: true})).toBe(now + 4 * HOUR);
    expect(rideExpiry({now, gps: true, roadKm: 200})).toBe(now + 10 * HOUR);
    expect(rideExpiry({now, gps: true, roadKm: 2000})).toBe(now + 30 * HOUR);
  });

  it('keeps the warnings GPS already rang when it switches to the timetable, and back', () => {
    expect(sentFromState(STATE.EARLY_SENT)).toEqual({early: true, final: false});
    expect(sentFromState(STATE.FINAL_SENT, {})).toEqual({early: true, final: true});
    expect(stateFromSent(STATE.WATCHING, {early: true})).toBe(STATE.EARLY_SENT);
    expect(stateFromSent(STATE.EARLY_SENT, {early: true, final: true})).toBe(STATE.FINAL_SENT);
    expect(stateFromSent(STATE.FINAL_SENT, {})).toBe(STATE.FINAL_SENT);
  });
});

describe('alerts saved earlier', () => {
  // The crash-loop ride, as 3.1.0 (68) saved it: Katta has no position, set at 11:26 PM.
  const oldKatta = () => ({
    routeId: 7,
    routeName: 'Kudal - Malvan',
    route: busRoute,
    stops: bus,
    destIndex: KATTA,
    ride: startRide(bus, KATTA, clock(23, 26, 1)),
    mode: 'time',
    startedAt: clock(23, 26, 1),
    timeSent: {},
    schedule: {early: clock(5, 53), final: clock(6, 1), arrival: clock(6, 5)},
  });

  it('brings a 3.1.0 timetable alert up to date, with no location service', () => {
    const r = upgradeSaved(oldKatta());
    expect(r.v).toBe(2);
    expect(r.gps).toBe(false);
    expect(r.service).toBe(false);
    expect(r.arrivesAt).toBe(clock(6, 5));
    expect(r.departsAt).toBe(clock(5, 30));
    expect(r.schedule).toEqual({early: clock(5, 53), final: clock(6, 1), arrival: clock(6, 5)});
    expect(r.armed).toBe(false);
    expect(r.expiresAt).toBe(clock(6, 20));
    // 3.1.0 ended it at 3:26 AM, before the bus: now it runs until it is due.
    expect(resumeAs(r, clock(3, 30))).toBe('time');
    expect(resumeAs(r, clock(6, 21))).toBe('drop');
  });

  it('brings a 3.1.0 GPS alert up to date, running until 3 hours after the bus is due', () => {
    const positioned = bus.map((s, i) => (i === KATTA ? stop(4, 18, {arr: '06:05:00'}) : s));
    const r = upgradeSaved({...oldKatta(), stops: positioned, mode: 'gps', schedule: undefined});
    expect(r.gps).toBe(true);
    expect(r.schedule).toBeNull();
    expect(r.expiresAt).toBe(clock(9, 5));
    expect(expiryOf(r.ride)).toBe(clock(9, 5));
    expect(resumeAs(r, clock(8, 0))).toBe('gps');
  });

  it('never takes the location service from storage', () => {
    const saved = {...upgradeSaved(oldKatta()), service: true};
    expect(upgradeSaved(saved).service).toBe(false);
  });

  it('drops what it cannot read, and alerts already over', () => {
    expect(upgradeSaved(null)).toBeNull();
    expect(upgradeSaved({stops: [], destIndex: 3})).toBeNull();
    expect(resumeAs(null, clock(5, 0))).toBe('drop');
    const arrived = upgradeSaved(oldKatta());
    arrived.ride.state = STATE.ARRIVED;
    expect(resumeAs(arrived, clock(5, 0))).toBe('drop');
  });

  it('ends an alert saved by an older build 4 hours after it began', () => {
    expect(expiryOf({startedAt: 1000})).toBe(1000 + MAX_RIDE_MS);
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

  it('is not "on the bus" before the bus leaves', () => {
    const leaves = new Date(2027, 0, 2, 5, 30).getTime();
    const set = {stops: route, destIndex: MALVAN, mode: 'time', departsAt: leaves};
    expect(liveView(set, t, 'en', leaves - 60000).riding).toBe(false);
    expect(liveView(set, t, 'en', leaves - 60000).leavesAt).toBe(leaves);
    expect(liveView(set, t, 'en', leaves).riding).toBe(true);
    // Unknown: the bus may be running already.
    expect(liveView({...set, departsAt: null}, t, 'en').riding).toBe(true);
  });

  it('writes a time of day with the app\'s AM and PM', () => {
    const {clockText} = require('../src/Services/stopAlert/live');
    expect(clockText(new Date(2027, 0, 2, 5, 30).getTime(), t)).toBe('5:30 AM');
    expect(clockText(new Date(2027, 0, 2, 17, 5).getTime(), t)).toBe('5:05 PM');
    expect(clockText(new Date(2027, 0, 2, 0, 5).getTime(), t)).toBe('12:05 AM');
  });

  it('knows a time tomorrow, for "Your bus leaves tomorrow at 6:00 AM"', () => {
    const {isLaterDay} = require('../src/Services/stopAlert/live');
    const evening = new Date(2027, 0, 2, 23, 40).getTime();
    expect(isLaterDay(new Date(2027, 0, 3, 6, 0).getTime(), evening)).toBe(true);
    expect(isLaterDay(new Date(2027, 0, 2, 23, 55).getTime(), evening)).toBe(false);
    // Just after midnight, the 6:00 AM bus is today's.
    expect(isLaterDay(new Date(2027, 0, 3, 6, 0).getTime(), new Date(2027, 0, 3, 0, 5).getTime())).toBe(false);
    expect(isLaterDay(new Date(2027, 0, 1, 6, 0).getTime(), evening)).toBe(false);
    expect(isLaterDay(null, evening)).toBe(false);
  });
});
