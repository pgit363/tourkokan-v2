/**
 * Bus timetable helpers behind the home screen's Next buses and the route
 * stops page (src/Services/busTime.js).
 */
import {
  busTypeColor,
  departureCountdown,
  kmValue,
  minutesBetween,
  placeName,
  rideOnRoute,
  routeSpan,
  sameTown,
  stopArrival,
  stopTime,
  toMinutes,
  localDateTime,
} from '../src/Services/busTime';

const stop = (id, siteId, name, dept, arr = '00:00:00') => ({
  id,
  site_id: siteId,
  dept_time: dept,
  arr_time: arr,
  site: {id: siteId, name},
});

// Ganpatipule → Panjim through Kudal: two Kudal stops, and one stop with no time.
const STOPS = [
  stop(1, 10, 'Ganpatipule', '13:15:00'),
  stop(2, 11, 'Ratnagiri', '14:14:00'),
  stop(3, 12, 'Pandur', '19:51:00'),
  stop(4, 13, 'Kudal St Depot', '20:01:00'),
  stop(5, 14, 'Kudal Old Bus Stand', '20:04:00'),
  stop(6, 15, 'Sawantwadi', '00:00:00', '20:45:00'),
  stop(7, 16, 'Banda', '00:00:00'),
  stop(8, 17, 'Panjim', '22:48:00'),
];

describe('times', () => {
  test('00:00 is a missing time, not midnight', () => {
    expect(toMinutes('00:00:00')).toBeNull();
    expect(toMinutes('00:10:00')).toBe(10);
    expect(toMinutes('17:34')).toBe(17 * 60 + 34);
    expect(toMinutes(null)).toBeNull();
  });

  test("a stop's time is its departure, else its arrival, else nothing", () => {
    expect(stopTime(STOPS[3])).toBe('20:01:00');
    expect(stopTime(STOPS[5])).toBe('20:45:00');
    expect(stopTime(STOPS[6])).toBeNull();
  });

  test('a stop is reached at its arrival, a minute before the bus leaves it', () => {
    const sawantwadi = stop(9, 15, 'Sawantwadi', '20:46:00', '20:45:00');
    expect(stopArrival(sawantwadi)).toBe('20:45:00');
    expect(stopTime(sawantwadi)).toBe('20:46:00');
    expect(stopArrival(STOPS[3])).toBe('20:01:00');
    expect(stopArrival(STOPS[6])).toBeNull();
  });

  test('minutes between two times cross midnight', () => {
    expect(minutesBetween('13:15:00', '22:48:00')).toBe(573);
    expect(minutesBetween('17:34:00', '05:50:00')).toBe(736);
    expect(minutesBetween('00:00:00', '05:50:00')).toBeNull();
  });
});

describe('sameTown', () => {
  test('a stop named after the town is the town', () => {
    expect(sameTown('Kudal', 'Kudal St Depot')).toBe(true);
    expect(sameTown('Dodamarg', 'dodamarg')).toBe(true);
  });

  test('a longer village name is another place', () => {
    expect(sameTown('Kudal', 'Kudalwadi')).toBe(false);
    expect(sameTown('Kudal', 'Malvan')).toBe(false);
    expect(sameTown('', 'Kudal')).toBe(false);
  });
});

describe('rideOnRoute', () => {
  test('from Next buses: boards where the time and town match, rides to the end', () => {
    const route = {departure: {time: '20:01', from: {name: 'Kudal'}}};
    expect(rideOnRoute(STOPS, route)).toEqual({board: 3, alight: -1});
  });

  test('all of Sindhudurg: the bus leaves from its first stop', () => {
    const route = {departure: {time: '13:15', from: {name: 'Ganpatipule'}}};
    expect(rideOnRoute(STOPS, route)).toEqual({board: 0, alight: -1});
  });

  test('the stop id is what matches, whatever language the names are in', () => {
    // A Marathi account gets Marathi names, which no English match can use.
    const marathi = STOPS.map(s => ({...s, site: {...s.site, name: 'थांबा'}}));
    const route = {departure: {time: '20:04', stop_id: 14, from: {name: 'कुडाळ'}}};
    expect(rideOnRoute(marathi, route)).toEqual({board: 4, alight: -1});
  });

  test('a route that calls at one place twice boards at the visit that matches the time', () => {
    const loop = [
      stop(1, 13, 'Kudal St Depot', '08:00:00'),
      stop(2, 20, 'Pinguli', '08:10:00'),
      stop(3, 13, 'Kudal St Depot', '08:20:00'),
      stop(4, 21, 'Vengurle', '09:00:00'),
    ];
    expect(rideOnRoute(loop, {departure: {time: '08:20', stop_id: 13}}).board).toBe(2);
    expect(rideOnRoute(loop, {departure: {time: '08:00', stop_id: 13}}).board).toBe(0);
  });

  test('from a bus search: boards and gets off at the searched sites', () => {
    const route = {
      journey: {
        from: {site_id: 14, name: 'Kudal Old Bus Stand', time: '20:04'},
        to: {site_id: 15, name: 'Sawantwadi', time: '20:45'},
      },
    };
    expect(rideOnRoute(STOPS, route)).toEqual({board: 4, alight: 5});
  });

  test('a search with no site ids falls back to the name and time', () => {
    const route = {
      journey: {from: {name: 'Ratnagiri', time: '14:14'}, to: {name: 'Panjim', time: '22:48'}},
    };
    expect(rideOnRoute(STOPS, route)).toEqual({board: 1, alight: 7});
  });

  test('a route opened from the timetable has no ride', () => {
    expect(rideOnRoute(STOPS, {id: 5})).toEqual({board: -1, alight: -1});
    expect(rideOnRoute([], {departure: {time: '20:01'}})).toEqual({board: -1, alight: -1});
  });
});

describe('routeSpan', () => {
  // The route row of an overnight bus whose end_time is wrong (15:45), as
  // some long routes are; its last stop is due at 22:48.
  const route = {start_time: '13:15:00', end_time: '15:15:00'};

  test('with its stops, a route leaves and arrives when they say', () => {
    expect(routeSpan(route, STOPS)).toEqual({
      startAt: '13:15:00',
      endAt: '22:48:00',
      minutes: 573,
    });
  });

  test("a list's arrival_time (the last stop's) beats the route's own end_time", () => {
    expect(routeSpan({...route, arrival_time: '22:48:00'})).toEqual({
      startAt: '13:15:00',
      endAt: '22:48:00',
      minutes: 573,
    });
  });

  test('a server that sends no arrival_time falls back to end_time', () => {
    expect(routeSpan(route)).toEqual({startAt: '13:15:00', endAt: '15:15:00', minutes: 120});
    expect(routeSpan({...route, arrival_time: null}).endAt).toBe('15:15:00');
  });

  test('a time never recorded is no time, and no duration', () => {
    expect(routeSpan({start_time: '00:00:00', end_time: '00:00:00'})).toEqual({
      startAt: null,
      endAt: null,
      minutes: null,
    });
    // A last stop with no time leaves the arrival to the route row.
    const untimedEnd = [...STOPS.slice(0, 6), stop(7, 16, 'Banda', '00:00:00')];
    expect(routeSpan(route, untimedEnd).endAt).toBe('15:15:00');
  });

  test('a route with no departure has no arrival: its stops are timed from midnight', () => {
    const noTimetable = {start_time: '00:00:00', end_time: '00:00:00', arrival_time: '00:11:00'};
    expect(routeSpan(noTimetable)).toEqual({startAt: null, endAt: null, minutes: null});
    const fromMidnight = [stop(1, 30, 'Sheware', '00:00:00'), stop(2, 31, 'Shrigaon', '00:11:00')];
    expect(routeSpan(noTimetable, fromMidnight)).toEqual({startAt: null, endAt: null, minutes: null});
  });

  test('the last stop is reached at its arrival, as the list says', () => {
    const stops = [stop(1, 10, 'Kudal', '17:00:00'), stop(2, 11, 'Malvan', '17:35:00', '17:30:00')];
    expect(routeSpan({start_time: '17:00:00'}, stops)).toEqual({
      startAt: '17:00:00',
      endAt: '17:30:00',
      minutes: 30,
    });
  });
});

describe('departureCountdown', () => {
  const at = (day, h, m) => new Date(2026, 11, day, h, m, 20);
  const FETCHED = '2026-12-12 23:40:00';

  test('counts down to a bus today and drops it once it has left', () => {
    const bus = {time: '09:10', tomorrow: false};
    expect(departureCountdown(bus, '2026-12-12 09:00:00', at(12, 9, 5))).toEqual({minutes: 5, tomorrow: false});
    expect(departureCountdown(bus, '2026-12-12 09:00:00', at(12, 9, 10))).toEqual({minutes: 0, tomorrow: false});
    expect(departureCountdown(bus, '2026-12-12 09:00:00', at(12, 9, 11))).toBeNull();
  });

  test("tomorrow's first bus is Tomorrow tonight, a countdown in the morning, gone after", () => {
    const bus = {time: '05:30', tomorrow: true};
    expect(departureCountdown(bus, FETCHED, at(12, 23, 45))).toEqual({minutes: 345, tomorrow: true});
    expect(departureCountdown(bus, FETCHED, at(13, 5, 0))).toEqual({minutes: 30, tomorrow: false});
    expect(departureCountdown(bus, FETCHED, at(13, 6, 0))).toBeNull();
  });

  test("last night's bus does not come back after midnight as 'in 23 h'", () => {
    expect(departureCountdown({time: '23:50', tomorrow: false}, FETCHED, at(13, 0, 5))).toBeNull();
  });

  test('a bus just after midnight counts down, it is not "Tomorrow"', () => {
    expect(departureCountdown({time: '00:10', tomorrow: true}, FETCHED, at(12, 23, 50))).toEqual({
      minutes: 20,
      tomorrow: false,
    });
  });

  test('a list with no date is taken to be today\'s', () => {
    expect(departureCountdown({time: '09:10', tomorrow: false}, undefined, at(12, 9, 0))).toEqual({
      minutes: 10,
      tomorrow: false,
    });
    expect(departureCountdown({time: '00:00', tomorrow: false}, undefined, at(12, 9, 0))).toBeNull();
  });
});

describe('placeName and kmValue', () => {
  test('a place is named in Marathi when it has a Marathi name', () => {
    const kudal = {name: 'Kudal', mr_name: 'कुडाळ'};
    expect(placeName(kudal, 'mr')).toBe('कुडाळ');
    expect(placeName(kudal, 'en')).toBe('Kudal');
    expect(placeName({name: 'Kudal', mr_name: ''}, 'mr')).toBe('Kudal');
    expect(placeName(null, 'mr')).toBe('');
  });

  test('a distance drops a trailing .0, and nothing is no distance', () => {
    expect(kmValue(55.7000000000000028)).toBe('55.7');
    expect(kmValue('30.00')).toBe('30');
    expect(kmValue(0)).toBeNull();
    expect(kmValue(null)).toBeNull();
  });
});

describe('busTypeColor', () => {
  test("reads the bus type's own colour, and falls back when it has none", () => {
    expect(busTypeColor({meta_data: '[{"color_code": "#c42a2e"}]'})).toBe('#c42a2e');
    expect(busTypeColor({meta_data: 'not json'})).toBe('#1B6B7B');
    expect(busTypeColor(null, '#000')).toBe('#000');
  });
});

describe('localDateTime', () => {
  test("the phone's own clock, zero-padded, as the server takes it", () => {
    expect(localDateTime(new Date(2026, 0, 5, 7, 3, 9))).toBe('2026-01-05 07:03:09');
    expect(localDateTime(new Date(2026, 11, 17, 23, 59, 0))).toBe('2026-12-17 23:59:00');
  });
});
