/**
 * Editing a generated plan, on the phone.
 *
 * The plan screen copies the itinerary into a draft, changes it here as the
 * traveller taps, and sends the whole of it back once with `toPayload`. The
 * server checks every place and rebuilds the stops, legs and bus times from
 * its own rows (TripEditor on the backend), so nothing here is a fact the
 * traveller is shown afterwards — only an order and the times beside it.
 *
 * Times are held as minutes after midnight while editing. Two rules decide
 * them:
 *  - Adding, moving or removing a place works out the times after it again,
 *    from each place's visit length and an estimate of the road between them.
 *  - Setting a time by hand moves every later stop that day by the same
 *    amount, so the gaps the traveller left (lunch, a rest) are kept.
 *
 * Every function returns a new draft and leaves the one it was given alone.
 * Pure, so it can be tested without the screen (__tests__/tripEdit.test.js).
 */

/** Mirrors TripEditor::MAX_STOPS_PER_DAY on the server. */
export const MAX_STOPS_PER_DAY = 12;

/** A place whose visit length the plan never gave. */
const DEFAULT_VISIT_MINUTES = 60;
/** Where a day starts when the plan gave no time at all. */
const DEFAULT_DAY_START = 9 * 60;
/** The last minute of the day; a stop past it is a day that does not fit. */
export const LAST_MINUTE = 23 * 60 + 59;

/**
 * Kokan roads, for the estimate between two places: a straight line is about
 * 1.4 times shorter than the road, and 30 km/h is a fair average on village
 * and ghat roads. An estimate only — the traveller can set any time by hand.
 */
const ROAD_FACTOR = 1.4;
const ROAD_KMH = 30;
const MIN_TRAVEL_MINUTES = 10;

/** "09:30" -> 570. Null for anything that is not a time. */
export const toMinutes = value => {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(value ?? '').trim());
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) {
    return null;
  }
  return Number(m[1]) * 60 + Number(m[2]);
};

/** 570 -> "09:30". Null stays null. */
export const toClock = minutes => {
  if (minutes == null) {
    return null;
  }
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
};

const rad = d => (Number(d) * Math.PI) / 180;

/** Straight-line km between two places, or null when one has no pin. */
const km = (a, b) => {
  if (
    a?.latitude == null ||
    a?.longitude == null ||
    b?.latitude == null ||
    b?.longitude == null
  ) {
    return null;
  }
  const dLat = rad(b.latitude) - rad(a.latitude);
  const dLng = rad(b.longitude) - rad(a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.latitude)) *
      Math.cos(rad(b.latitude)) *
      Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
};

/** Minutes to get from one place to the next, rounded up to five. */
export const travelMinutes = (from, to) => {
  const d = km(from, to);
  if (d == null) {
    return 30;
  }
  const mins = Math.ceil(((d * ROAD_FACTOR) / ROAD_KMH) * 12) * 5;
  return Math.max(MIN_TRAVEL_MINUTES, mins);
};

/** When the traveller is free to set off for the next stop. */
const freeAt = stop => (stop.depart != null ? stop.depart : stop.arrive);

let seq = 0;
const nextKey = () => `stop-${++seq}`;

/** The itinerary as the server sent it, as a draft to edit. */
export const toDraft = itinerary =>
  (itinerary?.days || []).map(day => {
    const stops = (day.stops || []).map(stop => {
      const arrive = toMinutes(stop.arrive);
      const depart = stop.stay ? null : toMinutes(stop.depart);
      return {
        key: nextKey(),
        site: stop.site || {},
        note: stop.note || '',
        stay: !!stop.stay,
        arrive,
        depart,
        // How long they stay, kept as the place moves around.
        visit:
          arrive != null && depart != null && depart >= arrive
            ? depart - arrive
            : DEFAULT_VISIT_MINUTES,
      };
    });
    return {
      day: day.day,
      theme: day.theme || '',
      // The hour the day begins, kept when its first place changes.
      start: stops[0]?.arrive ?? DEFAULT_DAY_START,
      stops,
    };
  });

/** What the server is sent: each day's places in order, with times. */
export const toPayload = draft =>
  draft.map(day => ({
    stops: day.stops.map(stop => ({
      site_id: stop.site.id,
      arrive: toClock(stop.arrive),
      depart: stop.stay ? null : toClock(stop.depart),
      stay: !!stop.stay,
    })),
  }));

/** True when the draft would save something different from the plan. */
export const isChanged = (draft, itinerary) =>
  JSON.stringify(toPayload(draft)) !==
  JSON.stringify(toPayload(toDraft(itinerary)));

/** Places to visit in a day, the night's stay not counted. */
export const sightCount = day => day.stops.filter(s => !s.stay).length;

/** Where the night's stay sits in a day, or the end when there is none. */
const stayIndex = day => {
  const i = day.stops.findIndex(s => s.stay);
  return i === -1 ? day.stops.length : i;
};

/** Site id -> day number, for every place visited (stays left out). */
export const daysByPlace = draft => {
  const map = new Map();
  draft.forEach(day =>
    day.stops.forEach(stop => {
      if (!stop.stay) {
        map.set(stop.site.id, day.day);
      }
    }),
  );
  return map;
};

/** Work the times out again from one stop to the end of the day. */
const reflow = (day, from) => {
  const stops = day.stops.map(s => ({...s}));
  for (let i = Math.max(0, from); i < stops.length; i++) {
    const stop = stops[i];
    let arrive;
    if (i === 0) {
      arrive = day.start;
    } else {
      const prev = stops[i - 1];
      const free = freeAt(prev);
      arrive =
        free == null ? stop.arrive : free + travelMinutes(prev.site, stop.site);
    }
    stop.arrive = arrive;
    stop.depart = stop.stay || arrive == null ? null : arrive + stop.visit;
  }
  return {...day, stops};
};

const replaceDay = (draft, index, day) =>
  draft.map((d, i) => (i === index ? day : d));

/** Can this stop go up (-1) or down (+1)? The night's stay never moves. */
export const canShift = (day, index, by) => {
  const target = index + by;
  const stop = day.stops[index];
  return !!stop && !stop.stay && target >= 0 && target < stayIndex(day);
};

/** Swap a place with its neighbour above (-1) or below (+1). */
export const shiftStop = (draft, dayIndex, index, by) => {
  const day = draft[dayIndex];
  if (!canShift(day, index, by)) {
    return draft;
  }
  const stops = [...day.stops];
  [stops[index], stops[index + by]] = [stops[index + by], stops[index]];
  return replaceDay(
    draft,
    dayIndex,
    reflow({...day, stops}, Math.min(index, index + by)),
  );
};

/**
 * Where a dragged place may land: anywhere before the night's stay. The stay
 * itself does not move — it closes the day.
 */
export const canDrag = (day, index) => !!day?.stops[index] && !day.stops[index].stay;

/**
 * Move a place from one position in its day to another, as a drag drops it.
 * A drop on or after the stay lands just before it. Times are worked out
 * again from the first position that changed.
 */
export const moveWithin = (draft, dayIndex, from, to) => {
  const day = draft[dayIndex];
  if (!day || !canDrag(day, from) || from === to) {
    return draft;
  }
  const last = stayIndex(day) - 1;
  const target = Math.max(0, Math.min(to, last));
  if (target === from) {
    return draft;
  }
  const stops = [...day.stops];
  const [moved] = stops.splice(from, 1);
  stops.splice(target, 0, moved);
  return replaceDay(
    draft,
    dayIndex,
    reflow({...day, stops}, Math.min(from, target)),
  );
};

/** A day keeps at least one place to visit. */
export const canRemove = (day, index) =>
  !!day.stops[index] && (day.stops[index].stay || sightCount(day) > 1);

export const removeStop = (draft, dayIndex, index) => {
  const day = draft[dayIndex];
  if (!canRemove(day, index)) {
    return draft;
  }
  const stops = day.stops.filter((_, i) => i !== index);
  return replaceDay(draft, dayIndex, reflow({...day, stops}, index));
};

/** Another day can take this place: it is not the source day's last one, and there is room. */
export const canMoveTo = (draft, dayIndex, index, targetIndex) => {
  const day = draft[dayIndex];
  const target = draft[targetIndex];
  return (
    !!target &&
    targetIndex !== dayIndex &&
    !!day.stops[index] &&
    !day.stops[index].stay &&
    sightCount(day) > 1 &&
    sightCount(target) < MAX_STOPS_PER_DAY
  );
};

/** Take a place off one day and put it at the end of another, before the night's stay. */
export const moveToDay = (draft, dayIndex, index, targetIndex) => {
  if (!canMoveTo(draft, dayIndex, index, targetIndex)) {
    return draft;
  }
  const source = draft[dayIndex];
  const stop = source.stops[index];
  const target = draft[targetIndex];
  const at = stayIndex(target);
  const targetStops = [...target.stops];
  targetStops.splice(at, 0, {...stop});

  let next = replaceDay(
    draft,
    dayIndex,
    reflow(
      {...source, stops: source.stops.filter((_, i) => i !== index)},
      index,
    ),
  );
  next = replaceDay(
    next,
    targetIndex,
    reflow({...target, stops: targetStops}, at),
  );
  return next;
};

/** Room for one more, and the place is not already being visited. */
export const canAdd = (draft, dayIndex, site) =>
  !!draft[dayIndex] &&
  sightCount(draft[dayIndex]) < MAX_STOPS_PER_DAY &&
  (!site || !daysByPlace(draft).has(site.id));

/** A place from the list, added at the end of the day, before the night's stay. */
export const addStop = (draft, dayIndex, site) => {
  if (!canAdd(draft, dayIndex, site)) {
    return draft;
  }
  const day = draft[dayIndex];
  const at = stayIndex(day);
  const stops = [...day.stops];
  stops.splice(at, 0, {
    key: nextKey(),
    // Theirs: the server marks an added place as picked too.
    site: {...site, picked: true},
    note: '',
    stay: false,
    arrive: null,
    depart: null,
    visit: DEFAULT_VISIT_MINUTES,
  });
  return replaceDay(draft, dayIndex, reflow({...day, stops}, at));
};

/** The earliest a stop may start: when the stop before it is left. */
export const earliestArrive = (day, index) =>
  index > 0 ? freeAt(day.stops[index - 1]) : null;

/**
 * Set a stop's times by hand. Later stops that day move by however much the
 * time they are free to leave moved, so the gaps between them are kept.
 * Returns the draft unchanged if the times overlap the stop before.
 */
export const setTimes = (draft, dayIndex, index, arrive, depart) => {
  const day = draft[dayIndex];
  const stop = day.stops[index];
  if (!stop || arrive == null) {
    return draft;
  }
  const leave = stop.stay ? null : depart;
  const earliest = earliestArrive(day, index);
  if (
    (earliest != null && arrive < earliest) ||
    (leave != null && leave < arrive)
  ) {
    return draft;
  }

  const before = freeAt(stop);
  const stops = day.stops.map(s => ({...s}));
  stops[index] = {
    ...stop,
    arrive,
    depart: leave,
    visit: leave != null ? leave - arrive : stop.visit,
  };
  const delta = before == null ? 0 : freeAt(stops[index]) - before;

  for (let i = index + 1; i < stops.length; i++) {
    const s = stops[i];
    stops[i] = {
      ...s,
      arrive: s.arrive == null ? null : s.arrive + delta,
      depart: s.depart == null ? null : s.depart + delta,
    };
  }

  return replaceDay(draft, dayIndex, {
    ...day,
    start: index === 0 ? arrive : day.start,
    stops,
  });
};

/** The first day that runs past midnight, as its index, or -1. */
export const dayPastMidnight = draft =>
  draft.findIndex(day =>
    day.stops.some(
      s => (s.arrive ?? 0) > LAST_MINUTE || (s.depart ?? 0) > LAST_MINUTE,
    ),
  );

/**
 * A draft day in the plan's own shape — times as "HH:MM", stops with their
 * site — so the plan screen draws the traveller's arrangement with the same
 * cards, rows and map it uses for the saved plan.
 *
 * Legs come from the saved plan wherever the same two places still follow
 * each other, so bus times and road distances stay. A pair the edit has made
 * new gets an estimate ({estimate: true, minutes}) until the plan is saved
 * and the server works it out.
 */
export const viewOf = (draftDay, savedDay) => {
  if (!draftDay) {
    return savedDay;
  }
  const saved = new Map(
    (savedDay?.legs || []).map(l => [`${l.from_site_id}-${l.to_site_id}`, l]),
  );
  const stops = draftDay.stops.map(s => ({
    key: s.key,
    site: s.site,
    note: s.note,
    stay: s.stay,
    arrive: toClock(s.arrive),
    depart: toClock(s.depart),
  }));
  const legs = [];
  for (let i = 0; i < draftDay.stops.length - 1; i++) {
    const from = draftDay.stops[i].site;
    const to = draftDay.stops[i + 1].site;
    legs.push(
      saved.get(`${from?.id}-${to?.id}`) || {
        from_site_id: from?.id,
        to_site_id: to?.id,
        estimate: true,
        minutes: travelMinutes(from, to),
      },
    );
  }
  return {...savedDay, day: draftDay.day, theme: draftDay.theme, stops, legs};
};

/** Do the two days visit the same places in the same order? (Times aside.) */
export const sameOrder = (draftDay, savedDay) => {
  const a = (draftDay?.stops || []).map(s => s.site?.id);
  const b = (savedDay?.stops || []).map(s => s.site?.id);
  return a.length === b.length && a.every((id, i) => id === b[i]);
};

