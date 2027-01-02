/**
 * The timetable kept on the phone (TK-11), turned into the shapes the bus
 * screens already take from the server, so a route card or a stop list reads
 * the same whether it came over the network or from the phone.
 *
 * Nothing here touches the database: offlineTimetable.js runs the queries and
 * hands the rows in. That keeps this part testable without a device.
 */
import {minutesBetween, toMinutes} from '../busTime';

/** "09:30" → "09:30:00", as the server sends times; null stays null. */
export const withSeconds = value => (value ? `${String(value).slice(0, 5)}:00` : null);

const pad = n => String(n).padStart(2, '0');

/** The phone's clock as "HH:MM", for ordering today's buses before tomorrow's. */
export const clockOf = date => `${pad(date.getHours())}:${pad(date.getMinutes())}`;

/**
 * Rows of the server's compact export as objects, read by the field names it
 * sends with them: an older app still reads a newer export, whose extra
 * fields come at the end.
 */
export const rowsOf = (data, table) => {
  const fields = data?.fields?.[table] || [];
  return (data?.[table] || []).map(row =>
    Object.fromEntries(fields.map((field, i) => [field, row[i] ?? null])),
  );
};

/** Values in batches of `size`, for inserts that stay under SQLite's limit on bound values. */
export const chunk = (items, size) => {
  const out = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
};

/**
 * Departures in the order the server gives them: buses with a time before
 * those without; given the time now, the ones still to leave today first,
 * then the ones already gone (tomorrow's), each by time, then by route.
 * With `now`, each item is marked `tomorrow` as the server does.
 */
export const orderByDeparture = (items, now, timeOf) => {
  const nowAt = now ? toMinutes(now) : null;
  const keyed = items.map(item => {
    const at = toMinutes(timeOf(item));
    const gone = at != null && nowAt != null && at < nowAt;
    return {item, at, gone};
  });
  keyed.sort(
    (a, b) =>
      (a.at == null) - (b.at == null) ||
      a.gone - b.gone ||
      (a.at ?? 0) - (b.at ?? 0) ||
      (a.item.id ?? 0) - (b.item.id ?? 0),
  );
  return keyed.map(({item, gone}) => (nowAt != null ? {...item, tomorrow: gone} : item));
};

const km = value => (value == null || value === '' || Number.isNaN(Number(value)) ? null : Number(value));

/**
 * One route as the server's route search returns it, from a row of
 * offlineTimetable's query. A row with a boarding stop also carries the
 * traveller's own ride (`journey`), as RouteJourney does on the server.
 */
export const routeCard = row => {
  const card = {
    id: row.id,
    name: row.name,
    source_place: {id: row.source_id, name: row.source_name, mr_name: row.source_mr},
    destination_place: {id: row.destination_id, name: row.destination_name, mr_name: row.destination_mr},
    // Shaped as the server's bus type, so busTypeColor reads the colour.
    bus_type: row.bus_type
      ? {
          type: row.bus_type,
          meta_data: row.bus_color ? JSON.stringify([{color_code: row.bus_color}]) : null,
        }
      : null,
    start_time: withSeconds(row.start_time),
    end_time: withSeconds(row.end_time),
    distance: km(row.distance) != null ? Math.round(km(row.distance) * 100) / 100 : null,
    route_stops_count: row.stops_count ?? 0,
    // As the server: a route with no start time has stops counted from
    // midnight, which is no arrival at all.
    arrival_time: row.start_time ? withSeconds(row.arrival) : null,
    offline: true,
  };

  if (row.board_serial != null && row.alight_serial != null) {
    const boardKm = km(row.board_km);
    const alightKm = km(row.alight_km);
    card.journey = {
      from: {site_id: row.board_site, name: row.board_name, mr_name: row.board_mr, time: withSeconds(row.departs)},
      to: {site_id: row.alight_site, name: row.alight_name, mr_name: row.alight_mr, time: withSeconds(row.arrives)},
      minutes: minutesBetween(row.departs, row.arrives),
      distance:
        boardKm != null && alightKm != null
          ? Math.round(Math.max(0, alightKm - boardKm) * 10) / 10
          : null,
      stops: row.alight_serial - row.board_serial,
    };
  }

  return card;
};

/** A stop's position as getRouteStops sends it ({lat, lng, approx}), or null. */
export const positionOf = row =>
  row.lat != null && row.lng != null ? {lat: Number(row.lat), lng: Number(row.lng), approx: !!row.approx} : null;

/** One stop as getRouteStops returns it. */
export const stopRow = row => ({
  id: `${row.route_id}-${row.serial_no}`,
  serial_no: row.serial_no,
  route_id: row.route_id,
  site_id: row.site_id,
  arr_time: withSeconds(row.arr_time),
  dept_time: withSeconds(row.dept_time),
  distance: km(row.distance),
  site: {id: row.site_id, name: row.name, mr_name: row.mr_name, categories: [], position: positionOf(row)},
});

/**
 * A list as an axios response from the server's paginated route search, all
 * on one page, so the screens handle it as they handle the network's.
 */
export const asPage = items => ({
  data: {
    success: true,
    data: {data: items, current_page: 1, last_page: 1, total: items.length},
  },
  offline: true,
});
