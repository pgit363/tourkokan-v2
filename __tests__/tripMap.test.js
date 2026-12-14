import {
  DAY_COLORS,
  REROUTE_MIN_MS,
  arrivedAt,
  dayColor,
  decodePolyline,
  directionsUrl,
  formatDuration,
  mapStops,
  metresBetween,
  navigateUrl,
  needsRoute,
  roadPieces,
  withRoadKm,
} from '../src/Services/tripMap';

const stop = (id, latitude, longitude) => ({site: {id, latitude, longitude}});

describe('mapStops', () => {
  it('keeps the plan numbering and counts the places with no position', () => {
    const {points, missing} = mapStops({
      stops: [
        stop(1, '16.0423', '73.4610'),
        stop(2, null, null),
        stop(3, 16.065, 73.475),
        stop(-4, 0, 0),
      ],
    });

    expect(points.map(p => p.number)).toEqual([1, 3]);
    expect(points[0]).toMatchObject({latitude: 16.0423, longitude: 73.461});
    expect(missing).toBe(2);
  });

  it('copes with a day that has no stops', () => {
    expect(mapStops(undefined)).toEqual({points: [], missing: 0});
  });
});

describe('decodePolyline', () => {
  it('decodes Google’s example', () => {
    expect(decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@')).toEqual([
      {latitude: 38.5, longitude: -120.2},
      {latitude: 40.7, longitude: -120.95},
      {latitude: 43.252, longitude: -126.453},
    ]);
  });

  it('gives nothing for nothing, and stops at a cut-off string', () => {
    expect(decodePolyline('')).toEqual([]);
    expect(decodePolyline(null)).toEqual([]);
    expect(decodePolyline('_p~iF~ps|U_ulL')).toEqual([
      {latitude: 38.5, longitude: -120.2},
    ]);
  });
});

describe('dayColor', () => {
  it('gives each day of a week its own colour, and starts over after', () => {
    const week = [1, 2, 3, 4, 5, 6, 7].map(dayColor);
    expect(new Set(week).size).toBe(7);
    expect(dayColor(1)).toBe(DAY_COLORS[0]);
    expect(dayColor(8)).toBe(dayColor(1));
  });

  it('falls back to the first colour for a day it cannot read', () => {
    expect(dayColor(undefined)).toBe(DAY_COLORS[0]);
    expect(dayColor(0)).toBe(DAY_COLORS[0]);
  });
});

describe('roadPieces', () => {
  const GOOGLE = '_p~iF~ps|U_ulLnnqC_mqNvxq`@';
  const TWO = '_p~iF~ps|U_ulLnnqC';

  it('draws a day driven end to end as one road', () => {
    const pieces = roadPieces({polyline: GOOGLE, legs: []});
    expect(pieces).toHaveLength(1);
    expect(pieces[0].byRoad).toBe(true);
    expect(pieces[0].coordinates).toHaveLength(3);
  });

  it('draws an island day as roads and crossings, in order', () => {
    const pieces = roadPieces({
      polyline: null,
      pieces: [
        {by_road: false, polyline: TWO},
        {by_road: true, polyline: GOOGLE},
      ],
    });
    expect(pieces.map(p => p.byRoad)).toEqual([false, true]);
    expect(pieces[0].coordinates).toEqual([
      {latitude: 38.5, longitude: -120.2},
      {latitude: 40.7, longitude: -120.95},
    ]);
  });

  it('leaves out what cannot be drawn, and has nothing for no road', () => {
    expect(
      roadPieces({pieces: [{by_road: true, polyline: '_p~iF~ps|U'}, {}]}),
    ).toEqual([]);
    expect(roadPieces(null)).toEqual([]);
    expect(roadPieces({polyline: null})).toEqual([]);
  });
});

describe('navigateUrl', () => {
  const p = (latitude, longitude) => ({latitude, longitude});

  it('goes through the stops in order and ends at the last', () => {
    const url = navigateUrl([p(16.1, 73.4), p(16.2, 73.5), p(16.3, 73.6)]);

    expect(url).toBe(
      'https://www.google.com/maps/dir/?api=1' +
        '&destination=16.3%2C73.6' +
        '&waypoints=16.1%2C73.4%7C16.2%2C73.5' +
        '&travelmode=driving',
    );
  });

  it('covers the first ten stops of a longer day', () => {
    const many = Array.from({length: 12}, (_, i) => p(16 + i / 100, 73.4));
    const url = navigateUrl(many);

    expect(url).toContain('destination=16.09%2C73.4');
    expect(
      decodeURIComponent(url).split('waypoints=')[1].split('&')[0].split('|'),
    ).toHaveLength(9);
  });

  it('sends a single stop with no waypoints', () => {
    expect(directionsUrl(p(16.1, 73.4))).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=16.1%2C73.4&travelmode=driving',
    );
    expect(navigateUrl([])).toBeNull();
  });
});

describe('formatDuration', () => {
  const t = (key, v) => `${key}:${JSON.stringify(v)}`;

  it('reads as hours and minutes', () => {
    expect(formatDuration(80, t)).toBe(
      'ALL_ROUTES_SCREEN.DURATION_HM:{"h":1,"m":20}',
    );
    expect(formatDuration(120, t)).toBe('ALL_ROUTES_SCREEN.DURATION_H:{"h":2}');
    expect(formatDuration(35, t)).toBe('ALL_ROUTES_SCREEN.DURATION_M:{"m":35}');
    expect(formatDuration(null, t)).toBeNull();
  });
});

describe('withRoadKm', () => {
  const legs = [
    {from_site_id: 1, to_site_id: 2, distance_km: 3.1, mode: 'road'},
    {from_site_id: 2, to_site_id: 3, distance_km: 6, mode: 'bus'},
  ];

  it('swaps in the road distance where the road covers the leg', () => {
    const road = {
      legs: [{from_site_id: 1, to_site_id: 2, distance_km: 4.6, minutes: 9}],
    };

    expect(withRoadKm(legs, road)).toEqual([
      {from_site_id: 1, to_site_id: 2, distance_km: 4.6, mode: 'road'},
      legs[1],
    ]);
  });

  it('leaves the plan alone without a road', () => {
    expect(withRoadKm(legs, null)).toBe(legs);
    expect(withRoadKm(undefined, null)).toEqual([]);
  });
});

describe('navigating inside the app', () => {
  const beach = {latitude: 16.056, longitude: 73.47};

  it('measures metres and knows when you have arrived', () => {
    expect(
      Math.round(metresBetween(beach, {latitude: 16.0569, longitude: 73.47})),
    ).toBe(100);
    expect(arrivedAt({latitude: 16.0565, longitude: 73.47}, beach)).toBe(true);
    expect(arrivedAt({latitude: 16.0575, longitude: 73.47}, beach)).toBe(false);
    expect(arrivedAt(null, beach)).toBe(false);
  });

  it('asks for the road again for a new stop, or far from where it last asked', () => {
    const here = {latitude: 16.0, longitude: 73.4};
    const last = {targetKey: 'a', origin: here, at: 0};

    expect(needsRoute(null, here, 'a', 0)).toBe(true);
    expect(needsRoute(last, here, 'b', 1)).toBe(true);
    expect(needsRoute(last, here, 'a', REROUTE_MIN_MS)).toBe(false);

    const away = {latitude: 16.005, longitude: 73.4}; // ~550 m
    expect(needsRoute(last, away, 'a', REROUTE_MIN_MS - 1)).toBe(false);
    expect(needsRoute(last, away, 'a', REROUTE_MIN_MS)).toBe(true);
    expect(needsRoute(last, null, 'a', REROUTE_MIN_MS)).toBe(false);
  });
});
