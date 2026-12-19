/**
 * Keeping a sign-in alive.
 *
 * The server's token lasts a week and can be renewed for 30 days after it was
 * issued (JWT_TTL / JWT_REFRESH_TTL). The app renews it in two places:
 *
 *  - ahead of time: when the app opens or comes back to the front and the
 *    token is a few days old (renewIfOld);
 *  - after the fact: when a request is refused because the token ran out
 *    (CommonServices asks renewToken, then sends the request again).
 *
 * So someone who opens the app at least once a month is never signed out.
 * Only a refused renewal ends the session; a failed one (no network) leaves
 * the token as it is for next time.
 */
import axios from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {API_PATH} from '@env';
import STRING from '../Constants/STRINGS';
import {createLogger} from '../Logger';
import {needsRenewal, singleFlight} from './session';

const log = createLogger('tokenRenewal');

/** What came of a renewal: a new token, refused (sign out), or failed (keep). */
export const RENEWAL = {OK: 'ok', REFUSED: 'refused', FAILED: 'failed'};

const renewOnce = singleFlight(async oldToken => {
  try {
    const res = await axios.post(
      API_PATH + 'v2/auth/refresh',
      {},
      {
        headers: {'Content-Type': 'application/json', Authorization: `Bearer ${oldToken}`},
        timeout: 15000,
      },
    );
    const token = res?.data?.data?.access_token;
    if (!token) {
      // The server answers some refusals with 200 and success: false.
      log.debug('[renew] no token in the answer');
      return {status: RENEWAL.REFUSED};
    }
    // Saved only if nobody signed out or in while it was on its way.
    const current = await AsyncStorage.getItem(STRING.STORAGE.ACCESS_TOKEN);
    if (current !== oldToken) return {status: RENEWAL.FAILED};
    await AsyncStorage.setItem(STRING.STORAGE.ACCESS_TOKEN, token);
    log.debug('[renew] token renewed');
    return {status: RENEWAL.OK, token};
  } catch (err) {
    const status = err?.response?.status;
    if (status === 401) {
      log.debug('[renew] refused');
      return {status: RENEWAL.REFUSED};
    }
    log.debug('[renew] failed', status ?? err?.message);
    return {status: RENEWAL.FAILED};
  }
});

/** Renew `oldToken`. Callers refused at the same moment share one request. */
export const renewToken = oldToken => renewOnce(oldToken);

/** Renew the stored token if it is a few days old. Safe to call often. */
export const renewIfOld = async () => {
  const token = await AsyncStorage.getItem(STRING.STORAGE.ACCESS_TOKEN);
  if (!token || !needsRenewal(token, Date.now())) return;
  // A refusal here is left for the next request to find: that one signs out
  // through the usual path, with navigation to hand.
  await renewToken(token);
};
