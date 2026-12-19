import AsyncStorage from '@react-native-async-storage/async-storage';
import {comnPost} from './CommonServices';
import STRING from '../Constants/STRINGS';
import store from '../../../Store';
import {setMode} from '../../Reducers/CommonActions';
import {createLogger} from '../Logger';

const log = createLogger('guestSession');

/**
 * "Continue as guest" on the sign-in screen: the server makes a guest
 * account and the app keeps its token. Resolves true once the guest is
 * signed in, false when the server could not be reached.
 */
export const startGuestSession = async () => {
  try {
    const res = await comnPost('v2/auth/register', {
      is_guest: true,
      name: `Guest_${Math.floor(Math.random() * 100000)}`,
    });
    const data = res?.data?.data;
    if (!res?.data?.success || !data?.access_token) {
      return false;
    }

    await AsyncStorage.setItem(STRING.STORAGE.ACCESS_TOKEN, data.access_token);
    await AsyncStorage.multiSet([
      [STRING.STORAGE.USER_ID, JSON.stringify(data.user?.id)],
      [STRING.STORAGE.USER_EMAIL, data.user?.email || ''],
      [STRING.STORAGE.USER_NAME, data.user?.name || ''],
      ['IS_GUEST', JSON.stringify(!!data.isGuest)],
      // Home asks "online or offline" once, as after any sign-in.
      [STRING.STORAGE.IS_FIRST_TIME, JSON.stringify(true)],
      [STRING.STORAGE.MODE, JSON.stringify(true)],
    ]);
    store.dispatch(setMode(true));

    // Home opens on the landing data; fetched here so it is ready.
    try {
      const landing = await comnPost('v2/landingpage', {});
      if (landing?.data?.data) {
        await AsyncStorage.setItem(
          STRING.STORAGE.LANDING_RESPONSE,
          JSON.stringify(landing.data.data),
        );
      }
    } catch (e) {
      log.warn('[caught]', e);
    }
    return true;
  } catch (e) {
    log.warn('[caught]', e);
    return false;
  }
};
