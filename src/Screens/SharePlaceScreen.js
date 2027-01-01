/**
 * Share a place — a traveller standing at a public place puts it on
 * Tourkokan: a wadi, a viewpoint, a bus stop, a temple.
 *
 * One scrollable flow in three steps, each opening below the last:
 *   1. Where are you?     a high-accuracy GPS fix, shown on a small map. The
 *                         flow cannot go on while the fix is worse than the
 *                         server's `min_accuracy_m`, because the server would
 *                         only refuse it at the end.
 *   2. Is it one of these? places already within reach. One waiting for
 *                         review can be confirmed instead of added twice; one
 *                         already listed is opened instead.
 *   3. About the place:   name, kind, town, public or private, photos.
 *
 * The server decides whether two people are at the same place, so a submit
 * can come back as a confirmation of somebody else's; the result card says
 * which. Nothing is paid until an admin approves, so the copy only ever
 * promises points "when it's approved".
 *
 * Guests see a sign-in prompt instead of the form: a place is added under an
 * account, and the points go to it.
 */
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  ActivityIndicator,
  Image,
  Linking,
  PermissionsAndroid,
  Platform,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {SystemBars} from 'react-native-edge-to-edge';
import {KeyboardAwareScrollView} from 'react-native-keyboard-aware-scroll-view';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {usePreventRemove} from '@react-navigation/native';
import MapView, {Circle, Marker} from 'react-native-maps';
import Geolocation from '@react-native-community/geolocation';
import * as LocationEnabler from 'react-native-android-location-enabler';
import {launchCamera, launchImageLibrary} from 'react-native-image-picker';
import Ionicons from 'react-native-vector-icons/Ionicons';
import {useTranslation} from 'react-i18next';
import {AWS_URL} from '@env';
import GlobalText from '../Components/Customs/Text';
import CachedImage from '../Components/Customs/CachedImage';
import SignInPrompt from '../Components/Common/SignInPrompt';
import {isGuestUser} from '../Components/Common/GuestGateModal';
import {useAppDialog} from '../Components/Common/AppDialog';
import {C, TONE} from '../Components/Marketplace/theme';
import STRING from '../Services/Constants/STRINGS';
import {backPage, navigateTo} from '../Services/CommonMethods';
import {createLogger} from '../Services/Logger';
import {
  useCommunityOptions,
  useConfirmPlace,
  useNearbyPlaces,
  useSharePlace,
} from '../Services/community';
import {
  EMPTY_DRAFT,
  accuracyMetres,
  betterFix,
  canContinue,
  distanceMetres,
  draftProblem,
  fixFrom,
  fixState,
  groupKinds,
  imageUrl,
  isFreshFix,
  kindGroupKey,
  localName,
  locationErrorKey,
  matchTowns,
  nearbyAction,
  nearestTownId,
  photoProblem,
  poorFixKey,
  pointsFor,
  reasonKey,
  resultCard,
  rulesOf,
} from '../Services/communityPlace';

const log = createLogger('SharePlace');

/** How long one search for a fix may take before we show what it found. */
const LOCATE_MS = 20000;

/**
 * Resized on the phone before it is sent: plenty for a listing, kind to data.
 * A quality under 1 also makes the picker re-encode every photo, which is
 * what lets a HEIC from an Android gallery through (REENCODED_TYPES).
 */
const PICK = {
  mediaType: 'photo',
  maxWidth: 1600,
  maxHeight: 1600,
  quality: 0.8,
  includeBase64: false,
};

const ACCESS = [
  {
    code: 'public',
    icon: 'people-outline',
    title: 'COMMUNITY.ACCESS_PUBLIC',
    hint: 'COMMUNITY.ACCESS_PUBLIC_HINT',
  },
  {
    code: 'private',
    icon: 'lock-closed-outline',
    title: 'COMMUNITY.ACCESS_PRIVATE',
    hint: 'COMMUNITY.ACCESS_PRIVATE_HINT',
  },
];

// ── Pieces ──────────────────────────────────────────────────────────────────

const Pill = ({tone, text}) => {
  const c = TONE[tone] || TONE.pending;
  return (
    <View style={[s.pill, {backgroundColor: c.bg}]}>
      <GlobalText text={text} style={[s.pillTxt, {color: c.fg}]} />
    </View>
  );
};

const Section = ({n, title, hint, done, children}) => (
  <View style={s.section}>
    <View style={s.sectionHead}>
      <View style={[s.stepDot, done && s.stepDotDone]}>
        {done ? (
          <Ionicons name="checkmark" size={13} color={C.white} />
        ) : (
          <GlobalText text={String(n)} style={s.stepNum} />
        )}
      </View>
      <GlobalText text={title} style={s.sectionTitle} />
    </View>
    {!!hint && <GlobalText text={hint} style={s.sectionHint} />}
    {children}
  </View>
);

const Notice = ({tone = 'warn', text, children}) => (
  <View style={[s.notice, tone === 'error' && s.noticeError]}>
    <Ionicons
      name={tone === 'error' ? 'alert-circle' : 'information-circle'}
      size={17}
      color={tone === 'error' ? TONE.rejected.fg : TONE.pending.fg}
    />
    <View style={s.noticeBody}>
      <GlobalText text={text} style={s.noticeTxt} />
      {children}
    </View>
  </View>
);

/**
 * Where the phone says the traveller is, with the circle it might be off by.
 * Read-only: the point is the phone's fix, not something to drag.
 */
const FixMap = ({fix, label}) => {
  // Wide enough that the accuracy circle fits, never closer than a street.
  const delta = Math.max(0.003, ((fix.accuracy || 30) * 5) / 111000);
  const at = {latitude: fix.latitude, longitude: fix.longitude};
  return (
    <View
      style={s.mapWrap}
      pointerEvents="none"
      accessible
      accessibilityLabel={label}>
      {/* Lite mode (Android): a still picture of the map, which is all a
          map that cannot be moved needs, for a fraction of a live one. */}
      <MapView
        style={StyleSheet.absoluteFillObject}
        liteMode
        region={{...at, latitudeDelta: delta, longitudeDelta: delta}}
        scrollEnabled={false}
        zoomEnabled={false}
        rotateEnabled={false}
        pitchEnabled={false}
        toolbarEnabled={false}>
        {fix.accuracy ? (
          <Circle
            center={at}
            radius={fix.accuracy}
            strokeColor="rgba(27,107,123,0.55)"
            fillColor="rgba(27,107,123,0.14)"
          />
        ) : null}
        <Marker coordinate={at} />
      </MapView>
    </View>
  );
};

const NearbyRow = ({place, lang, t, busy, onConfirm, onOpen}) => {
  const action = nearbyAction(place);
  const metres = distanceMetres(place);
  const kinds = (place.categories || [])
    .map(c => localName(c, lang))
    .filter(Boolean)
    .join(' · ');
  const uri = imageUrl(place.image, AWS_URL);
  // A photo that will not load (gone from the bucket, no signal) shows the
  // same placeholder as a place with no photo, not an empty square.
  const [failedUri, setFailedUri] = useState(null);
  const confirmations = Number(place.confirmations) || 0;

  return (
    <View style={s.row}>
      <View style={s.rowTop}>
        {uri && uri !== failedUri ? (
          <CachedImage
            source={{uri}}
            style={s.thumb}
            onError={() => setFailedUri(uri)}
          />
        ) : (
          <View style={[s.thumb, s.thumbEmpty]}>
            <Ionicons name="location-outline" size={20} color={C.oceanMid} />
          </View>
        )}
        <View style={s.rowText}>
          <GlobalText
            text={localName(place, lang)}
            style={s.rowName}
            numberOfLines={2}
          />
          {!!kinds && (
            <GlobalText text={kinds} style={s.rowMeta} numberOfLines={1} />
          )}
          <View style={s.rowBadges}>
            <Pill
              tone={place.status === 'listed' ? 'live' : 'pending'}
              text={t(
                place.status === 'listed'
                  ? 'COMMUNITY.BADGE_LISTED'
                  : 'COMMUNITY.BADGE_PENDING',
              )}
            />
            {metres != null && (
              <GlobalText
                text={t('COMMUNITY.DISTANCE', {m: metres})}
                style={s.rowMeta}
              />
            )}
          </View>
          {place.status === 'pending' && confirmations > 0 && (
            <GlobalText
              text={t('COMMUNITY.CONFIRMATIONS', {count: confirmations})}
              style={s.rowMeta}
            />
          )}
        </View>
      </View>

      {action === 'confirm' && (
        <TouchableOpacity
          style={[s.mainBtn, s.rowBtn, busy && s.btnOff]}
          accessibilityRole="button"
          disabled={busy}
          onPress={() => onConfirm(place)}>
          {busy ? (
            <ActivityIndicator size="small" color={C.white} />
          ) : (
            <Ionicons name="checkmark-circle" size={17} color={C.white} />
          )}
          <GlobalText text={t('COMMUNITY.CONFIRM_IT')} style={s.mainTxt} />
        </TouchableOpacity>
      )}
      {action === 'open' && (
        <TouchableOpacity
          style={[s.ghostBtn, s.rowBtn]}
          accessibilityRole="button"
          onPress={() => onOpen(place)}>
          <GlobalText text={t('COMMUNITY.OPEN_LISTED')} style={s.ghostTxt} />
          <Ionicons name="chevron-forward" size={16} color={C.oceanMid} />
        </TouchableOpacity>
      )}
      {(action === 'mine' || action === 'confirmed') && (
        <View style={s.rowNote}>
          <Ionicons name="checkmark-done" size={15} color={TONE.live.fg} />
          <GlobalText
            text={t(
              action === 'mine'
                ? 'COMMUNITY.YOU_ADDED'
                : 'COMMUNITY.YOU_CONFIRMED',
            )}
            style={s.rowNoteTxt}
          />
        </View>
      )}
    </View>
  );
};

// ── Screen ──────────────────────────────────────────────────────────────────

const SharePlaceScreen = ({navigation}) => {
  const {t, i18n} = useTranslation();
  const lang = i18n.language;
  const insets = useSafeAreaInsets();
  const {show: showDialog, dialog} = useAppDialog();

  const {
    options,
    load: loadOptions,
    loading: optionsLoading,
  } = useCommunityOptions();
  const nearby = useNearbyPlaces();
  const {confirm, confirming} = useConfirmPlace();
  const {submit, submitting} = useSharePlace();

  const rules = useMemo(() => rulesOf(options), [options]);
  const maxPhotos = Number(rules.max_photos) || 3;
  const addPoints = pointsFor(options, 'place_contributed');
  const confirmPoints = pointsFor(options, 'place_confirmed');

  /** null while we look; true shows the sign-in prompt. */
  const [guest, setGuest] = useState(null);
  const [step, setStep] = useState(1);
  const [fix, setFix] = useState(null);
  const [locating, setLocating] = useState(false);
  const [gpsError, setGpsError] = useState(null);
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [kindOpen, setKindOpen] = useState(false);
  const [kindQuery, setKindQuery] = useState('');
  const [townOpen, setTownOpen] = useState(false);
  const [townQuery, setTownQuery] = useState('');
  /** {key, params, listed} — the sentence above the submit button. */
  const [problem, setProblem] = useState(null);
  /** {kind: 'submitted'|'confirmed'|'confirmed_here', place} */
  const [result, setResult] = useState(null);

  const alive = useRef(true);
  const scrollRef = useRef(null);
  const formY = useRef(0);
  const scrollToForm = useRef(false);
  /** The traveller chose a town themselves; stop choosing it for them. */
  const townChosen = useRef(false);
  /** The fix the towns were last asked for with, once step 2 opens. */
  const townsAskedAt = useRef(null);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  /** The limits as they are now, for a search that outlives a render. */
  const rulesNow = useRef(rules);
  useEffect(() => {
    rulesNow.current = rules;
  }, [rules]);

  /** The iPhone search under way: its watch and its time limit. */
  const watching = useRef(null);

  const stopWatching = useCallback(() => {
    const w = watching.current;
    watching.current = null;
    if (w) {
      clearTimeout(w.timer);
      Geolocation.clearWatch(w.watchId);
    }
  }, []);

  // Leaving mid-search turns the GPS off again.
  useEffect(() => stopWatching, [stopWatching]);

  useEffect(() => {
    let on = true;
    isGuestUser()
      .then(g => on && setGuest(g))
      .catch(() => on && setGuest(false));
    return () => {
      on = false;
    };
  }, []);

  // ── Where are you? ────────────────────────────────────────────────────────

  const locate = useCallback(async () => {
    stopWatching();
    setGpsError(null);
    if (Platform.OS === 'android') {
      try {
        const granted = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
        );
        if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
          if (alive.current) {
            setGpsError('COMMUNITY.GPS_DENIED');
          }
          return;
        }
      } catch (e) {
        log.warn('location permission failed', {message: e?.message});
        if (alive.current) {
          setGpsError('COMMUNITY.GPS_FAILED');
        }
        return;
      }
      // A phone with location switched off answers every request with
      // "unavailable"; offer the one-tap switch first, as onboarding does.
      try {
        if (!(await LocationEnabler.isLocationEnabled())) {
          await LocationEnabler.promptForEnableLocationIfNeeded();
        }
      } catch (e) {
        if (alive.current) {
          setGpsError('COMMUNITY.GPS_OFF');
        }
        return;
      }
    }
    if (!alive.current) {
      return;
    }
    setLocating(true);

    if (Platform.OS !== 'ios') {
      Geolocation.getCurrentPosition(
        position => {
          if (!alive.current) {
            return;
          }
          setLocating(false);
          const next = fixFrom(position);
          if (next) {
            setFix(next);
          } else {
            setGpsError('COMMUNITY.GPS_FAILED');
          }
        },
        error => {
          if (!alive.current) {
            return;
          }
          setLocating(false);
          setGpsError(locationErrorKey(error));
        },
        // A fresh, precise fix: a cached one could be from the last place
        // the phone was, and a coarse one is a cell tower, not a bus stop.
        // Android honours maximumAge 0 by asking for a new fix of its own.
        {enableHighAccuracy: true, timeout: LOCATE_MS, maximumAge: 0},
      );
      return;
    }

    // An iPhone answers a one-off request with its very first update, and
    // that is often its last known position (minutes old, from wherever the
    // phone last was) or a rough Wi-Fi guess; maximumAge does not stop
    // either. So watch instead: skip what it knew before we asked, keep the
    // best fix, and stop at the first one good enough to send, or when the
    // time is up with whatever was best.
    const since = Date.now();
    let best = null;
    let lastError = null;
    const finish = refused => {
      stopWatching();
      if (!alive.current) {
        return;
      }
      setLocating(false);
      if (best && !refused) {
        setFix(best);
        return;
      }
      setGpsError(
        lastError ? locationErrorKey(lastError) : 'COMMUNITY.GPS_TIMEOUT',
      );
    };
    const watchId = Geolocation.watchPosition(
      position => {
        const next = fixFrom(position);
        if (!next || !isFreshFix(next, since)) {
          return;
        }
        best = betterFix(best, next);
        if (canContinue(best, rulesNow.current)) {
          finish(false);
        } else if (alive.current) {
          // The map follows the search; the "not accurate enough" notice
          // waits until it is over.
          setFix(best);
        }
      },
      error => {
        lastError = error;
        // A refusal will not change while we wait. Anything else (the phone
        // has not found itself yet) may, so the search goes on.
        if (error?.code === 1) {
          finish(true);
        }
      },
      // distanceFilter 0: the default only reports a move of 100 m, never
      // the same spot measured better.
      {enableHighAccuracy: true, distanceFilter: 0, maximumAge: 0},
    );
    watching.current = {
      watchId,
      timer: setTimeout(() => finish(false), LOCATE_MS),
    };
  }, [stopWatching]);

  // Once we know it is a signed-in account: the rules and kinds, and a fix.
  useEffect(() => {
    if (guest !== false) {
      return;
    }
    nearby.clear();
    loadOptions(null, navigation).then(reason => {
      if (reason === 'sign_in_required' && alive.current) {
        setGuest(true);
      }
    });
    locate();
    // Once per sign-in state; the callbacks are stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guest]);

  const state = fixState(fix, rules);
  const metres = accuracyMetres(fix);
  const poorKey = poorFixKey(fix, Platform.OS);

  const searchNearby = useCallback(
    at =>
      nearby.search(at, navigation).then(reason => {
        if (reason === 'sign_in_required' && alive.current) {
          setGuest(true);
        }
      }),
    [nearby, navigation],
  );

  const goNearby = () => {
    if (!canContinue(fix, rules)) {
      return;
    }
    // The nearby search follows from the step changing (below). The options
    // are asked again with the position: the towns come back nearest-first,
    // and the nearest is chosen for them.
    townsAskedAt.current = fix;
    setStep(2);
    loadOptions(fix, navigation);
  };

  // Step 2 opening, or a refreshed fix after it, asks what is around.
  const lastSearched = useRef(null);
  useEffect(() => {
    if (
      step >= 2 &&
      fix &&
      canContinue(fix, rules) &&
      lastSearched.current !== fix
    ) {
      lastSearched.current = fix;
      searchNearby(fix);
    }
    // Only a new fix should search again, not every render of step 2.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fix, step]);

  const goForm = () => {
    scrollToForm.current = true;
    setStep(3);
  };

  // The nearest town, unless the traveller has picked one. Only from towns
  // asked for with this visit's fix: the store may still hold the towns
  // around wherever the last place was shared.
  useEffect(() => {
    if (townChosen.current || !townsAskedAt.current) {
      return;
    }
    const id = nearestTownId(options?.towns);
    if (id != null) {
      setDraft(d => (d.parent_id === id ? d : {...d, parent_id: id}));
    }
  }, [options]);

  // ── Leaving ───────────────────────────────────────────────────────────────

  const dirty =
    !result &&
    !!(
      draft.name.trim() ||
      draft.mr_name.trim() ||
      draft.description.trim() ||
      draft.photos.length ||
      draft.category_id ||
      draft.access
    );

  // Every way out (the header button, Android's back, the iPhone's swipe)
  // asks before a filled form is thrown away. While it is being sent,
  // leaving no longer loses it: the upload carries on and may arrive, so the
  // question says that instead of "will be lost".
  usePreventRemove(dirty || submitting, ({data}) => {
    // Signed out (a 401 resets to sign-in): the form cannot go anywhere now.
    if (data.action.type === 'RESET') {
      navigation.dispatch(data.action);
      return;
    }
    showDialog(
      submitting
        ? {
            type: 'confirm',
            title: t('COMMUNITY.STILL_SENDING_TITLE'),
            message: t('COMMUNITY.STILL_SENDING_MSG'),
            confirmText: t('COMMUNITY.LEAVE'),
            cancelText: t('COMMUNITY.WAIT'),
            onConfirm: () => navigation.dispatch(data.action),
          }
        : {
            type: 'confirm',
            title: t('COMMUNITY.DISCARD_TITLE'),
            message: t('COMMUNITY.DISCARD_MSG'),
            confirmText: t('COMMUNITY.DISCARD'),
            cancelText: t('COMMUNITY.KEEP'),
            onConfirm: () => navigation.dispatch(data.action),
          },
    );
  });

  const leave = () => backPage(navigation);

  /** A one-button notice, its button in the reader's language. */
  const warn = (title, message) =>
    showDialog({
      type: 'warning',
      title,
      message,
      confirmText: t('COMMUNITY.OK'),
    });

  // ── Is it one of these? ───────────────────────────────────────────────────

  const openListed = place => {
    if (!place?.id) {
      return;
    }
    navigateTo(navigation, STRING.SCREEN.SITE_DETAIL, {
      city: {id: place.id, name: place.name, mr_name: place.mr_name},
    });
  };

  const onConfirm = async place => {
    const r = await confirm(place.id, fix, navigation);
    if (!alive.current) {
      return;
    }
    if (r.ok) {
      setResult({
        kind: 'confirmed_here',
        place: {...place, ...(r.place || {})},
      });
      scrollRef.current?.scrollToPosition?.(0, 0, false);
      return;
    }
    if (!r.reason) {
      return;
    }
    if (r.reason === 'sign_in_required') {
      setGuest(true);
      return;
    }
    warn(t('COMMUNITY.CONFIRM_FAILED'), t(reasonKey(r.reason, 'confirm')));
  };

  // ── About the place ───────────────────────────────────────────────────────

  const setField = (key, value) => {
    setDraft(d => ({...d, [key]: value}));
    setProblem(null);
  };

  const kinds = useMemo(
    () => groupKinds(options?.categories, lang, kindQuery),
    [options, lang, kindQuery],
  );
  const kind =
    (options?.categories || []).find(c => c.id === draft.category_id) || null;

  const towns = useMemo(() => options?.towns || [], [options]);
  const townMatches = useMemo(
    () => matchTowns(towns, townQuery, 8),
    [towns, townQuery],
  );
  const town = towns.find(x => x.id === draft.parent_id) || null;

  const addPhotos = assets => {
    let refused = null;
    const good = [];
    (assets || []).forEach(a => {
      const why = photoProblem(a);
      if (why) {
        refused = refused || why;
      } else if (a?.uri) {
        good.push(a);
      }
    });
    if (good.length) {
      setDraft(d => ({
        ...d,
        photos: [...d.photos, ...good].slice(0, maxPhotos),
      }));
      setProblem(null);
    }
    if (refused) {
      warn(t('COMMUNITY.PHOTOS'), t(refused));
    }
  };

  const fromCamera = async () => {
    if (Platform.OS === 'android') {
      try {
        const granted = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.CAMERA,
        );
        if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
          warn(t('COMMUNITY.PHOTOS'), t('COMMUNITY.CAMERA_DENIED'));
          return;
        }
      } catch (e) {
        log.warn('camera permission failed', {message: e?.message});
        return;
      }
    }
    const res = await launchCamera({...PICK, saveToPhotos: false}).catch(
      () => null,
    );
    if (!res || res.didCancel) {
      return;
    }
    if (res.errorCode) {
      warn(
        t('COMMUNITY.PHOTOS'),
        t(
          res.errorCode === 'permission'
            ? 'COMMUNITY.CAMERA_DENIED'
            : 'COMMUNITY.REASON.UNKNOWN',
        ),
      );
      return;
    }
    addPhotos(res.assets);
  };

  const fromGallery = async () => {
    const room = maxPhotos - draft.photos.length;
    if (room <= 0) {
      return;
    }
    const res = await launchImageLibrary({...PICK, selectionLimit: room}).catch(
      () => null,
    );
    if (!res || res.didCancel || res.errorCode) {
      return;
    }
    addPhotos(res.assets);
  };

  const removePhoto = index =>
    setDraft(d => ({...d, photos: d.photos.filter((_, i) => i !== index)}));

  const onSubmit = async () => {
    const key = draftProblem(draft, rules);
    if (key) {
      setProblem({key, params: {max: maxPhotos}});
      return;
    }
    if (!canContinue(fix, rules)) {
      setProblem({key: reasonKey('inaccurate_location')});
      return;
    }
    setProblem(null);
    const r = await submit(draft, fix, navigation);
    if (!alive.current) {
      return;
    }
    if (r.ok) {
      setResult({kind: r.outcome, place: r.place});
      scrollRef.current?.scrollToPosition?.(0, 0, false);
      return;
    }
    if (!r.reason) {
      return;
    }
    if (r.reason === 'sign_in_required') {
      setGuest(true);
      return;
    }
    const listed = r.reason === 'already_listed' ? r.data?.place || null : null;
    setProblem({
      key: reasonKey(r.reason, 'submit'),
      params: {
        name: listed ? localName(listed, lang) : t('COMMUNITY.THIS_PLACE'),
      },
      listed,
    });
  };

  const startAgain = () => {
    townChosen.current = false;
    townsAskedAt.current = null;
    setResult(null);
    setProblem(null);
    setDraft(EMPTY_DRAFT);
    setKindOpen(false);
    setKindQuery('');
    setTownOpen(false);
    setTownQuery('');
    setFix(null);
    setStep(1);
    lastSearched.current = null;
    nearby.clear();
    locate();
  };

  // ── Render ────────────────────────────────────────────────────────────────

  const header = (
    <View style={[s.header, {paddingTop: insets.top + 8}]}>
      <TouchableOpacity
        style={s.back}
        accessibilityRole="button"
        accessibilityLabel={t('COMMUNITY.BACK')}
        onPress={leave}>
        <Ionicons name="chevron-back" size={20} color={C.white} />
      </TouchableOpacity>
      <GlobalText
        text={t('COMMUNITY.TITLE')}
        style={s.headerTitle}
        numberOfLines={1}
      />
      {guest === false && (
        <TouchableOpacity
          style={s.headerLink}
          accessibilityRole="button"
          onPress={() =>
            navigateTo(navigation, STRING.SCREEN.MY_CONTRIBUTIONS)
          }>
          <Ionicons name="ribbon-outline" size={15} color={C.white} />
          <GlobalText
            text={t('COMMUNITY.MY_CONTRIBUTIONS')}
            style={s.headerLinkTxt}
            numberOfLines={1}
          />
        </TouchableOpacity>
      )}
    </View>
  );

  if (guest !== false) {
    return (
      <View style={s.screen}>
        <SystemBars style="light" />
        {header}
        {guest === null ? (
          <ActivityIndicator style={s.loader} color={C.oceanMid} />
        ) : (
          <SignInPrompt
            navigation={navigation}
            title={t('COMMUNITY.SIGN_IN_TITLE')}
            body={t('COMMUNITY.SIGN_IN_BODY')}
            action={t('COMMUNITY.SIGN_IN_ACTION')}
          />
        )}
      </View>
    );
  }

  const renderResult = () => {
    const place = result.place || {};
    const name = localName(place, lang) || t('COMMUNITY.THIS_PLACE');
    const card = resultCard(result.kind, place, {
      added: addPoints,
      confirmed: confirmPoints,
    });
    const title = t(card.titleKey, {name});
    const lines = card.lines.map(l =>
      l.count != null ? t(l.key, {count: l.count}) : t(l.key),
    );

    return (
      <View style={s.resultCard}>
        <View style={s.resultIcon}>
          <Ionicons
            name={result.kind === 'submitted' ? 'sparkles' : 'people'}
            size={30}
            color={C.white}
          />
        </View>
        <GlobalText text={title} style={s.resultTitle} />
        {!!card.pill && (
          <View style={s.resultPlace}>
            <GlobalText text={name} style={s.resultName} numberOfLines={2} />
            <Pill tone={card.pill.tone} text={t(card.pill.key)} />
          </View>
        )}
        {lines.map(line => (
          <GlobalText key={line} text={line} style={s.resultLine} />
        ))}
        <TouchableOpacity
          style={[s.mainBtn, s.resultBtn]}
          accessibilityRole="button"
          onPress={() => navigation.replace(STRING.SCREEN.MY_CONTRIBUTIONS)}>
          <Ionicons name="ribbon-outline" size={17} color={C.white} />
          <GlobalText
            text={t('COMMUNITY.SEE_CONTRIBUTIONS')}
            style={s.mainTxt}
          />
        </TouchableOpacity>
        <TouchableOpacity
          style={[s.ghostBtn, s.resultBtn]}
          accessibilityRole="button"
          onPress={startAgain}>
          <Ionicons name="add-circle-outline" size={17} color={C.oceanMid} />
          <GlobalText text={t('COMMUNITY.SHARE_ANOTHER')} style={s.ghostTxt} />
        </TouchableOpacity>
      </View>
    );
  };

  const renderWhere = () => (
    <Section
      n={1}
      title={t('COMMUNITY.STEP_WHERE')}
      hint={step === 1 ? t('COMMUNITY.STEP_WHERE_HINT') : null}
      done={step > 1}>
      {fix ? (
        <FixMap fix={fix} label={t('COMMUNITY.MAP_LABEL')} />
      ) : (
        <View style={s.mapEmpty}>
          {locating ? (
            <ActivityIndicator color={C.oceanMid} />
          ) : (
            <Ionicons name="navigate-outline" size={26} color={C.textLight} />
          )}
        </View>
      )}

      <View style={s.accRow}>
        {locating ? (
          <GlobalText text={t('COMMUNITY.LOCATING')} style={s.accTxt} />
        ) : fix ? (
          <View style={s.accState}>
            <Ionicons
              name={state === 'good' ? 'checkmark-circle' : 'warning'}
              size={16}
              color={state === 'good' ? TONE.live.fg : TONE.pending.fg}
            />
            <GlobalText
              text={
                metres != null
                  ? t('COMMUNITY.ACCURACY', {m: metres})
                  : t('COMMUNITY.ACCURACY_NONE')
              }
              style={s.accTxt}
            />
          </View>
        ) : (
          <View style={s.accState} />
        )}
        <TouchableOpacity
          style={[s.refresh, locating && s.btnOff]}
          accessibilityRole="button"
          disabled={locating}
          onPress={locate}>
          <Ionicons name="refresh" size={15} color={C.oceanMid} />
          <GlobalText text={t('COMMUNITY.REFRESH')} style={s.refreshTxt} />
        </TouchableOpacity>
      </View>

      {!!gpsError && <Notice tone="error" text={t(gpsError)} />}
      {!locating && state === 'poor' && (
        <Notice text={t(poorKey, {m: metres, limit: rules.min_accuracy_m})}>
          {poorKey === 'COMMUNITY.PRECISE_OFF' && (
            <TouchableOpacity
              accessibilityRole="button"
              onPress={() => Linking.openSettings().catch(() => {})}>
              <GlobalText text={t('COMMUNITY.OPEN_SETTINGS')} style={s.link} />
            </TouchableOpacity>
          )}
        </Notice>
      )}

      {step === 1 && (
        <TouchableOpacity
          style={[s.mainBtn, s.stepBtn, state !== 'good' && s.btnOff]}
          accessibilityRole="button"
          accessibilityState={{disabled: state !== 'good'}}
          disabled={state !== 'good'}
          onPress={goNearby}>
          <GlobalText text={t('COMMUNITY.CONTINUE')} style={s.mainTxt} />
          <Ionicons name="arrow-forward" size={17} color={C.white} />
        </TouchableOpacity>
      )}
    </Section>
  );

  const renderNearby = () => (
    <Section
      n={2}
      title={t('COMMUNITY.STEP_NEARBY')}
      hint={t('COMMUNITY.STEP_NEARBY_HINT', {m: rules.nearby_radius_m})}
      done={step > 2}>
      {nearby.loading ? (
        <View style={s.loadingRow}>
          <ActivityIndicator size="small" color={C.oceanMid} />
          <GlobalText text={t('COMMUNITY.NEARBY_LOADING')} style={s.muted} />
        </View>
      ) : nearby.failed ? (
        <Notice tone="error" text={t('COMMUNITY.NEARBY_FAILED')}>
          <TouchableOpacity
            accessibilityRole="button"
            onPress={() => searchNearby(fix)}>
            <GlobalText text={t('COMMUNITY.TRY_AGAIN')} style={s.link} />
          </TouchableOpacity>
        </Notice>
      ) : nearby.places.length === 0 ? (
        <GlobalText
          text={t('COMMUNITY.NEARBY_NONE', {m: rules.nearby_radius_m})}
          style={s.muted}
        />
      ) : (
        nearby.places.map(p => (
          <NearbyRow
            key={p.id}
            place={p}
            lang={lang}
            t={t}
            busy={!!confirming[p.id]}
            onConfirm={onConfirm}
            onOpen={openListed}
          />
        ))
      )}

      {step === 2 && !nearby.loading && (
        <TouchableOpacity
          style={[s.ghostBtn, s.stepBtn]}
          accessibilityRole="button"
          onPress={goForm}>
          <Ionicons name="add-circle-outline" size={17} color={C.oceanMid} />
          <GlobalText text={t('COMMUNITY.NEW_PLACE')} style={s.ghostTxt} />
        </TouchableOpacity>
      )}
    </Section>
  );

  /** The pickers' stand-in while the options load, or when they could not. */
  const optionsState = loadingKey =>
    optionsLoading ? (
      <View style={s.loadingRow}>
        <ActivityIndicator size="small" color={C.oceanMid} />
        <GlobalText text={t(loadingKey)} style={s.muted} />
      </View>
    ) : (
      <Notice tone="error" text={t('COMMUNITY.OPTIONS_FAILED')}>
        <TouchableOpacity
          accessibilityRole="button"
          onPress={() => loadOptions(townsAskedAt.current, navigation)}>
          <GlobalText text={t('COMMUNITY.TRY_AGAIN')} style={s.link} />
        </TouchableOpacity>
      </Notice>
    );

  const renderKindPicker = () => (
    <View style={s.field}>
      <GlobalText text={t('COMMUNITY.KIND')} style={s.label} />
      <TouchableOpacity
        style={[s.input, s.picker]}
        accessibilityRole="button"
        accessibilityState={{expanded: kindOpen}}
        onPress={() => setKindOpen(o => !o)}>
        <GlobalText
          text={kind ? localName(kind, lang) : t('COMMUNITY.KIND_PICK')}
          style={[s.pickerTxt, !kind && s.placeholder]}
          numberOfLines={1}
        />
        <Ionicons
          name={kindOpen ? 'chevron-up' : 'chevron-down'}
          size={16}
          color={C.textLight}
        />
      </TouchableOpacity>
      {kindOpen && (
        <View style={s.panel}>
          {!options ? (
            optionsState('COMMUNITY.KIND_LOADING')
          ) : (
            <>
              <TextInput
                style={s.search}
                value={kindQuery}
                onChangeText={setKindQuery}
                placeholder={t('COMMUNITY.KIND_SEARCH')}
                placeholderTextColor={C.textLight}
                autoCorrect={false}
              />
              {kinds.length === 0 && (
                <GlobalText
                  text={t('COMMUNITY.KIND_NONE', {q: kindQuery.trim()})}
                  style={s.muted}
                />
              )}
              {kinds.map(g => (
                <View key={g.group} style={s.group}>
                  <GlobalText
                    text={t(kindGroupKey(g.group))}
                    style={s.groupTitle}
                  />
                  <View style={s.chips}>
                    {g.items.map(c => {
                      const on = c.id === draft.category_id;
                      return (
                        <TouchableOpacity
                          key={c.id}
                          style={[s.chip, on && s.chipOn]}
                          accessibilityRole="button"
                          accessibilityState={{selected: on}}
                          onPress={() => {
                            setField('category_id', c.id);
                            setKindOpen(false);
                            setKindQuery('');
                          }}>
                          <GlobalText
                            text={localName(c, lang)}
                            style={[s.chipTxt, on && s.chipTxtOn]}
                          />
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              ))}
            </>
          )}
        </View>
      )}
    </View>
  );

  const renderTownPicker = () => (
    <View style={s.field}>
      <GlobalText text={t('COMMUNITY.TOWN')} style={s.label} />
      {town && !townOpen ? (
        <TouchableOpacity
          style={[s.input, s.picker]}
          accessibilityRole="button"
          onPress={() => setTownOpen(true)}>
          <Ionicons name="location" size={16} color={C.oceanMid} />
          <GlobalText
            text={localName(town, lang)}
            style={s.pickerTxt}
            numberOfLines={1}
          />
          {town.distance_km != null && (
            <GlobalText
              text={t('COMMUNITY.TOWN_KM', {km: town.distance_km})}
              style={s.muted}
            />
          )}
          <GlobalText text={t('COMMUNITY.TOWN_CHANGE')} style={s.link} />
        </TouchableOpacity>
      ) : (
        <View style={s.panel}>
          {towns.length === 0 ? (
            optionsState('COMMUNITY.TOWN_LOADING')
          ) : (
            <>
              <TextInput
                style={s.search}
                value={townQuery}
                onChangeText={setTownQuery}
                placeholder={t('COMMUNITY.TOWN_SEARCH')}
                placeholderTextColor={C.textLight}
                autoCorrect={false}
                autoCapitalize="words"
              />
              {townMatches.map(x => (
                <TouchableOpacity
                  key={x.id}
                  style={s.townRow}
                  accessibilityRole="button"
                  onPress={() => {
                    townChosen.current = true;
                    setField('parent_id', x.id);
                    setTownOpen(false);
                    setTownQuery('');
                  }}>
                  <GlobalText
                    text={localName(x, lang)}
                    style={s.townName}
                    numberOfLines={1}
                  />
                  {x.distance_km != null && (
                    <GlobalText
                      text={t('COMMUNITY.TOWN_KM', {km: x.distance_km})}
                      style={s.muted}
                    />
                  )}
                </TouchableOpacity>
              ))}
              {townMatches.length === 0 && !!townQuery.trim() && (
                <GlobalText
                  text={t('COMMUNITY.TOWN_NONE', {q: townQuery.trim()})}
                  style={s.muted}
                />
              )}
            </>
          )}
        </View>
      )}
      {!!town && !townChosen.current && town.distance_km != null && (
        <GlobalText text={t('COMMUNITY.TOWN_HINT')} style={s.hint} />
      )}
    </View>
  );

  const renderForm = () => (
    <View
      onLayout={e => {
        formY.current = e.nativeEvent.layout.y;
        if (scrollToForm.current) {
          scrollToForm.current = false;
          scrollRef.current?.scrollToPosition?.(0, formY.current, true);
        }
      }}>
      <Section n={3} title={t('COMMUNITY.STEP_ABOUT')}>
        <View style={s.field}>
          <GlobalText text={t('COMMUNITY.NAME')} style={s.label} />
          <TextInput
            style={s.input}
            value={draft.name}
            onChangeText={v => setField('name', v)}
            placeholder={t('COMMUNITY.NAME_PH')}
            placeholderTextColor={C.textLight}
            maxLength={100}
          />
        </View>

        <View style={s.field}>
          <GlobalText text={t('COMMUNITY.MR_NAME')} style={s.label} />
          <TextInput
            style={s.input}
            value={draft.mr_name}
            onChangeText={v => setField('mr_name', v)}
            placeholder={t('COMMUNITY.MR_NAME_PH')}
            placeholderTextColor={C.textLight}
            maxLength={100}
          />
        </View>

        {renderKindPicker()}
        {renderTownPicker()}

        <View style={s.field}>
          <GlobalText text={t('COMMUNITY.ACCESS')} style={s.label} />
          {ACCESS.map(a => {
            const on = draft.access === a.code;
            return (
              <TouchableOpacity
                key={a.code}
                style={[s.choice, on && s.choiceOn]}
                accessibilityRole="radio"
                accessibilityState={{checked: on}}
                onPress={() => setField('access', a.code)}>
                <Ionicons
                  name={on ? 'radio-button-on' : 'radio-button-off'}
                  size={20}
                  color={on ? C.oceanMid : C.textLight}
                />
                <View style={s.choiceText}>
                  <View style={s.choiceHead}>
                    <Ionicons name={a.icon} size={15} color={C.oceanDeep} />
                    <GlobalText text={t(a.title)} style={s.choiceTitle} />
                  </View>
                  <GlobalText text={t(a.hint)} style={s.choiceHint} />
                </View>
              </TouchableOpacity>
            );
          })}
        </View>

        <View style={s.field}>
          <GlobalText text={t('COMMUNITY.DESCRIPTION')} style={s.label} />
          <TextInput
            style={[s.input, s.textArea]}
            value={draft.description}
            onChangeText={v => setField('description', v)}
            placeholder={t('COMMUNITY.DESCRIPTION_PH')}
            placeholderTextColor={C.textLight}
            multiline
            maxLength={1000}
            textAlignVertical="top"
          />
        </View>

        <View style={s.field}>
          <GlobalText text={t('COMMUNITY.PHOTOS')} style={s.label} />
          <GlobalText
            text={t('COMMUNITY.PHOTOS_HINT', {max: maxPhotos})}
            style={s.hint}
          />
          {draft.photos.length > 0 && (
            <View style={s.photoRow}>
              {draft.photos.map((p, i) => (
                <View key={`${p.uri}-${i}`} style={s.photo}>
                  <Image source={{uri: p.uri}} style={s.photoImg} />
                  <TouchableOpacity
                    style={s.photoRemove}
                    accessibilityRole="button"
                    accessibilityLabel={t('COMMUNITY.PHOTO_REMOVE')}
                    hitSlop={{top: 8, bottom: 8, left: 8, right: 8}}
                    onPress={() => removePhoto(i)}>
                    <Ionicons name="close" size={14} color={C.white} />
                  </TouchableOpacity>
                </View>
              ))}
            </View>
          )}
          {draft.photos.length < maxPhotos && (
            <View style={s.photoBtns}>
              <TouchableOpacity
                style={s.ghostBtn}
                accessibilityRole="button"
                onPress={fromCamera}>
                <Ionicons name="camera-outline" size={17} color={C.oceanMid} />
                <GlobalText
                  text={t('COMMUNITY.PHOTO_CAMERA')}
                  style={s.ghostTxt}
                />
              </TouchableOpacity>
              <TouchableOpacity
                style={s.ghostBtn}
                accessibilityRole="button"
                onPress={fromGallery}>
                <Ionicons name="images-outline" size={17} color={C.oceanMid} />
                <GlobalText
                  text={t('COMMUNITY.PHOTO_GALLERY')}
                  style={s.ghostTxt}
                />
              </TouchableOpacity>
            </View>
          )}
        </View>

        <TouchableOpacity
          style={s.vendorLine}
          accessibilityRole="link"
          onPress={() => navigateTo(navigation, STRING.SCREEN.BECOME_VENDOR)}>
          <Ionicons name="storefront-outline" size={15} color={C.textLight} />
          <GlobalText text={t('COMMUNITY.VENDOR_LINE')} style={s.muted} />
          <GlobalText text={t('COMMUNITY.VENDOR_LINK')} style={s.link} />
        </TouchableOpacity>

        {!!problem && (
          <Notice tone="error" text={t(problem.key, problem.params)}>
            {!!problem.listed && (
              <TouchableOpacity
                accessibilityRole="button"
                onPress={() => openListed(problem.listed)}>
                <GlobalText
                  text={t('COMMUNITY.OPEN_PLACE', {
                    name: localName(problem.listed, lang),
                  })}
                  style={s.link}
                />
              </TouchableOpacity>
            )}
          </Notice>
        )}

        <TouchableOpacity
          style={[s.mainBtn, s.stepBtn, submitting && s.btnOff]}
          accessibilityRole="button"
          disabled={submitting}
          onPress={onSubmit}>
          {submitting ? (
            <ActivityIndicator size="small" color={C.white} />
          ) : (
            <Ionicons name="paper-plane" size={16} color={C.white} />
          )}
          <GlobalText
            text={t(submitting ? 'COMMUNITY.SUBMITTING' : 'COMMUNITY.SUBMIT')}
            style={s.mainTxt}
          />
        </TouchableOpacity>
      </Section>
    </View>
  );

  return (
    <View style={s.screen}>
      <SystemBars style="light" />
      {header}
      <KeyboardAwareScrollView
        ref={scrollRef}
        style={s.scroll}
        contentContainerStyle={[s.content, {paddingBottom: insets.bottom + 32}]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        enableOnAndroid
        extraScrollHeight={24}
        keyboardOpeningTime={0}>
        {result ? (
          renderResult()
        ) : (
          <>
            <View style={s.intro}>
              <GlobalText text={t('COMMUNITY.INTRO')} style={s.introTxt} />
              <GlobalText
                text={
                  addPoints
                    ? t('COMMUNITY.POINTS_ON_APPROVAL', {count: addPoints})
                    : t('COMMUNITY.POINTS_ON_APPROVAL_NONE')
                }
                style={s.introPoints}
              />
            </View>
            {renderWhere()}
            {step >= 2 && renderNearby()}
            {step >= 3 && renderForm()}
          </>
        )}
      </KeyboardAwareScrollView>
      {dialog}
    </View>
  );
};

const s = StyleSheet.create({
  screen: {flex: 1, backgroundColor: C.cream},
  loader: {marginTop: 40},

  header: {
    backgroundColor: C.oceanDeep,
    paddingHorizontal: 16,
    paddingBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  back: {
    width: 38,
    height: 38,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  headerTitle: {
    flex: 1,
    fontSize: 17,
    fontWeight: '800',
    color: C.white,
    textAlign: 'left',
  },
  headerLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    maxWidth: '48%',
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  headerLinkTxt: {fontSize: 12.5, fontWeight: '700', color: C.white},

  scroll: {flex: 1},
  content: {padding: 16, gap: 14},

  intro: {
    padding: 14,
    borderRadius: 16,
    backgroundColor: C.sandPale,
    borderWidth: 1,
    borderColor: 'rgba(196,151,42,0.25)',
    gap: 4,
  },
  introTxt: {
    fontSize: 14,
    lineHeight: 20,
    color: C.textDark,
    textAlign: 'left',
  },
  introPoints: {
    fontSize: 13,
    fontWeight: '700',
    color: '#8B6914',
    textAlign: 'left',
  },

  section: {
    padding: 14,
    borderRadius: 18,
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.line,
    gap: 12,
  },
  sectionHead: {flexDirection: 'row', alignItems: 'center', gap: 10},
  stepDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: C.oceanMid,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepDotDone: {backgroundColor: TONE.live.fg},
  stepNum: {fontSize: 12, fontWeight: '800', color: C.white},
  sectionTitle: {
    flex: 1,
    fontSize: 16,
    fontWeight: '800',
    color: C.oceanDeep,
    textAlign: 'left',
  },
  sectionHint: {
    fontSize: 13,
    lineHeight: 18,
    color: C.textMid,
    textAlign: 'left',
  },

  mapWrap: {
    height: 170,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: C.oceanFoam,
  },
  mapEmpty: {
    height: 170,
    borderRadius: 14,
    backgroundColor: 'rgba(27,107,123,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },

  accRow: {flexDirection: 'row', alignItems: 'center', gap: 10},
  accState: {flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6},
  accTxt: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '600',
    color: C.textDark,
    textAlign: 'left',
  },
  refresh: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: C.line,
  },
  refreshTxt: {fontSize: 12.5, fontWeight: '700', color: C.oceanMid},

  notice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 12,
    borderRadius: 12,
    backgroundColor: TONE.pending.bg,
  },
  noticeError: {backgroundColor: TONE.rejected.bg},
  noticeBody: {flex: 1, gap: 6},
  noticeTxt: {
    fontSize: 13,
    lineHeight: 18,
    color: C.textDark,
    textAlign: 'left',
  },

  loadingRow: {flexDirection: 'row', alignItems: 'center', gap: 8},
  muted: {fontSize: 12.5, color: C.textLight, textAlign: 'left'},
  hint: {fontSize: 12, lineHeight: 17, color: C.textLight, textAlign: 'left'},
  link: {fontSize: 13, fontWeight: '700', color: C.oceanMid},

  row: {
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: C.line,
    gap: 10,
  },
  rowTop: {flexDirection: 'row', gap: 10},
  thumb: {width: 54, height: 54, borderRadius: 10},
  thumbEmpty: {
    backgroundColor: 'rgba(27,107,123,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowText: {flex: 1, minWidth: 0, gap: 3},
  rowName: {
    fontSize: 14.5,
    fontWeight: '800',
    color: C.textDark,
    textAlign: 'left',
  },
  rowMeta: {fontSize: 12, color: C.textLight, textAlign: 'left'},
  rowBadges: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  rowBtn: {flex: 0},
  rowNote: {flexDirection: 'row', alignItems: 'center', gap: 6},
  rowNoteTxt: {fontSize: 12.5, fontWeight: '600', color: TONE.live.fg},

  pill: {paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999},
  pillTxt: {fontSize: 11, fontWeight: '700'},

  field: {gap: 6},
  label: {fontSize: 13, fontWeight: '700', color: C.textMid, textAlign: 'left'},
  input: {
    minHeight: 46,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.12)',
    backgroundColor: C.white,
    paddingHorizontal: 12,
    fontSize: 14.5,
    color: C.textDark,
  },
  textArea: {minHeight: 96, paddingTop: 10},
  picker: {flexDirection: 'row', alignItems: 'center', gap: 8},
  pickerTxt: {flex: 1, fontSize: 14.5, color: C.textDark, textAlign: 'left'},
  placeholder: {color: C.textLight},

  panel: {
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.line,
    backgroundColor: C.cream,
    gap: 10,
  },
  search: {
    height: 42,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.1)',
    backgroundColor: C.white,
    paddingHorizontal: 10,
    fontSize: 14,
    color: C.textDark,
  },
  group: {gap: 6},
  groupTitle: {
    fontSize: 11.5,
    fontWeight: '800',
    color: C.textLight,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    textAlign: 'left',
  },
  chips: {flexDirection: 'row', flexWrap: 'wrap', gap: 7},
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.12)',
    backgroundColor: C.white,
  },
  chipOn: {backgroundColor: C.oceanMid, borderColor: C.oceanMid},
  chipTxt: {fontSize: 13, fontWeight: '600', color: C.textMid},
  chipTxtOn: {color: C.white},

  townRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 9,
    paddingHorizontal: 4,
    borderBottomWidth: 1,
    borderBottomColor: C.line,
  },
  townName: {flex: 1, fontSize: 14, color: C.textDark, textAlign: 'left'},

  choice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.12)',
  },
  choiceOn: {borderColor: C.oceanMid, backgroundColor: 'rgba(27,107,123,0.06)'},
  choiceText: {flex: 1, gap: 2},
  choiceHead: {flexDirection: 'row', alignItems: 'center', gap: 6},
  choiceTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: C.textDark,
    textAlign: 'left',
  },
  choiceHint: {
    fontSize: 12.5,
    lineHeight: 17,
    color: C.textMid,
    textAlign: 'left',
  },

  photoRow: {flexDirection: 'row', gap: 10, flexWrap: 'wrap'},
  photo: {width: 92, height: 92, borderRadius: 12, overflow: 'hidden'},
  photoImg: {width: '100%', height: '100%'},
  photoRemove: {
    position: 'absolute',
    top: 5,
    right: 5,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoBtns: {flexDirection: 'row', gap: 10},

  vendorLine: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },

  mainBtn: {
    flex: 1,
    minHeight: 46,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: C.oceanMid,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  mainTxt: {fontSize: 14.5, fontWeight: '700', color: C.white},
  ghostBtn: {
    flex: 1,
    minHeight: 46,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: C.line,
    backgroundColor: C.white,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  ghostTxt: {fontSize: 14, fontWeight: '700', color: C.oceanMid},
  stepBtn: {flex: 0},
  btnOff: {opacity: 0.45},

  resultCard: {
    padding: 20,
    borderRadius: 20,
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.line,
    alignItems: 'center',
    gap: 10,
  },
  resultIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: C.forestMid,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resultTitle: {
    fontSize: 19,
    fontWeight: '800',
    color: C.oceanDeep,
    textAlign: 'center',
  },
  resultPlace: {alignItems: 'center', gap: 6},
  resultName: {
    fontSize: 15,
    fontWeight: '700',
    color: C.textDark,
    textAlign: 'center',
  },
  resultLine: {
    fontSize: 14,
    lineHeight: 20,
    color: C.textMid,
    textAlign: 'center',
  },
  resultBtn: {flex: 0, alignSelf: 'stretch', marginTop: 4},
});

export default SharePlaceScreen;
