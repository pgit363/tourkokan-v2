/**
 * The MSRTC timetable kept on the phone, so the bus search, the route list,
 * a route's stops and the stop picker still work with no connection (TK-11).
 *
 * syncTimetable() asks the server for the timetable's version now and then,
 * and downloads it again only when it has changed. The rest answer from the
 * phone, in the shapes the server would have sent (see timetableRows.js);
 * each returns null when there is no timetable on the phone yet, so a screen
 * falls back to what it did before.
 */
import SQLite from 'react-native-sqlite-storage';
import NetInfo from '@react-native-community/netinfo';
import AsyncStorage from '@react-native-async-storage/async-storage';
import STRING from '../Constants/STRINGS';
import {comnPost} from '../Api/CommonServices';
import {createLogger} from '../Logger';
import {asPage, chunk, orderByDeparture, routeCard, rowsOf, stopRow} from './timetableRows';

const log = createLogger('OfflineTimetable');

SQLite.enablePromise(true);

/** The export format this build reads; a newer one waits for an app update. */
const FORMAT = 2;
/** How often to ask whether the timetable has changed. */
const CHECK_EVERY_MS = 6 * 60 * 60 * 1000;
/** The full download is about 400 KB compressed: give a slow connection time. */
const DOWNLOAD_TIMEOUT = 60000;
/** Rows per insert: SQLite on older Android allows 999 bound values a statement. */
const BATCH = 150;

let dbPromise = null;
let syncing = null;

const open = () => {
  if (!dbPromise) {
    dbPromise = SQLite.openDatabase({name: 'timetable.db', location: 'default'})
      .then(async db => {
        await db.executeSql('CREATE TABLE IF NOT EXISTS tt_meta (key TEXT PRIMARY KEY, value TEXT)');
        await db.executeSql(
          'CREATE TABLE IF NOT EXISTS tt_sites (id INTEGER PRIMARY KEY, name TEXT, mr_name TEXT, locality TEXT, lat REAL, lng REAL, approx INTEGER)',
        );
        // A copy saved before stop positions were sent (TK-34): add the
        // columns and forget the version, so the next check downloads again.
        const [siteInfo] = await db.executeSql('PRAGMA table_info(tt_sites)');
        const siteColumns = Array.from({length: siteInfo.rows.length}, (_, i) => siteInfo.rows.item(i).name);
        if (!siteColumns.includes('lat')) {
          await db.executeSql('ALTER TABLE tt_sites ADD COLUMN lat REAL');
          await db.executeSql('ALTER TABLE tt_sites ADD COLUMN lng REAL');
          await db.executeSql('ALTER TABLE tt_sites ADD COLUMN approx INTEGER');
          await db.executeSql('DELETE FROM tt_meta');
        }
        await db.executeSql(
          'CREATE TABLE IF NOT EXISTS tt_routes (id INTEGER PRIMARY KEY, name TEXT, source_id INTEGER, destination_id INTEGER, bus_type TEXT, start_time TEXT, end_time TEXT, bus_color TEXT)',
        );
        // A copy saved before the colour was sent: add the column and forget the
        // version, so the next check downloads it again.
        const [info] = await db.executeSql('PRAGMA table_info(tt_routes)');
        const columns = Array.from({length: info.rows.length}, (_, i) => info.rows.item(i).name);
        if (!columns.includes('bus_color')) {
          await db.executeSql('ALTER TABLE tt_routes ADD COLUMN bus_color TEXT');
          await db.executeSql('DELETE FROM tt_meta');
        }
        await db.executeSql(
          'CREATE TABLE IF NOT EXISTS tt_stops (route_id INTEGER, serial_no INTEGER, site_id INTEGER, arr_time TEXT, dept_time TEXT, distance REAL)',
        );
        await db.executeSql('CREATE INDEX IF NOT EXISTS tt_stops_route ON tt_stops (route_id, serial_no)');
        await db.executeSql('CREATE INDEX IF NOT EXISTS tt_stops_site ON tt_stops (site_id, route_id)');
        await db.executeSql('CREATE INDEX IF NOT EXISTS tt_sites_locality ON tt_sites (locality)');
        return db;
      })
      .catch(e => {
        dbPromise = null;
        throw e;
      });
  }
  return dbPromise;
};

const all = async (db, sql, params = []) => {
  const [result] = await db.executeSql(sql, params);
  return result.rows.raw();
};

const meta = async (db, key) => {
  const rows = await all(db, 'SELECT value FROM tt_meta WHERE key = ?', [key]);
  return rows[0]?.value ?? null;
};

const setMeta = (db, key, value) =>
  db.executeSql('INSERT OR REPLACE INTO tt_meta (key, value) VALUES (?, ?)', [key, String(value)]);

/**
 * For the bus screens' entry points: opens straight away when the phone has
 * the timetable, else asks for a connection as before (ensureOnline from
 * useConnectivityGate).
 */
export const openWithTimetable = ensureOnline => async go => {
  if (await hasTimetable()) {
    return go();
  }
  return ensureOnline(go);
};

/** Whether the phone holds a timetable to search. */
export const hasTimetable = async () => {
  try {
    return !!(await meta(await open(), 'version'));
  } catch (e) {
    log.warn('[caught]', e);
    return false;
  }
};

const write = async (db, data) => {
  const insert = (tx, table, columns, rows) => {
    const marks = `(${columns.map(() => '?').join(',')})`;
    chunk(rows, BATCH).forEach(part => {
      tx.executeSql(
        `INSERT INTO ${table} (${columns.join(',')}) VALUES ${part.map(() => marks).join(',')}`,
        part.flatMap(row => columns.map(c => row[c] ?? null)),
      );
    });
  };

  // One transaction: a phone that loses power half way keeps the old timetable.
  await db.transaction(tx => {
    tx.executeSql('DELETE FROM tt_stops');
    tx.executeSql('DELETE FROM tt_routes');
    tx.executeSql('DELETE FROM tt_sites');
    insert(
      tx,
      'tt_sites',
      ['id', 'name', 'mr_name', 'locality', 'lat', 'lng', 'approx'],
      rowsOf(data, 'sites').map(site => ({...site, approx: site.approx == null ? null : site.approx ? 1 : 0})),
    );
    insert(
      tx,
      'tt_routes',
      ['id', 'name', 'source_id', 'destination_id', 'bus_type', 'start_time', 'end_time', 'bus_color'],
      rowsOf(data, 'routes'),
    );
    insert(
      tx,
      'tt_stops',
      ['route_id', 'serial_no', 'site_id', 'arr_time', 'dept_time', 'distance'],
      rowsOf(data, 'stops'),
    );
    tx.executeSql('INSERT OR REPLACE INTO tt_meta (key, value) VALUES (?, ?)', ['version', data.version]);
  });
};

/**
 * Brings the phone's timetable up to date when it is due a check and there is
 * a connection. Safe to call often: a call while one runs waits for that one.
 * Resolves to 'fresh' (checked recently), 'offline', 'current', 'updated' or
 * 'failed'; never throws.
 */
export const syncTimetable = ({force = false} = {}) => {
  if (syncing) {
    return syncing;
  }
  syncing = (async () => {
    try {
      const db = await open();
      const checkedAt = Number(await meta(db, 'checked_at')) || 0;
      if (!force && Date.now() - checkedAt < CHECK_EVERY_MS && (await meta(db, 'version'))) {
        return 'fresh';
      }
      if (!(await NetInfo.fetch()).isConnected) {
        return 'offline';
      }
      // The server answers only a signed-in phone (a guest counts); asking
      // without a sign-in would be refused and taken for an expired session.
      if (!(await AsyncStorage.getItem(STRING.STORAGE.ACCESS_TOKEN))) {
        return 'offline';
      }

      const asked = await comnPost('v2/timetableVersion', {});
      const version = asked?.data?.data?.version;
      if (!version) {
        return 'failed';
      }
      if (version === (await meta(db, 'version'))) {
        await setMeta(db, 'checked_at', Date.now());
        return 'current';
      }

      const res = await comnPost('v2/timetable', {}, undefined, {timeout: DOWNLOAD_TIMEOUT});
      const data = res?.data?.data;
      if (!data?.version || data.format !== FORMAT) {
        return 'failed';
      }
      await write(db, data);
      await setMeta(db, 'checked_at', Date.now());
      return 'updated';
    } catch (e) {
      log.warn('[caught]', e);
      return 'failed';
    } finally {
      syncing = null;
    }
  })();
  return syncing;
};

/** A stop and the others in its locality ("Are", "Are School", "Are Mandir"), as the server's search. */
const localityIds = async (db, siteId) => {
  const rows = await all(
    db,
    `SELECT id FROM tt_sites
      WHERE id = ? OR (locality IS NOT NULL AND locality <> ''
            AND locality = (SELECT locality FROM tt_sites WHERE id = ?))`,
    [siteId, siteId],
  );
  return rows.length ? rows.map(r => r.id) : [siteId];
};

const ROUTE_COLUMNS = `
  r.id, r.name, r.source_id, r.destination_id, r.bus_type, r.bus_color, r.start_time, r.end_time,
  s1.name AS source_name, s1.mr_name AS source_mr,
  s2.name AS destination_name, s2.mr_name AS destination_mr,
  (SELECT MAX(x.distance) FROM tt_stops x WHERE x.route_id = r.id) AS distance,
  (SELECT COUNT(*) FROM tt_stops x WHERE x.route_id = r.id) AS stops_count,
  (SELECT COALESCE(x.arr_time, x.dept_time) FROM tt_stops x
    WHERE x.route_id = r.id ORDER BY x.serial_no DESC LIMIT 1) AS arrival`;

const ROUTE_JOINS = `
  LEFT JOIN tt_sites s1 ON s1.id = r.source_id
  LEFT JOIN tt_sites s2 ON s2.id = r.destination_id`;

const marks = ids => ids.map(() => '?').join(',');

/**
 * Routes from one stop to another, each with the traveller's own ride, in the
 * order the server gives (see orderByDeparture). `now` is "HH:MM".
 * Null when the phone has no timetable.
 */
export const searchRoutes = async (sourceId, destinationId, now) => {
  try {
    const db = await open();
    if (!(await meta(db, 'version'))) {
      return null;
    }
    const from = await localityIds(db, sourceId);
    const to = await localityIds(db, destinationId);

    const rows = await all(
      db,
      `SELECT ${ROUTE_COLUMNS},
              b.serial_no AS board_serial, b.site_id AS board_site, b.distance AS board_km,
              COALESCE(b.dept_time, b.arr_time) AS departs,
              bs.name AS board_name, bs.mr_name AS board_mr,
              a.serial_no AS alight_serial, a.site_id AS alight_site, a.distance AS alight_km,
              COALESCE(a.arr_time, a.dept_time) AS arrives,
              als.name AS alight_name, als.mr_name AS alight_mr
         FROM tt_routes r
         ${ROUTE_JOINS}
         JOIN tt_stops b ON b.route_id = r.id AND b.serial_no =
              (SELECT MIN(serial_no) FROM tt_stops WHERE route_id = r.id AND site_id IN (${marks(from)}))
         JOIN tt_stops a ON a.route_id = r.id AND a.serial_no =
              (SELECT MIN(serial_no) FROM tt_stops
                WHERE route_id = r.id AND site_id IN (${marks(to)}) AND serial_no > b.serial_no)
         LEFT JOIN tt_sites bs ON bs.id = b.site_id
         LEFT JOIN tt_sites als ON als.id = a.site_id
        WHERE r.id IN (SELECT route_id FROM tt_stops WHERE site_id IN (${marks(from)}))`,
      [...from, ...to, ...from],
    );

    const cards = rows.map(row => ({card: routeCard(row), departs: row.departs}));
    return asPage(orderByDeparture(cards, now, c => c.departs).map(c => ({...c.card, tomorrow: c.tomorrow})));
  } catch (e) {
    log.warn('[caught]', e);
    return null;
  }
};

/** Every route, by when it leaves its first stop. Null when the phone has no timetable. */
export const allRoutes = async now => {
  try {
    const db = await open();
    if (!(await meta(db, 'version'))) {
      return null;
    }
    const rows = await all(db, `SELECT ${ROUTE_COLUMNS} FROM tt_routes r ${ROUTE_JOINS}`);
    return asPage(orderByDeparture(rows.map(routeCard), now, card => card.start_time));
  } catch (e) {
    log.warn('[caught]', e);
    return null;
  }
};

/** A route's stops in order, as getRouteStops returns them. Null when unknown here. */
export const routeStops = async routeId => {
  try {
    const db = await open();
    const rows = await all(
      db,
      `SELECT t.route_id, t.serial_no, t.site_id, t.arr_time, t.dept_time, t.distance, s.name, s.mr_name,
              s.lat, s.lng, s.approx
         FROM tt_stops t LEFT JOIN tt_sites s ON s.id = t.site_id
        WHERE t.route_id = ? ORDER BY t.serial_no`,
      [routeId],
    );
    return rows.length ? rows.map(stopRow) : null;
  } catch (e) {
    log.warn('[caught]', e);
    return null;
  }
};

/**
 * Bus stops whose English or Marathi name has a word starting with `term`,
 * for the stop picker. Null when the phone has no timetable.
 */
export const searchStops = async (term, limit = 50) => {
  try {
    const db = await open();
    if (!(await meta(db, 'version'))) {
      return null;
    }
    const q = String(term || '').trim().replace(/[%_]/g, '');
    const rows = q
      ? await all(
          db,
          `SELECT id, name, mr_name FROM tt_sites
            WHERE name LIKE ? OR name LIKE ? OR mr_name LIKE ? OR mr_name LIKE ?
            ORDER BY (name LIKE ?) DESC, name LIMIT ?`,
          [`${q}%`, `% ${q}%`, `${q}%`, `% ${q}%`, `${q}%`, limit],
        )
      : await all(db, 'SELECT id, name, mr_name FROM tt_sites ORDER BY name LIMIT ?', [limit]);
    return rows;
  } catch (e) {
    log.warn('[caught]', e);
    return null;
  }
};
