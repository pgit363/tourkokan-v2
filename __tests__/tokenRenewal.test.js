/* eslint-env node */
/**
 * Keeping a sign-in alive: the token's age is read from the token, a 401 is
 * answered by renewing and resending, and only a refused renewal signs out.
 */
import {after401, issuedAt, needsRenewal, singleFlight, RENEW_AFTER_MS} from '../src/Services/Api/session';

const jwt = payload => {
  const b64 = s => Buffer.from(JSON.stringify(s)).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  return `${b64({alg: 'HS256', typ: 'JWT'})}.${b64(payload)}.sig`;
};

describe('token age', () => {
  const now = Date.UTC(2026, 11, 19);

  test('reads when the token was issued', () => {
    expect(issuedAt(jwt({iat: now / 1000}))).toBe(now);
  });

  test('anything that is not a token has no age', () => {
    expect(issuedAt(null)).toBeNull();
    expect(issuedAt('not-a-token')).toBeNull();
    expect(issuedAt('a.%%%.c')).toBeNull();
    expect(issuedAt(jwt({sub: 1}))).toBeNull();
  });

  test('a token a few days old is renewed, a fresh one is not', () => {
    expect(needsRenewal(jwt({iat: (now - RENEW_AFTER_MS) / 1000}), now)).toBe(true);
    expect(needsRenewal(jwt({iat: (now - 60 * 60 * 1000) / 1000}), now)).toBe(false);
    expect(needsRenewal('not-a-token', now)).toBe(false);
  });
});

describe('after401', () => {
  test('the token on the phone was refused: renew it', () => {
    expect(after401('a', 'a')).toBe('renew');
  });
  test('the token changed while the request was out: send again with the new one', () => {
    expect(after401('old', 'new')).toBe('retry');
  });
  test('no token sent, or none on the phone: the old sign-out path', () => {
    expect(after401(null, 'new')).toBe('sign-out');
    expect(after401('a', null)).toBe('sign-out');
    expect(after401(null, null)).toBe('sign-out');
  });
});

describe('singleFlight', () => {
  test('callers at the same moment share one run', async () => {
    let runs = 0;
    let release;
    const once = singleFlight(() => new Promise(r => { runs++; release = r; }));
    const a = once();
    const b = once();
    await Promise.resolve();
    release('done');
    expect(await a).toBe('done');
    expect(await b).toBe('done');
    expect(runs).toBe(1);
  });

  test('a later call runs again', async () => {
    let runs = 0;
    const once = singleFlight(async () => ++runs);
    expect(await once()).toBe(1);
    expect(await once()).toBe(2);
  });
});

describe('a refused request', () => {
  let storage;
  let axios;
  let CommonServices;

  beforeEach(() => {
    jest.resetModules();
    storage = {access_token: 'old'};
    jest.doMock('@react-native-async-storage/async-storage', () => ({
      getItem: jest.fn(async k => storage[k] ?? null),
      setItem: jest.fn(async (k, v) => { storage[k] = v; }),
      removeItem: jest.fn(async k => { delete storage[k]; }),
    }));
    jest.doMock('@env', () => ({API_PATH: 'https://api.test/api/'}), {virtual: true});
    jest.doMock('../Store', () => ({dispatch: jest.fn()}));
    jest.doMock('@react-native-community/netinfo', () => ({fetch: jest.fn()}));
    jest.doMock('../src/Services/Logger', () => ({
      createLogger: () => ({api() {}, debug() {}, error() {}, flow() {}}),
    }));
    axios = {
      interceptors: {request: {use: jest.fn()}, response: {use: jest.fn()}},
      get: jest.fn(),
      post: jest.fn(),
      put: jest.fn(),
      delete: jest.fn(),
    };
    jest.doMock('axios', () => ({__esModule: true, default: axios}));
    CommonServices = require('../src/Services/Api/CommonServices');
  });

  const refused = () => Object.assign(new Error('401'), {response: {status: 401, data: {success: false}}});
  const bearer = call => call[2]?.headers?.Authorization ?? call[1]?.headers?.Authorization;

  test('is sent again with a renewed token, and nobody is signed out', async () => {
    axios.post.mockImplementation(async (url, data, config) => {
      if (url.endsWith('v2/auth/refresh')) return {data: {data: {access_token: 'new'}}};
      if (config.headers.Authorization === 'Bearer old') throw refused();
      return {status: 200, data: {success: true}};
    });
    const navigation = {reset: jest.fn()};

    const res = await CommonServices.comnPost('v2/user-profile', {}, navigation);

    expect(res.data.success).toBe(true);
    expect(storage.access_token).toBe('new');
    expect(navigation.reset).not.toHaveBeenCalled();
    const sent = axios.post.mock.calls.filter(c => !c[0].endsWith('refresh')).map(bearer);
    expect(sent).toEqual(['Bearer old', 'Bearer new']);
  });

  test('requests refused together share one renewal', async () => {
    axios.post.mockImplementation(async (url, data, config) => {
      if (url.endsWith('v2/auth/refresh')) return {data: {data: {access_token: 'new'}}};
      if (config.headers.Authorization === 'Bearer old') throw refused();
      return {status: 200, data: {success: true}};
    });

    await Promise.all([
      CommonServices.comnPost('v2/a', {}, null),
      CommonServices.comnPost('v2/b', {}, null),
    ]);

    expect(axios.post.mock.calls.filter(c => c[0].endsWith('refresh'))).toHaveLength(1);
  });

  test('signs out when the renewal is refused', async () => {
    axios.post.mockImplementation(async () => { throw refused(); });
    const navigation = {reset: jest.fn()};

    const res = await CommonServices.comnPost('v2/user-profile', {}, navigation);

    expect(res.data.success).toBe(false);
    expect(storage.access_token).toBeUndefined();
    expect(navigation.reset).toHaveBeenCalled();
  });

  test('keeps the session when the renewal cannot reach the server', async () => {
    axios.post.mockImplementation(async url => {
      if (url.endsWith('v2/auth/refresh')) throw new Error('Network Error');
      throw refused();
    });
    const navigation = {reset: jest.fn()};

    const res = await CommonServices.comnPost('v2/user-profile', {}, navigation);

    expect(res.data.success).toBe(false);
    expect(storage.access_token).toBe('old');
    expect(navigation.reset).not.toHaveBeenCalled();
  });
});
