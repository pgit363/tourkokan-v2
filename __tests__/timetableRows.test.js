/**
 * The timetable kept on the phone (TK-11): rows from the phone's database
 * turned into what the bus screens take from the server
 * (src/Services/Timetable/timetableRows.js).
 */
import {
  asPage,
  chunk,
  clockOf,
  orderByDeparture,
  routeCard,
  rowsOf,
  stopRow,
  withSeconds,
} from '../src/Services/Timetable/timetableRows';

describe('rowsOf', () => {
  it('reads each row by the field names sent with it', () => {
    const data = {
      fields: {routes: ['id', 'name', 'source_id']},
      routes: [[7, 'Kudal - Malvan', 3]],
    };
    expect(rowsOf(data, 'routes')).toEqual([{id: 7, name: 'Kudal - Malvan', source_id: 3}]);
  });

  it('ignores fields a newer server adds at the end', () => {
    const data = {fields: {sites: ['id', 'name']}, sites: [[1, 'Kudal', 'extra']]};
    expect(rowsOf(data, 'sites')).toEqual([{id: 1, name: 'Kudal'}]);
  });

  it('is empty for a missing table', () => {
    expect(rowsOf({}, 'stops')).toEqual([]);
  });
});

describe('chunk', () => {
  it('splits into batches with the remainder last', () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });
});

describe('times', () => {
  it('adds seconds as the server sends them', () => {
    expect(withSeconds('09:30')).toBe('09:30:00');
    expect(withSeconds(null)).toBeNull();
  });

  it('reads the phone clock', () => {
    expect(clockOf(new Date(2026, 11, 19, 7, 5))).toBe('07:05');
  });
});

describe('orderByDeparture', () => {
  const at = time => ({time});
  const items = [
    {id: 1, ...at('06:00')},
    {id: 2, ...at(null)},
    {id: 3, ...at('14:00')},
    {id: 4, ...at('09:00')},
    {id: 5, ...at('09:00')},
  ];

  it('puts untimed buses last and orders the rest by time', () => {
    expect(orderByDeparture(items, null, i => i.time).map(i => i.id)).toEqual([1, 4, 5, 3, 2]);
  });

  it("with the time now, shows today's buses first and marks the gone ones tomorrow", () => {
    const ordered = orderByDeparture(items, '08:00', i => i.time);
    expect(ordered.map(i => i.id)).toEqual([4, 5, 3, 1, 2]);
    expect(ordered.map(i => i.tomorrow)).toEqual([false, false, false, true, false]);
  });
});

describe('routeCard', () => {
  const row = {
    id: 9,
    name: 'Kudal - Malvan',
    source_id: 1,
    source_name: 'Kudal',
    source_mr: 'कुडाळ',
    destination_id: 3,
    destination_name: 'Malvan',
    destination_mr: 'मालवण',
    bus_type: 'Ordinary Express',
    bus_color: '#c42a2e',
    start_time: '06:00',
    end_time: '07:30',
    distance: 30.456,
    stops_count: 3,
    arrival: '07:25',
  };

  it('has the fields the route card reads', () => {
    const card = routeCard(row);
    expect(card).toMatchObject({
      id: 9,
      source_place: {id: 1, name: 'Kudal', mr_name: 'कुडाळ'},
      destination_place: {id: 3, name: 'Malvan', mr_name: 'मालवण'},
      bus_type: {type: 'Ordinary Express', meta_data: '[{"color_code":"#c42a2e"}]'},
      start_time: '06:00:00',
      end_time: '07:30:00',
      distance: 30.46,
      route_stops_count: 3,
      arrival_time: '07:25:00',
    });
    expect(card.journey).toBeUndefined();
  });

  it('gives no arrival for a route with no start time', () => {
    expect(routeCard({...row, start_time: null}).arrival_time).toBeNull();
  });

  it("carries the traveller's own ride", () => {
    const card = routeCard({
      ...row,
      board_serial: 2,
      board_site: 2,
      board_name: 'Kasal',
      board_mr: 'कसाल',
      departs: '06:35',
      board_km: 12.4,
      alight_serial: 3,
      alight_site: 3,
      alight_name: 'Malvan',
      alight_mr: 'मालवण',
      arrives: '07:25',
      alight_km: 30.6,
    });
    expect(card.journey).toEqual({
      from: {site_id: 2, name: 'Kasal', mr_name: 'कसाल', time: '06:35:00'},
      to: {site_id: 3, name: 'Malvan', mr_name: 'मालवण', time: '07:25:00'},
      minutes: 50,
      distance: 18.2,
      stops: 1,
    });
  });
});

describe('stopRow', () => {
  it('reads like getRouteStops', () => {
    expect(
      stopRow({route_id: 9, serial_no: 2, site_id: 5, arr_time: '06:30', dept_time: null, distance: 12, name: 'Kasal', mr_name: 'कसाल'}),
    ).toEqual({
      id: '9-2',
      serial_no: 2,
      route_id: 9,
      site_id: 5,
      arr_time: '06:30:00',
      dept_time: null,
      distance: 12,
      site: {id: 5, name: 'Kasal', mr_name: 'कसाल', categories: [], position: null},
    });
  });

  it('carries the stop position kept on the phone', () => {
    const row = stopRow({route_id: 9, serial_no: 2, site_id: 5, name: 'Kasal', lat: 16.08, lng: 73.66, approx: 1});
    expect(row.site.position).toEqual({lat: 16.08, lng: 73.66, approx: true});
  });
});

describe('asPage', () => {
  it('looks like one page of the server search', () => {
    expect(asPage([{id: 1}])).toEqual({
      data: {success: true, data: {data: [{id: 1}], current_page: 1, last_page: 1, total: 1}},
      offline: true,
    });
  });
});
