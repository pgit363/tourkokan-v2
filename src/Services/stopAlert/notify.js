/**
 * Stop alert (TK-34): the notifications.
 *
 * Two channels. "Ongoing" is the quiet one that stays in the status bar while
 * the alert runs; it is the foreground service's notification, which keeps
 * GPS readings coming with the screen off. "Alert" rings like an alarm and
 * shows on the lock screen, for the two warnings before the stop.
 *
 * No full-screen intent: Android 14 keeps it for alarm and calling apps, and
 * Play could refuse it. A high-importance alarm-category notification still
 * sounds and shows on the lock screen.
 */
import notifee, {
  AndroidCategory,
  AndroidForegroundServiceType,
  AndroidImportance,
  AndroidStyle,
  AndroidVisibility,
} from '@notifee/react-native';
import {PermissionsAndroid, Platform} from 'react-native';
import i18n from '../../localization/i18n';

export const ONGOING_ID = 'stop-alert';
export const RING_ID = 'stop-alert-ring';
// Normal priority but silent (no sound, no vibration), so the ride shows in
// the main list, expanded, like a delivery update, not tucked under "Silent".
const ONGOING_CHANNEL = 'stop-alert-live';
// The low-priority channel of earlier test builds, removed when seen.
const OLD_ONGOING_CHANNEL = 'stop-alert-ongoing';
const ALERT_CHANNEL = 'stop-alert-ring';

/** The action ids on the notifications, handled in service.js. */
export const ACTION = {STOP: 'stop-alert-stop', OFF: 'stop-alert-off', OPEN: 'default'};

const t = (key, values) => i18n.t(`STOP_ALERT.${key}`, values);

let channels = null;
export const ensureChannels = () => {
  if (!channels) {
    channels = Promise.all([
      notifee.deleteChannel(OLD_ONGOING_CHANNEL).catch(() => {}),
      notifee.createChannel({
        id: ONGOING_CHANNEL,
        name: t('CHANNEL_ONGOING'),
        importance: AndroidImportance.DEFAULT,
        visibility: AndroidVisibility.PUBLIC,
        vibration: false,
      }),
      notifee.createChannel({
        id: ALERT_CHANNEL,
        name: t('CHANNEL_ALERT'),
        importance: AndroidImportance.HIGH,
        visibility: AndroidVisibility.PUBLIC,
        sound: 'default',
        vibration: true,
        vibrationPattern: [300, 600, 300, 600],
        bypassDnd: true,
      }),
    ]).catch(e => {
      channels = null;
      throw e;
    });
  }
  return channels;
};

/**
 * Notifications on Android 13+ need asking; true when allowed. Asks only when
 * not yet allowed: notifee's requestPermission never settles on Android once
 * the permission is already granted, which left the Start button spinning.
 */
export const askNotifications = async () => {
  const settings = await notifee.getNotificationSettings();
  if (settings.authorizationStatus >= 1) {
    return true;
  }
  if (Platform.OS === 'android') {
    if (Platform.Version < 33) {
      return false;
    }
    const granted = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
    return granted === PermissionsAndroid.RESULTS.GRANTED;
  }
  const asked = await notifee.requestPermission();
  return asked.authorizationStatus >= 1;
};

/**
 * The status-bar notification while the alert runs. The first call starts
 * the foreground service (registered in service.js); later calls update it.
 */
export const showOngoing = async (title, body, {percent = null, lines = []} = {}) => {
  await ensureChannels();
  await notifee.displayNotification({
    id: ONGOING_ID,
    title,
    body,
    android: {
      channelId: ONGOING_CHANNEL,
      asForegroundService: true,
      foregroundServiceTypes: [AndroidForegroundServiceType.FOREGROUND_SERVICE_TYPE_LOCATION],
      ongoing: true,
      onlyAlertOnce: true,
      // Shown in full on the lock screen, like a delivery update.
      visibility: AndroidVisibility.PUBLIC,
      // Its own group, so Android doesn't bundle it with the alarms and collapse it.
      groupId: 'stop-alert-ride',
      smallIcon: 'ic_stat_bus',
      color: '#C42A2E',
      colorized: false,
      // How far along the ride is; left out while it is not known (timetable mode).
      progress: percent == null ? undefined : {max: 100, current: percent},
      // Pulled down: the line, then the stops still to come with their times.
      style: lines.length ? {type: AndroidStyle.INBOX, lines: [body, ...lines]} : undefined,
      pressAction: {id: ACTION.OPEN, launchActivity: 'default'},
      actions: [{title: t('STOP'), pressAction: {id: ACTION.STOP}}],
    },
  });
};

/**
 * A warning that rings. `repeat` keeps the sound going until the traveller
 * taps "I'm off" (the final alert).
 */
export const ring = async (title, body, {repeat = false} = {}) => {
  await ensureChannels();
  await notifee.displayNotification({
    id: RING_ID,
    title,
    body,
    android: {
      channelId: ALERT_CHANNEL,
      groupId: 'stop-alert-ring',
      category: AndroidCategory.ALARM,
      importance: AndroidImportance.HIGH,
      visibility: AndroidVisibility.PUBLIC,
      loopSound: repeat,
      ongoing: repeat,
      autoCancel: !repeat,
      smallIcon: 'ic_stat_bus',
      color: '#C42A2E',
      pressAction: {id: ACTION.OPEN, launchActivity: 'default'},
      actions: repeat ? [{title: t('IM_OFF'), pressAction: {id: ACTION.OFF}}] : undefined,
    },
  });
};

export const stopRinging = () => notifee.cancelNotification(RING_ID).catch(() => {});

/** Ends the foreground service and takes its notification away. */
export const endOngoing = async () => {
  await notifee.stopForegroundService().catch(() => {});
  await notifee.cancelNotification(ONGOING_ID).catch(() => {});
};
