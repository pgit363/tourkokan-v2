import axios from 'axios';
import {Platform} from 'react-native';
import Path from './BaseUrl';
import AsyncStorage from '@react-native-async-storage/async-storage';
import STRING from '../Constants/STRINGS';
import NetInfo from '@react-native-community/netinfo';
import {API_PATH} from '@env';
import store from '../../../Store';
import {createLogger} from '../Logger';
import {after401, rejectsCurrentSession} from './session';
import {renewToken, RENEWAL} from './tokenRenewal';

const log = createLogger('CommonServices');

// ── API tracing ────────────────────────────────────────────────────────────────
// One interceptor pair traces every request/response/failure with timing,
// instead of per-call logging in each comn* helper. debug-level → dev only.
axios.interceptors.request.use(req => {
  req.meta = {start: Date.now()};
  // Which store's app is asking: the server answers each with its own newest
  // version, so an Android release can be made required before the iOS one
  // is out (AppVersion::platformOf on the server).
  req.headers = req.headers || {};
  req.headers['X-Platform'] = Platform.OS;
  log.api('→', (req.method || 'get').toUpperCase(), req.url);
  return req;
});
axios.interceptors.response.use(
  res => {
    const ms = res.config?.meta ? `${Date.now() - res.config.meta.start}ms` : '';
    log.api('←', res.status, (res.config?.method || '').toUpperCase(), res.config?.url, ms);
    return res;
  },
  err => {
    const cfg = err.config || {};
    const ms = cfg.meta ? `${Date.now() - cfg.meta.start}ms` : '';
    log.api('✗', err.response?.status ?? 'NETWORK', (cfg.method || '').toUpperCase(), cfg.url, ms, err.message);
    return Promise.reject(err);
  },
);

// Only the keys that belong to the authenticated user session.
// Offline cache, language, mode and onboarding state are intentionally kept.
const AUTH_STORAGE_KEYS = [
  STRING.STORAGE.ACCESS_TOKEN,
  STRING.STORAGE.USER_ID,
  STRING.STORAGE.USER_EMAIL,
  STRING.STORAGE.USER_NAME,
  STRING.STORAGE.API_TOKEN,
  STRING.STORAGE.ADDRESS,
  STRING.STORAGE.PROFILE_RESPONSE,
  STRING.STORAGE.PROFILE_PICTURE,
  STRING.STORAGE.REFERRAL_CODE,
];

// Prevent cascading 401 — first call wins, rest are ignored for 5 s.
let _401handling = false;

/**
 * Sign out after a 401 — when it was the current session that was refused.
 * `sentToken` is the token the refused request carried; see
 * rejectsCurrentSession for why a stale answer must not sign anyone out.
 */
const handle401 = async (navigation, sentToken) => {
  const current = await AsyncStorage.getItem(STRING.STORAGE.ACCESS_TOKEN);
  if (!rejectsCurrentSession(sentToken || null, current)) {
    log.debug('[401] answered for an earlier session; the current one stays');
    return;
  }
  if (_401handling) return;
  _401handling = true;

  try {
    await Promise.all(AUTH_STORAGE_KEYS.map(k => AsyncStorage.removeItem(k)));
    store.dispatch({type: 'ResetStore'});
    if (navigation) {
      navigation.reset({index: 0, routes: [{name: STRING.SCREEN.EMAIL}]});
    }
  } finally {
    setTimeout(() => { _401handling = false; }, 5000);
  }
};

/**
 * How long to wait before deciding nothing is coming.
 *
 * Axios ships NO default, so a wedged backend hung on the OS socket timeout —
 * 10 to 30 seconds of a screen that looks frozen, with no way to tell it from
 * a slow reply. One global value cannot work: planning a trip legitimately
 * takes about eleven seconds against the real model, and cancelling a call the
 * server is still going to finish would charge a credit for a plan nobody ever
 * sees. So the slow calls name their own.
 */
export const TIMEOUT = {
  DEFAULT: 15000,
  // trip/planFromCart and trip/plan. Measured at ~11s; the server's own
  // ceiling is lower than this, so the client never gives up first.
  PLAN: 45000,
  // Images over a Konkan mobile connection.
  UPLOAD: 60000,
  // trip/resolveMapLink — the backend allows Google 8s, plus our own hops.
  MAP_LINK: 20000,
};

// Consistent failure shape so callers reading `res.data.*` never crash on a
// network/server error (previously the raw axios Error was returned). Preserves
// the server's error body (message/validation) when present.
const buildErrorResponse = err => {
  const serverData = err?.response?.data;
  return {
    data:
      serverData && typeof serverData === 'object'
        ? {...serverData, success: false}
        : {success: false, message: err?.message || 'Network error', data: null},
    status: err?.response?.status,
    // Laravel's throttle sends Retry-After in seconds. Kept here so a screen
    // can say how long the wait actually is instead of guessing "a few
    // minutes" — it is the only place the number exists.
    retryAfter: Number(err?.response?.headers?.['retry-after']) || null,
    // A timeout is not a refusal, and a screen that says "that did not come
    // out right" when the truth is "we stopped waiting" sends the traveller
    // looking for a problem with their trip. Deliberately a sibling field and
    // NOT a stub inside `data.data`: 95 places read res.data.data directly,
    // many without checking success first, so inventing an object there would
    // trade a null check for a missing-property crash.
    timedOut: err?.code === 'ETIMEDOUT' || err?.code === 'ECONNABORTED',
    error: err,
  };
};

/**
 * Sends one request, and deals with a 401 before giving up on it.
 *
 * `run(token)` makes the call with the given token. A refusal is first taken
 * as a token that has run out: if another request has already renewed it the
 * call goes again with the new one, otherwise the token is renewed and the call
 * goes again. Only when the renewal itself is refused does the person get
 * signed out (handle401). A renewal that fails for want of a network keeps the
 * session and returns the original error.
 */
const send = async (run, token, navigation) => {
  try {
    return await run(token);
  } catch (err) {
    if (err.response?.status != 401) return buildErrorResponse(err);

    const current = await AsyncStorage.getItem(STRING.STORAGE.ACCESS_TOKEN);
    const action = after401(token || null, current);
    let retryWith = null;
    if (action === 'retry') {
      retryWith = current;
    } else if (action === 'renew') {
      const renewal = await renewToken(token);
      if (renewal.status === RENEWAL.OK) retryWith = renewal.token;
      else if (renewal.status === RENEWAL.FAILED) return buildErrorResponse(err);
    }
    if (!retryWith) {
      await handle401(navigation, token);
      return buildErrorResponse(err);
    }

    try {
      return await run(retryWith);
    } catch (err2) {
      if (err2.response?.status == 401) await handle401(navigation, retryWith);
      return buildErrorResponse(err2);
    }
  }
};

const authHeaders = (token, contentType) => {
  const headers = contentType ? {'Content-Type': contentType} : {};
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
};

// Without `transitional.clarifyTimeoutError` a timeout is indistinguishable
// from a real abort: both arrive as ECONNABORTED.
const baseConfig = timeout => ({timeout, transitional: {clarifyTimeoutError: true}});

export const comnGet = async (url, apiToken, navigation, opts = {}) => {
  const myUrl = API_PATH + url;
  const config = baseConfig(opts.timeout ?? TIMEOUT.DEFAULT);
  return send(
    token => axios.get(myUrl, {...config, headers: authHeaders(token)}),
    apiToken,
    navigation,
  );
};

export const comnPost = async (url, data, navigation, opts = {}) => {
  const myUrl = API_PATH + url;
  const token = await AsyncStorage.getItem(STRING.STORAGE.ACCESS_TOKEN);
  const config = baseConfig(opts.timeout ?? TIMEOUT.DEFAULT);
  return send(
    tok => axios.post(myUrl, data, {...config, headers: authHeaders(tok, 'application/json')}),
    token,
    navigation,
  );
};

export const comnPostForm = async (url, formData, navigation, opts = {}) => {
  const myUrl = API_PATH + url;
  const token = await AsyncStorage.getItem(STRING.STORAGE.ACCESS_TOKEN);
  // An upload is slow by nature, so it starts from a longer leash.
  const config = baseConfig(opts.timeout ?? TIMEOUT.UPLOAD);
  return send(
    tok => axios.post(myUrl, formData, {...config, headers: authHeaders(tok, 'multipart/form-data')}),
    token,
    navigation,
  );
};

export const comnPut = async (url, data, navigation, opts = {}) => {
  const myUrl = API_PATH + url;
  const token = await AsyncStorage.getItem(STRING.STORAGE.ACCESS_TOKEN);
  const config = baseConfig(opts.timeout ?? TIMEOUT.DEFAULT);
  return send(
    tok => axios.put(myUrl, data, {...config, headers: authHeaders(tok, 'application/json')}),
    token,
    navigation,
  );
};

export const comnDel = async (url, data, navigation, opts = {}) => {
  const myUrl = API_PATH + url;
  const token = await AsyncStorage.getItem(STRING.STORAGE.ACCESS_TOKEN);
  const config = baseConfig(opts.timeout ?? TIMEOUT.DEFAULT);
  return send(
    tok => axios.delete(myUrl, {data, ...config, headers: authHeaders(tok, 'application/json')}),
    token,
    navigation,
  );
};

export const login = async () => {
  let data = {
    email: 'test@gmail.com',
    password: 'Test@123',
  };
  try {
    const res = await axios.post('/auth/login', data);
    return res.data.access_token;
  } catch (err) {
    log.error('Login error:', err);
    return err;
  }
};

export const isOffline = async () => {
  const state = await NetInfo.fetch();
  return !state.isConnected;
};

export const saveToStorage = async (name, data) => {
  try {
    if (data === null || data === undefined) {
      return false;
    }
    await AsyncStorage.setItem(name, data);
    return true;
  } catch (err) {
    log.error('Storage error:', err);
    return false;
  }
};

export const getFromStorage = async name => {
  try {
    return await AsyncStorage.getItem(name);
  } catch (err) {
    log.error('Get from storage error:', err);
    return null;
  }
};

export const removeFromStorage = async name => {
  try {
    await AsyncStorage.removeItem(name);
    return true;
  } catch (err) {
    log.error('Remove from storage error:', err);
    return false;
  }
};

// export const dataSync = async (name, callBack, online) => {
//   console.log(
//     ' = = = ',
//     (await isOffline()) || !online,
//     '  ',
//     await isOffline(),
//     '  ',
//     !online,
//   );

//   if ((await isOffline()) || !online) {
//     console.log('name, ', name);
//     const storedData = await getFromStorage(name);
//     if (storedData) {
//       return storedData;
//     } else {
//       return await isOffline();
//     }
//   } else {
//     // Check if callBack is a function before calling it
//     if (typeof callBack === 'function') {
//       try {
//         callBack();
//       } catch (err) {
//         console.error('Error in callBack execution: ', err);
//       }
//     } else {
//       console.error('Error: callBack is not a function');
//     }
//   }
// };


export const dataSync = async (name, callBack = () => {}, online) => {
  const offline = await isOffline();
  // Treat null/undefined mode as online (first install has no stored mode yet)
  const isOnline = online === null || online === undefined ? true : online;

  if (offline || !isOnline) {
    log.debug('dataSync: offline/offline-mode → serving cache for', name);
    const storedData = await getFromStorage(name);
    return storedData || offline;
  } else {
    if (typeof callBack === 'function') {
      try {
        return await callBack();
      } catch (err) {
        log.warn('dataSync: callback failed:', err);
        return null;
      }
    } else {
      log.warn('dataSync: callBack is not a function');
      return null;
    }
  }
};
