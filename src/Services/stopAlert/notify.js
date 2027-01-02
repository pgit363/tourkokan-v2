/**
 * Stop alert (TK-34): the notifications.
 *
 * Two channels. "Ongoing" is the quiet one that stays in the status bar while
 * the alert runs. For a ride followed by GPS it is the location foreground
 * service's notification, which keeps GPS readings coming with the screen
 * off; for a ride going by the timetable it is a plain notification with its
 * own id, and no service. "Alert" rings like an alarm and shows on the lock
 * screen, for the two warnings before the stop. The timetable's warnings are
 * set ahead as alarms (ringAt), so they ring even when the app isn't running.
 *
 * No full-screen intent: Android 14 keeps it for alarm and calling apps, and
 * Play could refuse it. A high-importance alarm-category notification still
 * sounds and shows on the lock screen.
 */
import notifee, {
  AlarmType,
  AndroidCategory,
  AndroidForegroundServiceType,
  AndroidImportance,
  AndroidNotificationSetting,
  AndroidStyle,
  AndroidVisibility,
  TriggerType,
} from '@notifee/react-native';
import {AppState, PermissionsAndroid, Platform} from 'react-native';
import i18n from '../../localization/i18n';

/** The location service's notification: a ride followed by GPS. */
export const ONGOING_ID = 'stop-alert';
/**
 * The ongoing notification of a ride going by the timetable, with no
 * service. Its own id: ending a service takes its notification away a moment
 * later, which would take this one with it if they shared one.
 */
export const PLAIN_ID = 'stop-alert-plain';
/** A GPS warning, rung as it happens. */
export const RING_ID = 'stop-alert-ring';
/** The timetable's two warnings, each set ahead under its own id (one id would replace the other). */
export const EARLY_ID = 'stop-alert-early';
export const FINAL_ID = 'stop-alert-final';
/** A quiet note that the alert has ended on its own. */
const NOTICE_ID = 'stop-alert-notice';
// Low priority: the ride shows under "Silent". Android 16 groups an app's
// notifications of one priority together once two or more show, and moving
// the final warning into that group silences its looping ring two seconds in
// (seen on a Redmi Pad 2 Pro, Jan 2027). At low priority this one never
// shares a group with a warning.
const ONGOING_CHANNEL = 'stop-alert-status';
// The ongoing notification's channels of earlier builds, removed when seen:
// a low-priority one of test builds, and 3.1.0's at normal priority.
const OLD_ONGOING_CHANNELS = ['stop-alert-ongoing', 'stop-alert-live'];
const ALERT_CHANNEL = 'stop-alert-ring';
// iOS: the buttons each kind of notification has.
const CATEGORY = {LIVE: 'stop-alert-live', EARLY: 'stop-alert-early', FINAL: 'stop-alert-final'};
// The final warning keeps ringing this long at most, if nobody taps it.
const FINAL_RING_MS = 10 * 60 * 1000;

/** The action ids on the notifications, handled in service.js. */
export const ACTION = {STOP: 'stop-alert-stop', OFF: 'stop-alert-off', OPEN: 'default'};

const t = (key, values) => i18n.t(`STOP_ALERT.${key}`, values);

let channels = null;
export const ensureChannels = () => {
  if (!channels) {
    channels = Promise.all([
      ...OLD_ONGOING_CHANNELS.map(id => notifee.deleteChannel(id).catch(() => {})),
      notifee.createChannel({
        id: ONGOING_CHANNEL,
        name: t('CHANNEL_ONGOING'),
        importance: AndroidImportance.LOW,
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
      Platform.OS === 'ios'
        ? notifee.setNotificationCategories([
            {id: CATEGORY.LIVE, actions: [{id: ACTION.STOP, title: t('STOP'), destructive: true}]},
            {id: CATEGORY.EARLY, actions: [{id: ACTION.STOP, title: t('STOP'), destructive: true}]},
            {id: CATEGORY.FINAL, actions: [{id: ACTION.OFF, title: t('IM_OFF')}]},
          ])
        : null,
    ]).catch(e => {
      channels = null;
      throw e;
    });
  }
  return channels;
};

/** The channel and button names again, in the app's language now (after a language change). */
export const renameChannels = () => {
  channels = null;
  return ensureChannels().catch(() => {});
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
 * Android 12+: whether "Alarms & reminders" is on, which a warning set ahead
 * needs to ring on time. Without it notifee doesn't set an exact alarm at
 * all, and says nothing. Always on for older Android and iOS.
 */
export const exactAlarmsAllowed = async () => {
  if (Platform.OS !== 'android') {
    return true;
  }
  const settings = await notifee.getNotificationSettings().catch(() => null);
  return settings?.android?.alarm !== AndroidNotificationSetting.DISABLED;
};

/** Opens the "Alarms & reminders" setting for Tourkokan. */
export const openAlarmSettings = () => notifee.openAlarmPermissionSettings().catch(() => {});

// Resolves once the app is back on screen after opening a setting, or after
// a moment when the setting never opened (so nothing waits for ever).
const backFromSettings = () =>
  new Promise(resolve => {
    let left = false;
    let quit = null;
    const sub = AppState.addEventListener('change', state => {
      if (state !== 'active') {
        left = true;
      } else if (left) {
        done();
      }
    });
    function done() {
      clearTimeout(quit);
      sub.remove();
      resolve();
    }
    quit = setTimeout(() => {
      if (!left) {
        done();
      }
    }, 3000);
  });

/**
 * "Alarms & reminders": true when on. When off, opens its setting and waits
 * for the traveller to come back, so turning it on carries straight on with
 * the alert, with no second tap.
 */
export const askExactAlarms = async () => {
  if (await exactAlarmsAllowed()) {
    return true;
  }
  const back = backFromSettings();
  await openAlarmSettings();
  await back;
  return exactAlarmsAllowed();
};

// Android reads a big text as HTML (notifee passes it through fromHtml): a
// line break there is <br> ('\n' shows as a space), and a stop's name must not
// be taken for markup.
const html = text => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * The status-bar notification while the alert runs. With `service` (a ride
 * followed by GPS, precise location allowed, the app on screen: service.js
 * checks) it is the location foreground service's notification: the first
 * call starts the service, later calls update it. Without, a plain one.
 * Android 14+ stops the whole app when a location service starts without
 * location allowed (the 3.1.0 crash loop), so nothing else ever starts one.
 * `timeoutAfter` (ms) takes a plain one away once the ride is over, even if
 * the app isn't running by then.
 */
export const showOngoing = async (title, body, {percent = null, lines = [], service = false, timeoutAfter} = {}) => {
  await ensureChannels();
  await notifee.displayNotification({
    id: service ? ONGOING_ID : PLAIN_ID,
    title,
    body,
    android: {
      channelId: ONGOING_CHANNEL,
      asForegroundService: service,
      foregroundServiceTypes: service ? [AndroidForegroundServiceType.FOREGROUND_SERVICE_TYPE_LOCATION] : undefined,
      timeoutAfter: !service && timeoutAfter > 0 ? timeoutAfter : undefined,
      ongoing: true,
      // Opening the app from it leaves it there (notifee's default takes it away,
      // and nothing would put it back while the ride's text stays the same).
      autoCancel: false,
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
      // Pulled down: the line, then the stops still to come with their times,
      // each in full (an inbox line, or the text alone, is cut to one line).
      style: {type: AndroidStyle.BIGTEXT, text: [body, ...lines].map(html).join('<br>')},
      pressAction: {id: ACTION.OPEN, launchActivity: 'default'},
      actions: [{title: t('STOP'), pressAction: {id: ACTION.STOP}}],
    },
    // In the list, with Stop; no banner or sound each time it changes.
    ios: {
      categoryId: CATEGORY.LIVE,
      foregroundPresentationOptions: {alert: false, banner: false, list: true, sound: false, badge: false},
    },
  });
};

// A warning, the same whether it is shown now or set ahead. `repeat` keeps
// the sound going until the traveller taps it or "I'm off" (the final
// warning), for FINAL_RING_MS at most; `canStop` adds Stop alert. `until`
// (ms): the end of the timetable's time for it, carried with it, so a ring
// that comes when nothing about its alert is saved can tell whether it belongs.
// `quiet`: it is already showing; put it again without a sound.
const ringContent = (id, title, body, {repeat = false, timeoutAfter, canStop = false, until, quiet = false} = {}) => {
  const lasts = repeat ? Math.min(FINAL_RING_MS, timeoutAfter ?? FINAL_RING_MS) : timeoutAfter;
  // On iOS notifee refuses a categoryId that is there but undefined.
  const category = repeat ? CATEGORY.FINAL : canStop ? CATEGORY.EARLY : null;
  return {
    id,
    title,
    body,
    data: until ? {until: String(until)} : undefined,
    android: {
      channelId: ALERT_CHANNEL,
      // Pulled down, the whole text ("Get your bags ready.") rather than one line.
      style: {type: AndroidStyle.BIGTEXT, text: html(body)},
      groupId: 'stop-alert-ring',
      category: AndroidCategory.ALARM,
      importance: AndroidImportance.HIGH,
      visibility: AndroidVisibility.PUBLIC,
      loopSound: repeat,
      ongoing: repeat,
      // notifee refuses the key there but undefined.
      ...(quiet ? {onlyAlertOnce: true} : {}),
      // Gone at a tap or "I'm off" straight away, before the app has even
      // started to handle the button (it may not be running).
      autoCancel: true,
      timeoutAfter: lasts > 0 ? lasts : undefined,
      smallIcon: 'ic_stat_bus',
      color: '#C42A2E',
      pressAction: {id: ACTION.OPEN, launchActivity: 'default'},
      actions: repeat
        ? [{title: t('IM_OFF'), pressAction: {id: ACTION.OFF}}]
        : canStop
        ? [{title: t('STOP'), pressAction: {id: ACTION.STOP}}]
        : undefined,
    },
    ios: {...(quiet ? {} : {sound: 'default'}), ...(category ? {categoryId: category} : {})},
  };
};

/** A warning that rings now: a GPS one (RING_ID), or a timetable one under its own id. */
export const ring = async (title, body, {id = RING_ID, ...options} = {}) => {
  await ensureChannels();
  await notifee.displayNotification(ringContent(id, title, body, options));
};

/**
 * A warning set ahead for `timestamp` (ms), which Android or iOS rings even
 * when the app isn't running. `exact` (Alarms & reminders on) rings on time,
 * even in Doze; without it Android rings when it gets round to it.
 */
export const ringAt = async (id, timestamp, title, body, {exact = true, ...options} = {}) => {
  await ensureChannels();
  await notifee.createTriggerNotification(ringContent(id, title, body, options), {
    type: TriggerType.TIMESTAMP,
    timestamp,
    alarmManager: {type: exact ? AlarmType.SET_ALARM_CLOCK : AlarmType.SET_AND_ALLOW_WHILE_IDLE},
  });
};

/** The ids of the warnings set ahead and not rung yet; null when notifee can't say. */
export const pendingRings = () =>
  notifee
    .getTriggerNotificationIds()
    .then(ids => new Set(ids))
    .catch(() => null);

/** Takes every warning away, showing or set ahead. */
export const stopRinging = () =>
  Promise.all([RING_ID, EARLY_ID, FINAL_ID].map(id => notifee.cancelNotification(id).catch(() => {})));

/** Takes these warnings away if they are showing; one set ahead under the same id stays. */
export const clearShown = ids =>
  Promise.all(ids.map(id => Promise.resolve(notifee.cancelDisplayedNotification(id)).catch(() => {})));

/** Takes the timetable's warnings away, showing or set ahead; a GPS warning stays. */
export const cancelTimedRings = () =>
  Promise.all([EARLY_ID, FINAL_ID].map(id => notifee.cancelNotification(id).catch(() => {})));

/** Drops timetable warnings set ahead (all, or those ids); one already showing stays. */
export const unsetTimedRings = (ids = [EARLY_ID, FINAL_ID]) =>
  notifee.cancelTriggerNotifications(ids).catch(() => {});

/** A quiet note, for an alert that had to end on its own. */
export const showNotice = async (title, body) => {
  await ensureChannels();
  await notifee.displayNotification({
    id: NOTICE_ID,
    title,
    body,
    android: {
      channelId: ONGOING_CHANNEL,
      smallIcon: 'ic_stat_bus',
      color: '#C42A2E',
      autoCancel: true,
      pressAction: {id: ACTION.OPEN, launchActivity: 'default'},
    },
  });
};

/** Takes the plain ongoing notification away (the location service's now shows instead). */
export const hidePlain = () => notifee.cancelNotification(PLAIN_ID).catch(() => {});

/**
 * Takes the ongoing notification away, and ends the location service when
 * one runs (`service`): nothing else starts or touches a service.
 */
export const endOngoing = async ({service = false} = {}) => {
  if (service) {
    await notifee.stopForegroundService().catch(() => {});
  }
  await Promise.all([ONGOING_ID, PLAIN_ID].map(id => notifee.cancelNotification(id).catch(() => {})));
};
