/**
 * Stop alert (TK-34): the service that runs an alert
 * (src/Services/stopAlert/service.js), against stand-ins for notifee, the
 * permissions, AppState, GPS and storage.
 *
 * The Jan 2027 QA found 3.1.0 (68) in a crash loop: an alert for a stop with
 * no position started a location foreground service without location
 * allowed, which Android 14+ answers by stopping the app, and every launch
 * started it again. These tests hold the rules that end that: no location
 * service without precise location and the app on screen; timetable alerts
 * are set ahead as alarms; an alert saved by 3.1.0 resumes without one.
 */

const Types = {
  ...require('@notifee/react-native/dist/types/Notification'),
  ...require('@notifee/react-native/dist/types/NotificationAndroid'),
  ...require('@notifee/react-native/dist/types/Trigger'),
};

const KEY = 'stopAlert.active';
const EARLY = 'stop-alert-early';
const FINAL = 'stop-alert-final';
const PLAIN = 'stop-alert-plain';
const ONGOING = 'stop-alert';
const RING = 'stop-alert-ring';

// The phone's clock on 2 Jan 2027 (or `day`).
const clock = (h, m, day = 2) => new Date(2027, 0, day, h, m).getTime();
const MIN = 60 * 1000;

// A straight road north: 0.009° of latitude is about 1 km.
const north = km => ({lat: 16 + km * 0.009, lng: 73.6});
const stop = (serial, km, {arr = null, dept = null, noPosition = false} = {}) => ({
  serial_no: serial,
  site_id: 100 + serial,
  distance: km,
  arr_time: arr,
  dept_time: dept,
  site: {name: `Stop ${serial}`, mr_name: null, position: noPosition ? null : north(km)},
});

// Leaves at 5:30, due at Katta (index 3) at 6:05.
const busStops = ({kattaPosition = false} = {}) => [
  stop(1, 0, {dept: '05:30:00'}),
  stop(2, 8, {dept: '05:45:00'}),
  stop(3, 14, {dept: '05:58:00'}),
  stop(4, 18, {arr: '06:05:00', noPosition: !kattaPosition}),
  stop(5, 25, {arr: '06:20:00'}),
];
const KATTA = 3;
const route = {id: 7, name: 'Kudal - Malvan', start_time: '05:30:00'};
// A route timed from midnight: its times are lengths of road.
const untimedStops = () => [
  stop(1, 0, {dept: '00:00:00'}),
  stop(2, 8, {dept: '00:20:00'}),
  stop(3, 18, {arr: '00:45:00'}),
];
const untimedRoute = {id: 8, name: 'Untimed', start_time: null};

let env;

/**
 * A fresh service with its stand-ins. `fine`: precise location allowed;
 * `askFine`: allowed when asked; `alarm`: Alarms & reminders (1 on, 0 off);
 * `appState`: AppState's state now.
 */
const load = ({os = 'android', fine = false, askFine = true, alarm = 1, appState = 'active', saved = null} = {}) => {
  jest.resetModules();
  const state = {
    fine,
    askFine,
    alarm,
    shown: new Map(),
    triggers: new Map(),
    serviceOn: false,
    tasks: 0,
    runner: null,
    background: null,
    appListeners: new Set(),
    store: new Map(saved ? [[KEY, JSON.stringify(saved)]] : []),
    position: null,
    langChange: null,
    settingsTurnOn: false,
  };
  const appEvent = next => {
    rn.AppState.currentState = next;
    [...state.appListeners].forEach(fn => fn(next));
  };
  // notifee's own checks, run on what the app hands it (they read Platform from the mock below).
  // Both platforms' parts, whichever this test runs as: each must pass where it runs.
  const check = {
    notification: n => {
      require('@notifee/react-native/dist/validators/validateNotification').default(n);
      if (n.android) {
        require('@notifee/react-native/dist/validators/validateAndroidNotification').default(n.android);
      }
      if (n.ios) {
        require('@notifee/react-native/dist/validators/validateIOSNotification').default(n.ios);
      }
    },
    trigger: tr => require('@notifee/react-native/dist/validators/validateTrigger').default(tr),
  };
  const notifee = {
    // Like notifee: content it refuses throws at once, not as a rejection.
    displayNotification: jest.fn(n => {
      check.notification(n);
      const a = n.android || {};
      state.shown.set(n.id, n);
      // The first service post starts the service's task, as notifee does.
      if (a.asForegroundService && !state.serviceOn) {
        state.serviceOn = true;
        state.tasks += 1;
        Promise.resolve(state.runner?.(n)).then(() => {
          state.serviceOn = false;
          state.shown.delete(ONGOING);
        });
      }
      return Promise.resolve();
    }),
    createTriggerNotification: jest.fn((n, trigger) => {
      check.notification(n);
      check.trigger(trigger);
      state.triggers.set(n.id, {n, trigger});
      return Promise.resolve(n.id);
    }),
    getTriggerNotificationIds: jest.fn(() => Promise.resolve([...state.triggers.keys()])),
    cancelNotification: jest.fn(id => {
      state.shown.delete(id);
      state.triggers.delete(id);
      return Promise.resolve();
    }),
    cancelDisplayedNotification: jest.fn(id => {
      state.shown.delete(id);
      return Promise.resolve();
    }),
    cancelTriggerNotifications: jest.fn(ids => {
      (ids || [...state.triggers.keys()]).forEach(id => state.triggers.delete(id));
      return Promise.resolve();
    }),
    stopForegroundService: jest.fn(() => {
      state.serviceOn = false;
      return Promise.resolve();
    }),
    getNotificationSettings: jest.fn(() =>
      Promise.resolve({authorizationStatus: 1, android: {alarm: state.alarm}}),
    ),
    // The traveller leaves for the setting and comes back (turning it on, or not).
    openAlarmPermissionSettings: jest.fn(() => {
      setTimeout(() => {
        appEvent('background');
        if (state.settingsTurnOn) {
          state.alarm = 1;
        }
        appEvent('active');
      }, 500);
      return Promise.resolve();
    }),
    requestPermission: jest.fn(() => Promise.resolve({authorizationStatus: 1})),
    createChannel: jest.fn(() => Promise.resolve('id')),
    deleteChannel: jest.fn(() => Promise.resolve()),
    setNotificationCategories: jest.fn(() => Promise.resolve()),
    registerForegroundService: jest.fn(fn => {
      state.runner = fn;
    }),
    onBackgroundEvent: jest.fn(fn => {
      state.background = fn;
    }),
    onForegroundEvent: jest.fn(),
  };
  const rn = {
    Platform: {OS: os, Version: 34, select: o => o[os] ?? o.default},
    PermissionsAndroid: {
      PERMISSIONS: {ACCESS_FINE_LOCATION: 'fine', ACCESS_COARSE_LOCATION: 'coarse', POST_NOTIFICATIONS: 'post'},
      RESULTS: {GRANTED: 'granted', DENIED: 'denied', NEVER_ASK_AGAIN: 'never_ask_again'},
      check: jest.fn(p => Promise.resolve(p === 'fine' && state.fine)),
      request: jest.fn(() => Promise.resolve('granted')),
      requestMultiple: jest.fn(() => {
        state.fine = state.askFine;
        return Promise.resolve({fine: state.askFine ? 'granted' : 'denied', coarse: 'granted'});
      }),
    },
    AppState: {
      currentState: appState,
      addEventListener: jest.fn((type, fn) => {
        state.appListeners.add(fn);
        return {remove: () => state.appListeners.delete(fn)};
      }),
    },
  };
  const geolocation = {
    getCurrentPosition: jest.fn((ok, fail) => {
      if (state.position) {
        ok({coords: {latitude: state.position.lat, longitude: state.position.lng, accuracy: 10, speed: 8}});
      } else {
        fail(new Error('no fix'));
      }
    }),
  };
  const storage = {
    getItem: jest.fn(k => Promise.resolve(state.store.has(k) ? state.store.get(k) : null)),
    setItem: jest.fn((k, v) => {
      state.store.set(k, v);
      return Promise.resolve();
    }),
    removeItem: jest.fn(k => {
      state.store.delete(k);
      return Promise.resolve();
    }),
  };
  jest.doMock('@notifee/react-native', () => ({__esModule: true, ...Types, default: notifee}));
  jest.doMock('react-native', () => rn);
  jest.doMock('@react-native-community/geolocation', () => geolocation);
  jest.doMock('@react-native-async-storage/async-storage', () => ({__esModule: true, default: storage}));
  jest.doMock('../src/localization/i18n', () => ({
    __esModule: true,
    default: {
      language: 'en',
      t: (key, v) => (v && Object.keys(v).length ? `${key} ${JSON.stringify(v)}` : key),
      on: jest.fn((event, fn) => {
        state.langChange = fn;
      }),
    },
  }));
  jest.doMock('../src/Services/Logger', () => ({createLogger: () => ({warn: jest.fn(), info: jest.fn()})}));
  const service = require('../src/Services/stopAlert/service');
  service.registerStopAlertService();
  env = {service, notifee, rn, geolocation, storage, state, appEvent};
  return env;
};

// Lets pending promises, and timers due by now, run.
const settle = async () => {
  for (let i = 0; i < 20; i += 1) {
    await jest.advanceTimersByTimeAsync(0);
  }
};
const servicePosts = () =>
  env.notifee.displayNotification.mock.calls.filter(([n]) => n.android?.asForegroundService);
const postsOf = id => env.notifee.displayNotification.mock.calls.filter(([n]) => n.id === id).map(([n]) => n);
const savedRide = () => JSON.parse(env.state.store.get(KEY) || 'null');

// What 3.1.0 (68) saved for the crash-loop alert: Katta, no position, set at 11:26 PM.
const oldKatta = ({kattaPosition = false, mode = 'time'} = {}) => {
  const stops = busStops({kattaPosition});
  const startedAt = clock(23, 26, 1);
  return {
    routeId: 7,
    routeName: 'Kudal - Malvan',
    route,
    stops,
    destIndex: KATTA,
    ride: {
      destIndex: KATTA,
      siteId: 104,
      serialNo: 4,
      state: 'watching',
      startedAt,
      nearestKm: null,
      cameNear: false,
      wrongWaySent: false,
      last: null,
    },
    mode,
    startedAt,
    timeSent: {},
    ...(mode === 'time' ? {schedule: {early: clock(5, 53), final: clock(6, 1), arrival: clock(6, 5)}} : {}),
    text: {title: 'Going to Stop 4', body: 'By the timetable: due at 6:05 AM'},
  };
};

beforeEach(() => {
  jest.useFakeTimers({now: clock(5, 40)});
});

afterEach(async () => {
  await env?.service.stopStopAlert().catch(() => {});
  jest.useRealTimers();
  env = null;
});

describe('an alert by the timetable (the stop has no position)', () => {
  it('never starts a location service: a plain notification and warnings set ahead', async () => {
    const {service, notifee, rn} = load();
    const out = await service.startStopAlert({route, stops: busStops(), destIndex: KATTA});
    expect(out).toEqual({result: 'time', ringAt: clock(5, 53)});
    expect(servicePosts()).toHaveLength(0);
    expect(rn.PermissionsAndroid.requestMultiple).not.toHaveBeenCalled();
    const [plain] = postsOf(PLAIN);
    expect(plain.android.asForegroundService).toBe(false);
    expect(plain.android.foregroundServiceTypes).toBeUndefined();
    // Gone by itself at 6:20, once the bus is due and gone, even if the app isn't running.
    expect(plain.android.timeoutAfter).toBe(40 * MIN);
    const sets = notifee.createTriggerNotification.mock.calls.map(([n, tr]) => [n.id, tr.timestamp, tr.alarmManager.type]);
    expect(sets).toEqual([
      [EARLY, clock(5, 53), Types.AlarmType.SET_ALARM_CLOCK],
      [FINAL, clock(6, 1), Types.AlarmType.SET_ALARM_CLOCK],
    ]);
    const final = env.state.triggers.get(FINAL).n;
    expect(final.android.loopSound).toBe(true);
    expect(final.android.asForegroundService).toBeUndefined();
    expect(final.ios.sound).toBe('default');
    expect(savedRide()).toMatchObject({v: 2, gps: false, service: false, mode: 'time', armed: true});
  });

  it('rings at once what is already due and sets ahead only what is still to come', async () => {
    jest.setSystemTime(clock(5, 58));
    const {service, notifee} = load();
    await expect(service.startStopAlert({route, stops: busStops(), destIndex: KATTA})).resolves.toEqual({
      result: 'time',
      ringAt: clock(6, 1),
    });
    expect(postsOf(EARLY)).toHaveLength(1);
    expect(notifee.createTriggerNotification.mock.calls.map(([n]) => n.id)).toEqual([FINAL]);
  });

  it('rings the last warning at once when set 3 minutes before the bus is due', async () => {
    jest.setSystemTime(clock(6, 2));
    const {service, notifee} = load();
    await expect(service.startStopAlert({route, stops: busStops(), destIndex: KATTA})).resolves.toEqual({
      result: 'time',
      ringAt: null,
    });
    expect(postsOf(EARLY)).toHaveLength(0);
    const [final] = postsOf(FINAL);
    expect(final.android.loopSound).toBe(true);
    expect(final.android.timeoutAfter).toBe(10 * MIN);
    expect(notifee.createTriggerNotification).not.toHaveBeenCalled();
  });

  it('says why not, before asking anything: no timetable, or the bus already gone', async () => {
    const {service, notifee, rn} = load();
    await expect(service.startStopAlert({route: untimedRoute, stops: untimedStops().map(s => ({...s, site: {...s.site, position: null}})), destIndex: 2})).resolves.toEqual({result: 'no_time'});
    jest.setSystemTime(clock(6, 30));
    await expect(service.startStopAlert({route, stops: busStops(), destIndex: KATTA})).resolves.toEqual({
      result: 'time_gone',
    });
    expect(notifee.getNotificationSettings).not.toHaveBeenCalled();
    expect(rn.PermissionsAndroid.request).not.toHaveBeenCalled();
    expect(service.getStopAlert()).toBeNull();
  });

  it('works for an alert set the night before, until the bus is due, not 4 hours', async () => {
    jest.setSystemTime(clock(23, 26, 1));
    const {service} = load();
    await service.startStopAlert({route, stops: busStops(), destIndex: KATTA});
    await jest.advanceTimersByTimeAsync(4 * 60 * MIN + 10 * MIN); // 3:36 AM
    expect(service.getStopAlert()).not.toBeNull();
    expect([...env.state.triggers.keys()]).toEqual([EARLY, FINAL]);
    jest.setSystemTime(clock(6, 21));
    await jest.advanceTimersByTimeAsync(30000);
    expect(service.getStopAlert()).toBeNull();
    expect(env.state.store.has(KEY)).toBe(false);
  });

  it('rings from the app a warning set ahead that is still waiting a minute after its time', async () => {
    const {service} = load();
    await service.startStopAlert({route, stops: busStops(), destIndex: KATTA});
    // Nothing fires the alarm here, as on a phone that dropped it.
    await jest.advanceTimersByTimeAsync(14 * MIN + 30000); // 5:54:30
    expect(postsOf(EARLY)).toHaveLength(1);
    expect(env.state.triggers.has(EARLY)).toBe(false);
    expect(env.state.triggers.has(FINAL)).toBe(true);
  });

  it('does not ring again a warning Android already rang', async () => {
    const {service} = load();
    await service.startStopAlert({route, stops: busStops(), destIndex: KATTA});
    await jest.advanceTimersByTimeAsync(13 * MIN); // 5:53: Android rings it
    env.state.triggers.delete(EARLY);
    await env.state.background({type: Types.EventType.DELIVERED, detail: {notification: {id: EARLY}}});
    await jest.advanceTimersByTimeAsync(3 * MIN);
    expect(postsOf(EARLY)).toHaveLength(0);
    expect(service.getStopAlert().timeSent.early).toBe(true);
  });
});

describe('Alarms & reminders (Android 12+)', () => {
  it('opens the setting and carries straight on once it is turned on', async () => {
    const {service, notifee} = load({alarm: 0});
    env.state.settingsTurnOn = true;
    const started = service.startStopAlert({route, stops: busStops(), destIndex: KATTA});
    await jest.advanceTimersByTimeAsync(1000);
    await expect(started).resolves.toMatchObject({result: 'time'});
    expect(notifee.openAlarmPermissionSettings).toHaveBeenCalledTimes(1);
    expect(env.state.triggers.size).toBe(2);
  });

  it("says so and starts nothing when it isn't turned on", async () => {
    const {service, notifee} = load({alarm: 0});
    const started = service.startStopAlert({route, stops: busStops(), destIndex: KATTA});
    await jest.advanceTimersByTimeAsync(1000);
    await expect(started).resolves.toEqual({result: 'no_alarms'});
    expect(notifee.createTriggerNotification).not.toHaveBeenCalled();
    expect(service.getStopAlert()).toBeNull();
    expect(env.state.store.has(KEY)).toBe(false);
  });
});

describe('an alert by GPS (the stop has a position)', () => {
  it('starts the location service once, with precise location asked for with approximate', async () => {
    const {service, rn, geolocation} = load({askFine: true});
    const out = await service.startStopAlert({route, stops: busStops({kattaPosition: true}), destIndex: KATTA});
    expect(out).toEqual({result: 'started', ringAt: null});
    expect(rn.PermissionsAndroid.requestMultiple).toHaveBeenCalledWith(['fine', 'coarse']);
    expect(servicePosts().length).toBeGreaterThanOrEqual(1);
    expect(servicePosts()[0][0].android.foregroundServiceTypes).toEqual([
      Types.AndroidForegroundServiceType.FOREGROUND_SERVICE_TYPE_LOCATION,
    ]);
    expect(env.state.tasks).toBe(1);
    await settle();
    const reads = geolocation.getCurrentPosition.mock.calls.length;
    expect(reads).toBe(1);
    // The service's task asking again mid-turn doesn't start a second loop.
    env.state.runner();
    env.state.runner();
    await settle();
    expect(geolocation.getCurrentPosition.mock.calls.length).toBe(reads);
    await jest.advanceTimersByTimeAsync(15000);
    expect(geolocation.getCurrentPosition.mock.calls.length).toBe(reads + 1);
  });

  it('goes by the timetable when location is refused on a timed route', async () => {
    const {service} = load({askFine: false});
    const out = await service.startStopAlert({route, stops: busStops({kattaPosition: true}), destIndex: KATTA});
    expect(out).toEqual({result: 'time_no_location', ringAt: clock(5, 53)});
    expect(servicePosts()).toHaveLength(0);
    expect(env.state.triggers.size).toBe(2);
  });

  it('refuses when location is refused and there is no timetable to go by', async () => {
    const {service} = load({askFine: false});
    const out = await service.startStopAlert({route: untimedRoute, stops: untimedStops(), destIndex: 2});
    expect(out).toEqual({result: 'no_location'});
    expect(servicePosts()).toHaveLength(0);
    expect(service.getStopAlert()).toBeNull();
  });

  it('leaves a GPS "You\'ve reached" ring showing when the alert ends at the stop', async () => {
    const {service, notifee} = load({askFine: true});
    env.state.position = north(17.95);
    await service.startStopAlert({route, stops: busStops({kattaPosition: true}), destIndex: KATTA});
    await settle();
    expect(service.getStopAlert()).toBeNull();
    expect(env.state.shown.has(RING)).toBe(true);
    // Taken away only before it was shown (the start clears what an older alert left).
    const order = (fn, id) =>
      fn.mock.calls.map(([a], i) => ((a?.id ?? a) === id ? fn.mock.invocationCallOrder[i] : 0));
    const lastShown = Math.max(...order(notifee.displayNotification, RING));
    expect(Math.max(0, ...order(notifee.cancelNotification, RING))).toBeLessThan(lastShown);
    expect(notifee.stopForegroundService).toHaveBeenCalled();
    expect(env.state.store.has(KEY)).toBe(false);
  });

  it('on an iPhone goes by the timetable, with the ring sound', async () => {
    const {service, rn} = load({os: 'ios'});
    const out = await service.startStopAlert({route, stops: busStops({kattaPosition: true}), destIndex: KATTA});
    expect(out).toEqual({result: 'time', ringAt: clock(5, 53)});
    expect(rn.PermissionsAndroid.requestMultiple).not.toHaveBeenCalled();
    expect(servicePosts()).toHaveLength(0);
    expect(env.state.triggers.get(EARLY).n.ios.sound).toBe('default');
  });
});

describe('starting again at start-up', () => {
  it('resumes the 3.1.0 crash-loop alert with no location service', async () => {
    jest.setSystemTime(clock(1, 0));
    const {service} = load({saved: oldKatta()});
    await service.resumeStopAlert();
    expect(servicePosts()).toHaveLength(0);
    expect(postsOf(PLAIN)).toHaveLength(1);
    expect([...env.state.triggers.entries()].map(([id, {trigger}]) => [id, trigger.timestamp])).toEqual([
      [EARLY, clock(5, 53)],
      [FINAL, clock(6, 1)],
    ]);
    expect(savedRide()).toMatchObject({v: 2, gps: false, service: false});
  });

  it('resumes a 3.1.0 GPS alert without location by the timetable, never a location service', async () => {
    jest.setSystemTime(clock(1, 0));
    const {service} = load({saved: oldKatta({kattaPosition: true, mode: 'gps'}), fine: false});
    await service.resumeStopAlert();
    expect(servicePosts()).toHaveLength(0);
    expect(service.getStopAlert()).toMatchObject({mode: 'time', service: false});
    expect(env.state.triggers.size).toBe(2);
  });

  it('starts the location service again with precise location and the app on screen', async () => {
    jest.setSystemTime(clock(1, 0));
    const {service} = load({saved: oldKatta({kattaPosition: true, mode: 'gps'}), fine: true});
    await service.resumeStopAlert();
    expect(servicePosts().length).toBeGreaterThanOrEqual(1);
    expect(env.state.tasks).toBe(1);
    expect(service.getStopAlert()).toMatchObject({mode: 'gps', service: true});
  });

  it('waits for the app on screen before starting a location service, going by the timetable meanwhile', async () => {
    jest.setSystemTime(clock(1, 0));
    const {service, appEvent} = load({saved: oldKatta({kattaPosition: true, mode: 'gps'}), fine: true, appState: 'background'});
    const resumed = service.resumeStopAlert();
    await jest.advanceTimersByTimeAsync(2500);
    await resumed;
    expect(servicePosts()).toHaveLength(0);
    expect(service.getStopAlert()).toMatchObject({mode: 'time', service: false});
    expect(env.state.triggers.size).toBe(2);
    appEvent('active');
    await settle();
    expect(env.state.tasks).toBe(1);
    expect(service.getStopAlert()).toMatchObject({mode: 'gps', service: true});
    // Back on GPS: the timetable's warnings set ahead are dropped.
    expect(env.state.triggers.size).toBe(0);
  });

  it('leaves nothing set ahead when the app comes on screen while the warnings are being set', async () => {
    jest.setSystemTime(clock(1, 0));
    const {service, appEvent, notifee} = load({saved: oldKatta({kattaPosition: true, mode: 'gps'}), fine: true, appState: 'background'});
    const quick = notifee.createTriggerNotification.getMockImplementation();
    notifee.createTriggerNotification.mockImplementation(
      (n, tr) => new Promise(done => setTimeout(() => done(quick(n, tr)), 100)),
    );
    const resumed = service.resumeStopAlert();
    await jest.advanceTimersByTimeAsync(2050); // gave up waiting: the warnings are being set ahead
    expect(notifee.createTriggerNotification).toHaveBeenCalledTimes(1);
    appEvent('active');
    await jest.advanceTimersByTimeAsync(1000);
    await resumed;
    expect(service.getStopAlert()).toMatchObject({mode: 'gps', service: true});
    expect(env.state.triggers.size).toBe(0);
  });

  it('drops an alert that is over, and its warnings', async () => {
    jest.setSystemTime(clock(6, 30));
    const {service, notifee} = load({saved: oldKatta()});
    env.state.triggers.set(FINAL, {n: {id: FINAL}, trigger: {timestamp: clock(6, 1)}});
    await service.resumeStopAlert();
    expect(service.getStopAlert()).toBeNull();
    expect(env.state.store.has(KEY)).toBe(false);
    expect(env.state.triggers.size).toBe(0);
    expect(notifee.displayNotification).not.toHaveBeenCalled();
  });

  it('takes away warnings left over when no alert is saved', async () => {
    const {service, notifee} = load();
    await service.resumeStopAlert();
    const cancelled = notifee.cancelNotification.mock.calls.map(([id]) => id);
    expect(cancelled).toEqual(expect.arrayContaining([EARLY, FINAL, PLAIN]));
  });
});

describe('notification events', () => {
  it('takes away a warning that rings after its alert ended (set again after a restart)', async () => {
    const {notifee} = load();
    await env.state.background({type: Types.EventType.DELIVERED, detail: {notification: {id: FINAL}}});
    expect(notifee.cancelNotification).toHaveBeenCalledWith(FINAL);
  });

  it('ends the alert from "Stop alert" on a notification', async () => {
    const {service} = load();
    await service.startStopAlert({route, stops: busStops(), destIndex: KATTA});
    await env.state.background({type: Types.EventType.ACTION_PRESS, detail: {pressAction: {id: 'stop-alert-stop'}}});
    expect(service.getStopAlert()).toBeNull();
    expect(env.state.triggers.size).toBe(0);
    expect(env.state.shown.has(PLAIN)).toBe(false);
  });

  it('puts the ongoing notification back when it is swiped away while the alert runs', async () => {
    const {service} = load();
    await service.startStopAlert({route, stops: busStops(), destIndex: KATTA});
    env.state.shown.delete(PLAIN);
    await env.state.background({type: Types.EventType.DISMISSED, detail: {notification: {id: PLAIN}}});
    expect(env.state.shown.has(PLAIN)).toBe(true);
  });

  it('sets the warnings ahead again in a new language', async () => {
    const {service, notifee} = load();
    await service.startStopAlert({route, stops: busStops(), destIndex: KATTA});
    notifee.createTriggerNotification.mockClear();
    env.state.langChange();
    await settle();
    expect(notifee.createTriggerNotification.mock.calls.map(([n]) => n.id)).toEqual([EARLY, FINAL]);
  });
});

describe('one alert at a time', () => {
  it('starting another stops the first, and only one loop runs', async () => {
    const {service, storage} = load();
    // Both by the timetable, so each turns every 30 s.
    const stops = busStops().map((s, i) => (i === 4 ? {...s, site: {...s.site, position: null}} : s));
    await service.startStopAlert({route, stops, destIndex: KATTA});
    await service.startStopAlert({route, stops, destIndex: 4});
    expect(service.getStopAlert().destIndex).toBe(4);
    await settle();
    storage.setItem.mockClear();
    await jest.advanceTimersByTimeAsync(10 * 30000);
    // A turn every 30 s, each saving once: two loops would save twice as often.
    expect(storage.setItem.mock.calls.length).toBeGreaterThanOrEqual(9);
    expect(storage.setItem.mock.calls.length).toBeLessThanOrEqual(11);
    expect(savedRide().destIndex).toBe(4);
  });
});

// Seen on a Redmi Pad 2 Pro (Android 16, Jan 2027): two of the app's notifications
// at one priority are put in one group, and moving the final warning into it
// silences its looping ring two seconds in.
describe('warnings Android could group with another notification', () => {
  it('puts the ongoing notification on a low-priority channel of its own, and drops the old ones', async () => {
    const {service, notifee} = load();
    await service.startStopAlert({route, stops: busStops(), destIndex: KATTA});
    const channels = Object.fromEntries(notifee.createChannel.mock.calls.map(([c]) => [c.id, c.importance]));
    expect(channels['stop-alert-status']).toBe(Types.AndroidImportance.LOW);
    expect(channels['stop-alert-ring']).toBe(Types.AndroidImportance.HIGH);
    expect(channels['stop-alert-live']).toBeUndefined();
    expect(notifee.deleteChannel.mock.calls.map(([id]) => id)).toEqual(
      expect.arrayContaining(['stop-alert-live', 'stop-alert-ongoing']),
    );
    expect(postsOf(PLAIN)[0].android.channelId).toBe('stop-alert-status');
    expect(env.state.triggers.get(FINAL).n.android.channelId).toBe('stop-alert-ring');
  });

  it('takes the early warning away 30 seconds before the final one rings', async () => {
    const {service} = load();
    await service.startStopAlert({route, stops: busStops(), destIndex: KATTA});
    const early = env.state.triggers.get(EARLY).n;
    // Rings at 5:53, the final one at 6:01.
    expect(early.android.timeoutAfter).toBe(8 * MIN - 30000);
    expect(early.body).toContain('"mins":12');
  });

  it('says the minutes really left when the app rings the early warning late', async () => {
    jest.setSystemTime(clock(5, 58));
    const {service} = load();
    await service.startStopAlert({route, stops: busStops(), destIndex: KATTA});
    const [early] = postsOf(EARLY);
    expect(early.body).toContain('"mins":7');
    expect(early.android.timeoutAfter).toBe(3 * MIN - 30000);
  });
});

describe('without Alarms & reminders (a ride from before it was asked for)', () => {
  const kinds = () =>
    Object.fromEntries([...env.state.triggers.entries()].map(([id, {trigger}]) => [id, trigger.alarmManager.type]));

  it('sets ahead only the final warning; the app rings the early one on time', async () => {
    const {service} = load({saved: oldKatta(), alarm: 0});
    await service.resumeStopAlert();
    // Android would ring the two together, as one short chime.
    expect(kinds()).toEqual({[FINAL]: Types.AlarmType.SET_AND_ALLOW_WHILE_IDLE});
    expect(service.getStopAlert()).toMatchObject({exact: false, ahead: {early: false, final: true}});
    // Says the first warning needs the app open (nothing keeps it running), the last may be late.
    expect(postsOf(PLAIN).pop().body).toContain('BY_TIMETABLE_APP_EARLY');
    await jest.advanceTimersByTimeAsync(13 * MIN + 10000); // 5:53:10
    const [early] = postsOf(EARLY);
    expect(early.body).toContain('"mins":12');
    expect(service.getStopAlert().timeSent.early).toBe(true);
    expect(env.state.triggers.has(FINAL)).toBe(true);
    expect(postsOf(PLAIN).pop().body).toContain('BY_TIMETABLE_LATE');
  });

  it("names the final warning's time when the early one isn't given to the phone", async () => {
    // A GPS stop with the app in the background: no location service, so by the timetable.
    const {service} = load({askFine: true, alarm: 0, appState: 'background'});
    const started = service.startStopAlert({route, stops: busStops({kattaPosition: true}), destIndex: KATTA});
    await jest.advanceTimersByTimeAsync(3000);
    await expect(started).resolves.toEqual({result: 'time', ringAt: clock(6, 1)});
    expect([...env.state.triggers.keys()]).toEqual([FINAL]);
  });

  it("doesn't ring the early warning with the final one about to ring", async () => {
    const {service} = load({saved: oldKatta(), alarm: 0});
    await service.resumeStopAlert();
    // Not running at 5:53; running again at 6:00:30, half a minute before the final one.
    jest.setSystemTime(clock(6, 0));
    await jest.advanceTimersByTimeAsync(30000);
    expect(postsOf(EARLY)).toHaveLength(0);
    expect(service.getStopAlert().timeSent.early).toBe(true);
    expect(env.state.triggers.has(FINAL)).toBe(true);
  });

  it('sets both ahead on time once Alarms & reminders is turned on mid-ride', async () => {
    const {service} = load({saved: oldKatta(), alarm: 0});
    await service.resumeStopAlert();
    env.state.alarm = 1;
    await jest.advanceTimersByTimeAsync(30000);
    expect(kinds()).toEqual({[EARLY]: Types.AlarmType.SET_ALARM_CLOCK, [FINAL]: Types.AlarmType.SET_ALARM_CLOCK});
    expect(service.getStopAlert()).toMatchObject({exact: true, ahead: {early: true, final: true}});
    expect(postsOf(PLAIN).pop().body).not.toContain('LATE');
  });
});

describe('a late bus, on a ride GPS follows', () => {
  // GPS finds nothing for 5 minutes: the ride goes by the timetable (bus due at 6:05).
  const lostGps = async () => {
    const {service} = load({askFine: true});
    await service.startStopAlert({route, stops: busStops({kattaPosition: true}), destIndex: KATTA});
    await jest.advanceTimersByTimeAsync(6 * MIN);
    expect(service.getStopAlert()).toMatchObject({mode: 'time', service: true});
    expect(env.state.triggers.size).toBe(2);
    return service;
  };

  it('keeps waiting for GPS once the timetable is over, and follows it when it is back', async () => {
    const service = await lostGps();
    jest.setSystemTime(clock(6, 21));
    await jest.advanceTimersByTimeAsync(30000);
    expect(service.getStopAlert()).toMatchObject({mode: 'time', schedule: null});
    expect(env.state.triggers.size).toBe(0);
    env.state.position = north(12);
    await jest.advanceTimersByTimeAsync(30000);
    expect(service.getStopAlert()).toMatchObject({mode: 'gps'});
  });

  it('warns by GPS as the late bus comes near, though the timetable rang both', async () => {
    const service = await lostGps();
    jest.setSystemTime(clock(6, 2));
    await jest.advanceTimersByTimeAsync(30000);
    expect(service.getStopAlert().timeSent).toMatchObject({early: true, final: true});
    jest.setSystemTime(clock(6, 21));
    await jest.advanceTimersByTimeAsync(30000);
    env.state.position = north(12);
    await jest.advanceTimersByTimeAsync(30000);
    expect(service.getStopAlert()).toMatchObject({mode: 'gps'});
    const rings = postsOf(RING).length;
    env.state.position = north(14); // two stops before
    await jest.advanceTimersByTimeAsync(30000);
    expect(postsOf(RING).length).toBe(rings + 1);
    env.state.position = north(17.6); // just before it
    await jest.advanceTimersByTimeAsync(30000);
    expect(postsOf(RING).pop().android.loopSound).toBe(true);
  });

  it('ends with the timetable when location was taken away', async () => {
    const service = await lostGps();
    env.state.fine = false;
    jest.setSystemTime(clock(6, 21));
    await jest.advanceTimersByTimeAsync(30000);
    expect(service.getStopAlert()).toBeNull();
    expect(env.state.store.has(KEY)).toBe(false);
  });
});

describe('a Stop that comes in the middle of something', () => {
  it('stays stopped when it comes while the saved alert is being read at start-up', async () => {
    jest.setSystemTime(clock(1, 0));
    const {service, storage} = load({saved: oldKatta()});
    let release;
    storage.getItem.mockImplementationOnce(k => {
      const v = env.state.store.get(k) ?? null;
      return new Promise(r => {
        release = () => r(v);
      });
    });
    const resumed = service.resumeStopAlert();
    await settle();
    // "Stop alert" on the notification left from before the restart.
    await service.stopStopAlert();
    release();
    await resumed;
    await settle();
    expect(service.getStopAlert()).toBeNull();
    expect(env.state.triggers.size).toBe(0);
    expect(env.state.shown.has(PLAIN)).toBe(false);
  });

  it('leaves nothing set ahead when it comes while the warnings are being set', async () => {
    const {service, notifee} = load();
    await service.startStopAlert({route, stops: busStops(), destIndex: KATTA});
    let release;
    notifee.createTriggerNotification.mockImplementationOnce(
      (n, trigger) =>
        new Promise(r => {
          release = () => {
            env.state.triggers.set(n.id, {n, trigger});
            r(n.id);
          };
        }),
    );
    env.state.langChange(); // sets them ahead again, in the new language
    await settle();
    expect(release).toBeDefined();
    await service.stopStopAlert();
    release();
    await settle();
    expect(env.state.triggers.size).toBe(0);
  });

  it('asks the timetable again after the settings page: the bus may be gone by then', async () => {
    jest.setSystemTime(clock(6, 4) + 50000); // 6:04:50, the bus due at 6:05
    const {service, notifee, appEvent} = load({alarm: 0});
    notifee.openAlarmPermissionSettings.mockImplementationOnce(() => {
      setTimeout(() => {
        appEvent('background');
        jest.setSystemTime(clock(6, 6)); // a minute and more at the setting
        env.state.alarm = 1;
        appEvent('active');
      }, 500);
      return Promise.resolve();
    });
    const started = service.startStopAlert({route, stops: busStops(), destIndex: KATTA});
    await jest.advanceTimersByTimeAsync(1000);
    await expect(started).resolves.toEqual({result: 'time_gone'});
    expect(service.getStopAlert()).toBeNull();
    expect(env.state.triggers.size).toBe(0);
  });
});

describe('a new language', () => {
  it('tells the screens, so the home card changes too', async () => {
    const {service} = load();
    await service.startStopAlert({route, stops: busStops(), destIndex: KATTA});
    await settle(); // the start's first turn, which tells them too
    const seen = jest.fn();
    service.subscribe(seen);
    env.state.langChange();
    await settle();
    expect(seen).toHaveBeenCalled();
  });
});

describe('what the notifications show and keep (the device test, Jan 2027)', () => {
  it('keeps the ride notification when it is tapped, and shows its text in full', async () => {
    const {service} = load();
    await service.startStopAlert({route, stops: busStops(), destIndex: KATTA});
    const [plain] = postsOf(PLAIN);
    expect(plain.android.autoCancel).toBe(false);
    expect(plain.android.style.type).toBe(Types.AndroidStyle.BIGTEXT);
    // Android reads it as HTML: a '\n' would run the stops together on one line.
    const rows = plain.android.style.text.split('<br>');
    expect(plain.android.style.text).not.toContain('\n');
    expect(rows[0]).toBe(plain.body);
    expect(rows.length).toBeGreaterThan(1);
    const final = env.state.triggers.get(FINAL).n;
    expect(final.android.style).toEqual({type: Types.AndroidStyle.BIGTEXT, text: final.body});
  });

  it("doesn't let a stop's name be read as markup", async () => {
    const {service} = load();
    const stops = busStops();
    stops[KATTA].site.name = 'Katta <Bazar> & Co';
    await service.startStopAlert({route, stops, destIndex: KATTA});
    const final = env.state.triggers.get(FINAL).n;
    expect(final.body).toContain('Katta <Bazar> & Co');
    expect(final.android.style.text).toContain('Katta &lt;Bazar&gt; &amp; Co');
    expect(final.android.style.text).not.toContain('<Bazar>');
    const [plain] = postsOf(PLAIN);
    expect(plain.android.style.text).toContain('Katta &lt;Bazar&gt; &amp; Co');
  });

  it('drops "may ring late" once the final warning has rung', async () => {
    const {service} = load({saved: oldKatta(), alarm: 0});
    await service.resumeStopAlert();
    expect(postsOf(PLAIN).pop().body).toContain('BY_TIMETABLE_APP_EARLY');
    jest.setSystemTime(clock(6, 2)); // the final one is a minute past; the phone hasn't rung it
    await jest.advanceTimersByTimeAsync(30000);
    expect(service.getStopAlert().timeSent.final).toBe(true);
    expect(postsOf(PLAIN).pop().body).toContain('BY_TIMETABLE {');
  });
});

// Signing in from a guest gate clears all the app's storage, the running alert's with it.
describe('an alert whose saved copy was cleared', () => {
  it('saves it again when the app goes to the background', async () => {
    const {service, appEvent} = load();
    await service.startStopAlert({route, stops: busStops(), destIndex: KATTA});
    await settle(); // the start's first turn, which saves too
    env.state.store.clear();
    appEvent('background');
    await settle();
    expect(savedRide()).toMatchObject({destIndex: KATTA, mode: 'time'});
  });

  it('keeps a warning that rings inside its own time with nothing saved, and drops one after it', async () => {
    const {service, notifee} = load();
    await service.startStopAlert({route, stops: busStops(), destIndex: KATTA});
    const {n: early} = env.state.triggers.get(EARLY);
    // The early one's time ends half a minute before the final one (6:01).
    expect(early.data).toEqual({until: String(clock(6, 0) + 30000)});
    // The app is started afresh for the ring: nothing in memory, nothing saved.
    load();
    await env.state.background({type: Types.EventType.DELIVERED, detail: {notification: early}});
    expect(env.notifee.cancelNotification).not.toHaveBeenCalled();
    jest.setSystemTime(clock(6, 1));
    await env.state.background({type: Types.EventType.DELIVERED, detail: {notification: early}});
    expect(env.notifee.cancelNotification).toHaveBeenCalledWith(EARLY);
    expect(notifee).not.toBe(env.notifee);
    expect(service).not.toBe(env.service);
  });
});

// Android 16 groups two warnings showing together, and the regrouping cuts the
// final's looping ring (the device test, Jan 2027): none is left beside it.
describe('no other warning left showing beside the final one', () => {
  it('takes away what an ended alert left showing when a new one starts', async () => {
    const {service} = load({askFine: true});
    env.state.position = north(17.95);
    await service.startStopAlert({route, stops: busStops({kattaPosition: true}), destIndex: KATTA});
    await settle();
    expect(env.state.shown.has(RING)).toBe(true); // "You've reached Stop 4"
    await service.startStopAlert({route, stops: busStops(), destIndex: KATTA});
    expect(env.state.shown.has(RING)).toBe(false);
    expect(env.state.triggers.has(FINAL)).toBe(true);
  });

  it("takes GPS's early warning away when the ride goes by the timetable", async () => {
    const {service} = load({askFine: true});
    env.state.position = north(14);
    await service.startStopAlert({route, stops: busStops({kattaPosition: true}), destIndex: KATTA});
    await settle();
    expect(env.state.shown.has(RING)).toBe(true); // GPS's early warning
    env.state.position = null;
    await jest.advanceTimersByTimeAsync(6 * MIN);
    expect(service.getStopAlert()).toMatchObject({mode: 'time'});
    expect(env.state.shown.has(RING)).toBe(false);
    expect([...env.state.triggers.keys()]).toEqual([FINAL]);
  });

  it("keeps GPS's final warning ringing when the ride goes by the timetable", async () => {
    const {service} = load({askFine: true});
    env.state.position = north(17.6);
    await service.startStopAlert({route, stops: busStops({kattaPosition: true}), destIndex: KATTA});
    await settle();
    expect(service.getStopAlert().ride.state).toBe('final_sent');
    expect(env.state.shown.get(RING).android.loopSound).toBe(true);
    env.state.position = null;
    await jest.advanceTimersByTimeAsync(6 * MIN);
    expect(service.getStopAlert()).toMatchObject({mode: 'time'});
    expect(env.state.shown.has(RING)).toBe(true);
    expect(env.state.triggers.size).toBe(0);
  });

  it("takes the timetable's early warning away when GPS is back, and keeps its final one ringing", async () => {
    const {service} = load({askFine: true});
    await service.startStopAlert({route, stops: busStops({kattaPosition: true}), destIndex: KATTA});
    await jest.advanceTimersByTimeAsync(6 * MIN);
    expect(service.getStopAlert()).toMatchObject({mode: 'time'});
    // The phone rang both meanwhile.
    env.state.shown.set(EARLY, env.state.triggers.get(EARLY).n);
    env.state.shown.set(FINAL, env.state.triggers.get(FINAL).n);
    env.state.position = north(12);
    await jest.advanceTimersByTimeAsync(30000);
    expect(service.getStopAlert()).toMatchObject({mode: 'gps'});
    expect(env.state.shown.has(EARLY)).toBe(false);
    expect(env.state.shown.has(FINAL)).toBe(true);
  });
});

describe('an early warning the phone gives late (it was off, or restarting)', () => {
  const late = async at => {
    const {service} = load();
    await service.startStopAlert({route, stops: busStops(), destIndex: KATTA});
    const {n: early} = env.state.triggers.get(EARLY);
    jest.setSystemTime(at);
    env.state.shown.set(EARLY, early);
    await env.state.background({type: Types.EventType.DELIVERED, detail: {notification: early}});
    return service;
  };

  it('shows it again, silently, to go before the final one, with the minutes really left', async () => {
    const service = await late(clock(5, 56));
    const again = postsOf(EARLY).pop();
    expect(again.android.onlyAlertOnce).toBe(true);
    expect(again.ios.sound).toBeUndefined();
    expect(again.android.timeoutAfter).toBe(4.5 * MIN); // gone at 6:00:30
    expect(again.body).toContain('"mins":9');
    expect(service.getStopAlert().timeSent.early).toBe(true);
  });

  it('takes it away when it comes just before the final one', async () => {
    await late(clock(5, 59) + 45000);
    expect(env.state.shown.has(EARLY)).toBe(false);
    expect(postsOf(EARLY)).toHaveLength(0);
  });

  it('leaves one that comes on time as it is', async () => {
    await late(clock(5, 53) + 5000);
    expect(postsOf(EARLY)).toHaveLength(0);
    expect(env.state.shown.has(EARLY)).toBe(true);
  });
});

describe('a ride past its end when the app comes back', () => {
  it('ends it rather than following GPS again for hours', async () => {
    const {service, appEvent} = load({askFine: false});
    const out = await service.startStopAlert({route, stops: busStops({kattaPosition: true}), destIndex: KATTA});
    expect(out.result).toBe('time_no_location');
    await settle(); // its first turn
    appEvent('background');
    env.state.fine = true; // precise location allowed in Settings meanwhile
    jest.setSystemTime(clock(6, 40)); // no turn ran while away
    appEvent('active');
    await settle();
    expect(service.getStopAlert()).toBeNull();
    expect(servicePosts()).toHaveLength(0);
    expect(env.state.store.has(KEY)).toBe(false);
  });
});

describe('a GPS stop with location refused, and Alarms & reminders off', () => {
  it('says so in the sheet rather than opening the setting unannounced', async () => {
    const {service, notifee} = load({askFine: false, alarm: 0});
    const out = await service.startStopAlert({route, stops: busStops({kattaPosition: true}), destIndex: KATTA});
    // Its own answer: the sheet says the alert would go by the timetable, and why that needs the setting.
    expect(out).toEqual({result: 'no_alarms_no_location'});
    expect(notifee.openAlarmPermissionSettings).not.toHaveBeenCalled();
    expect(service.getStopAlert()).toBeNull();
  });
});
