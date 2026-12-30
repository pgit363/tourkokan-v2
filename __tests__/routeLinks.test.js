/**
 * A bus route from the website's route page: opened straight in the app when
 * it is installed, or read back from the Play install referrer after a fresh
 * install. The strings below are what tourkokan src/lib/busRoutes.ts builds.
 */
const {parseRouteLink, parseRouteReferrer} = require('../src/Services/routeLinks');

const MALVAN_KUDAL = {
  source: {id: 101, name: 'Malvan'},
  destination: {id: 202, name: 'Kudal Bus Stand'},
};

describe('parseRouteLink', () => {
  test('reads the link the route page opens on an Android phone', () => {
    expect(
      parseRouteLink(
        'tourkokan://route?from=101&to=202&from_name=Malvan&to_name=Kudal+Bus+Stand',
      ),
    ).toEqual(MALVAN_KUDAL);
    expect(
      parseRouteLink('tourkokan://route/?from=101&to=202&from_name=Malvan&to_name=Kudal%20Bus%20Stand#x'),
    ).toEqual(MALVAN_KUDAL);
  });

  test('names are optional', () => {
    expect(parseRouteLink('tourkokan://route?from=101&to=202')).toEqual({
      source: {id: 101, name: ''},
      destination: {id: 202, name: ''},
    });
  });

  test('other links are not routes', () => {
    expect(parseRouteLink('tourkokan://place/101')).toBeNull();
    expect(parseRouteLink('tourkokan://invite/Ab3dE5gH9k')).toBeNull();
    expect(parseRouteLink('https://tourkokan.com/bus-routes/malvan-to-kudal')).toBeNull();
    expect(parseRouteLink('')).toBeNull();
    expect(parseRouteLink(null)).toBeNull();
  });

  test('anything that is not a pair of site ids is dropped', () => {
    expect(parseRouteLink('tourkokan://route?from=101')).toBeNull();
    expect(parseRouteLink('tourkokan://route?from=abc&to=202')).toBeNull();
    expect(parseRouteLink('tourkokan://route?from=0&to=202')).toBeNull();
    expect(parseRouteLink('tourkokan://route?from=101&to=101')).toBeNull();
    expect(parseRouteLink('tourkokan://route?from=12345678901&to=202')).toBeNull();
  });

  test('a name that will not decode or looks like markup is left out', () => {
    expect(
      parseRouteLink('tourkokan://route?from=101&to=202&from_name=%E0%A4&to_name=%3Cb%3E'),
    ).toEqual({source: {id: 101, name: ''}, destination: {id: 202, name: ''}});
  });
});

describe('parseRouteReferrer', () => {
  test('reads the route the route page sends to Play', () => {
    expect(
      parseRouteReferrer(
        'utm_source=tourkokan.com&utm_medium=route_page&utm_campaign=malvan-to-kudal' +
          '&from=101&to=202&from_name=Malvan&to_name=Kudal+Bus+Stand',
      ),
    ).toEqual(MALVAN_KUDAL);
  });

  test('an install from anywhere else has no route', () => {
    expect(parseRouteReferrer('utm_source=google-play&utm_medium=organic')).toBeNull();
    expect(
      parseRouteReferrer('utm_source=tourkokan.com&utm_medium=stop_page&utm_campaign=kankavli'),
    ).toBeNull();
    expect(parseRouteReferrer('code=Ab3dE5gH9k')).toBeNull();
    expect(parseRouteReferrer('')).toBeNull();
    expect(parseRouteReferrer(undefined)).toBeNull();
  });

  test('a referral code alongside the route does not get in the way', () => {
    expect(
      parseRouteReferrer('code=Ab3dE5gH9k&from=101&to=202&from_name=Malvan&to_name=Kudal+Bus+Stand'),
    ).toEqual(MALVAN_KUDAL);
  });
});

describe('opening a route from the install referrer', () => {
  const referrer =
    'utm_source=tourkokan.com&utm_medium=route_page&utm_campaign=malvan-to-kudal' +
    '&from=101&to=202&from_name=Malvan&to_name=Kudal+Bus+Stand&code=Ab3dE5gH9k';

  let storage;
  let deepLinks;

  beforeEach(() => {
    jest.resetModules();
    storage = {};
    jest.doMock('../src/Services/Api/CommonServices', () => ({
      getFromStorage: jest.fn(async k => storage[k] ?? null),
      saveToStorage: jest.fn(async (k, v) => {
        storage[k] = v;
        return true;
      }),
      removeFromStorage: jest.fn(async k => {
        delete storage[k];
        return true;
      }),
    }));
    jest.doMock('../src/Services/Logger', () => ({
      createLogger: () => ({flow() {}, warn() {}, debug() {}}),
    }));
    jest.doMock('react-native-device-info', () => ({
      getInstallReferrer: jest.fn(async () => referrer),
    }));
    const RN = require('react-native');
    RN.Platform.OS = 'android';
    jest.spyOn(RN.Linking, 'getInitialURL').mockResolvedValue(null);
    jest.spyOn(RN.Linking, 'addEventListener').mockReturnValue({remove() {}});
    deepLinks = require('../src/Services/deepLinks');
  });

  const settle = () => new Promise(r => setTimeout(r, 0));

  test('waits for Home, opens the route once, and keeps the referral code', async () => {
    deepLinks.initDeepLinks();
    await settle();

    // Still in the intro: nothing opens yet, the route waits on the phone.
    expect(JSON.parse(storage.pendingRoute).route).toEqual(MALVAN_KUDAL);
    expect(storage.referralCode).toBe('Ab3dE5gH9k');

    const showRoute = jest.fn();
    const stop = deepLinks.homeIsUp(jest.fn(), showRoute);
    expect(showRoute).toHaveBeenCalledWith(MALVAN_KUDAL);
    await settle();
    expect(storage.pendingRoute).toBeUndefined();
    stop();

    // A later Home does not open it again.
    const again = jest.fn();
    deepLinks.homeIsUp(jest.fn(), again);
    expect(again).not.toHaveBeenCalled();
  });

  test('a route kept from a launch that never reached Home opens on the next', async () => {
    storage.installReferrerRead = 'true';
    storage.pendingRoute = JSON.stringify({route: MALVAN_KUDAL, at: Date.now()});
    const showRoute = jest.fn();
    deepLinks.homeIsUp(jest.fn(), showRoute);
    deepLinks.initDeepLinks();
    await settle();
    expect(showRoute).toHaveBeenCalledWith(MALVAN_KUDAL);
  });

  test('a kept route a day old is forgotten', async () => {
    storage.installReferrerRead = 'true';
    storage.pendingRoute = JSON.stringify({
      route: MALVAN_KUDAL,
      at: Date.now() - 25 * 60 * 60 * 1000,
    });
    const showRoute = jest.fn();
    deepLinks.homeIsUp(jest.fn(), showRoute);
    deepLinks.initDeepLinks();
    await settle();
    expect(showRoute).not.toHaveBeenCalled();
    expect(storage.pendingRoute).toBeUndefined();
  });
});
