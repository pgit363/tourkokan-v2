import {
  addStop,
  canMoveTo,
  canRemove,
  dayPastMidnight,
  daysByPlace,
  isChanged,
  moveToDay,
  removeStop,
  setTimes,
  shiftStop,
  toClock,
  toDraft,
  toMinutes,
  toPayload,
  travelMinutes,
} from '../src/Services/tripEdit';

// Places about 1-2 km apart around Malvan, and one 300 m from the fort.
const fort = {id: 1, name: 'Fort', latitude: 16.0423, longitude: 73.461};
const beach = {id: 2, name: 'Beach', latitude: 16.056, longitude: 73.47};
const homestay = {id: 3, name: 'Homestay', latitude: 16.059, longitude: 73.469};
const temple = {id: 4, name: 'Temple', latitude: 16.065, longitude: 73.475};
const market = {id: 5, name: 'Market', latitude: 16.06, longitude: 73.468};
const jetty = {id: 6, name: 'Jetty', latitude: 16.0445, longitude: 73.4625};

const plan = {
  days: [
    {
      day: 1,
      theme: 'Sea fort',
      stops: [
        {
          site: fort,
          arrive: '09:00',
          depart: '11:00',
          note: 'Boat',
          stay: false,
        },
        {site: beach, arrive: '13:00', depart: '14:30', note: '', stay: false},
        {site: homestay, arrive: '18:00', depart: null, note: '', stay: true},
      ],
    },
    {
      day: 2,
      theme: 'Town',
      stops: [
        {site: temple, arrive: '09:30', depart: '10:30', note: '', stay: false},
        {site: market, arrive: '11:00', depart: '12:00', note: '', stay: false},
      ],
    },
  ],
};

const names = day => day.stops.map(s => s.site.name);
const times = day => day.stops.map(s => [toClock(s.arrive), toClock(s.depart)]);

describe('trip edit', () => {
  it('reads and writes times as the server sends them', () => {
    expect(toMinutes('09:30')).toBe(570);
    expect(toMinutes('24:00')).toBeNull();
    expect(toClock(570)).toBe('09:30');
    expect(toPayload(toDraft(plan))[0].stops[2]).toEqual({
      site_id: 3,
      arrive: '18:00',
      depart: null,
      stay: true,
    });
    expect(isChanged(toDraft(plan), plan)).toBe(false);
  });

  it('estimates the road between places, never under ten minutes', () => {
    expect(travelMinutes(fort, jetty)).toBe(10);
    // About 1.8 km straight: 2.5 km of road at 30 km/h, rounded up to five.
    expect(travelMinutes(fort, beach)).toBe(10);
    // About 24.6 km to Kudal: 34.4 km of road, 69 minutes, rounded up.
    expect(travelMinutes(fort, {latitude: 16.01, longitude: 73.69})).toBe(70);
    expect(travelMinutes(fort, {id: -1})).toBe(30);
  });

  it('moving a place up works the times out again from there, keeping visit lengths', () => {
    const draft = shiftStop(toDraft(plan), 1, 1, -1);

    expect(names(draft[1])).toEqual(['Market', 'Temple']);
    // The day still starts when it did; the temple follows after the road.
    expect(times(draft[1])).toEqual([
      ['09:30', '10:30'],
      ['10:40', '11:40'],
    ]);
    expect(isChanged(draft, plan)).toBe(true);
  });

  it('never moves the night stay, nor a place below it', () => {
    const draft = toDraft(plan);
    expect(shiftStop(draft, 0, 2, -1)).toBe(draft);
    expect(shiftStop(draft, 0, 1, 1)).toBe(draft);
  });

  it('moves a place to the end of another day, before its stay', () => {
    const draft = moveToDay(toDraft(plan), 1, 0, 0);

    expect(names(draft[0])).toEqual(['Fort', 'Beach', 'Temple', 'Homestay']);
    expect(names(draft[1])).toEqual(['Market']);
    // The market now opens day two, at the hour day two began.
    expect(times(draft[1])).toEqual([['09:30', '10:30']]);
    expect(draft[0].stops[2].arrive).toBe(
      toMinutes('14:30') + travelMinutes(beach, temple),
    );
  });

  it('keeps at least one place in a day', () => {
    const draft = moveToDay(toDraft(plan), 1, 0, 0);
    expect(canRemove(draft[1], 0)).toBe(false);
    expect(canMoveTo(draft, 1, 0, 0)).toBe(false);
    expect(removeStop(draft, 1, 0)).toBe(draft);
    // The night's stay can go.
    expect(names(removeStop(draft, 0, 3)[0])).toEqual([
      'Fort',
      'Beach',
      'Temple',
    ]);
  });

  it('adds a place before the stay, once', () => {
    const draft = addStop(toDraft(plan), 0, jetty);

    expect(names(draft[0])).toEqual(['Fort', 'Beach', 'Jetty', 'Homestay']);
    expect(draft[0].stops[2].site.picked).toBe(true);
    expect(times(draft[0])[2]).toEqual(['14:40', '15:40']);
    expect(daysByPlace(draft).get(jetty.id)).toBe(1);
    expect(addStop(draft, 1, jetty)).toBe(draft);
  });

  it('a time set by hand moves the rest of the day by as much', () => {
    // Leave the fort half an hour later: lunch gap to the beach kept.
    const draft = setTimes(
      toDraft(plan),
      0,
      0,
      toMinutes('09:00'),
      toMinutes('11:30'),
    );

    expect(times(draft[0])).toEqual([
      ['09:00', '11:30'],
      ['13:30', '15:00'],
      ['18:30', null],
    ]);
    // Starting before the fort is left is refused.
    expect(setTimes(draft, 0, 1, toMinutes('11:00'), toMinutes('12:00'))).toBe(
      draft,
    );
    // So is leaving before arriving.
    expect(setTimes(draft, 0, 1, toMinutes('14:00'), toMinutes('13:00'))).toBe(
      draft,
    );
  });

  it('notices a day that runs past midnight', () => {
    // Four hours later: the homestay check-in moves to 22:00, still the same day.
    const draft = setTimes(
      toDraft(plan),
      0,
      0,
      toMinutes('09:00'),
      toMinutes('15:00'),
    );
    expect(toClock(draft[0].stops[2].arrive)).toBe('22:00');
    expect(dayPastMidnight(draft)).toBe(-1);
    expect(
      dayPastMidnight(
        setTimes(draft, 0, 0, toMinutes('09:00'), toMinutes('23:00')),
      ),
    ).toBe(0);
  });
});
