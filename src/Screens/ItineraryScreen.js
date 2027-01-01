/**
 * The finished trip, day by day.
 *
 * One screen holds the whole arrival: it generates on mount, shows progress
 * while it waits, then the plan — or a refusal with the one action that fixes
 * it. Splitting those into separate screens would mean a back stack where
 * "back" from a failure lands on a spinner.
 *
 * Every fact rendered here came from our own rows. The model chose the order
 * and wrote the notes; names, phone numbers and bus times were attached by the
 * server afterwards, so nothing on this screen is something a model said.
 *
 * A plan can be edited here too: the pencil turns the days into a list the
 * traveller rearranges — move up or down, to another day, remove, add, set
 * times — held as a draft on the phone and saved in one request. The server
 * rebuilds the legs and bus times from the saved order (see tripEdit.js).
 */
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import {GestureHandlerRootView} from 'react-native-gesture-handler';
import DraggableFlatList, {
  ScaleDecorator,
} from 'react-native-draggable-flatlist';
import {SystemBars} from 'react-native-edge-to-edge';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import Ionicons from 'react-native-vector-icons/Ionicons';
import {useTranslation} from 'react-i18next';
import {useSelector} from 'react-redux';
import GlobalText from '../Components/Customs/Text';
import TripStopCard from '../Components/Trip/TripStopCard';
import TripDayMap from '../Components/Trip/TripDayMap';
import TripWholeList from '../Components/Trip/TripWholeList';
import TripWholeMap from '../Components/Trip/TripWholeMap';
import KeptMap from '../Components/Common/KeptMap';
import {
  AddPlaceSheet,
  StopActionsSheet,
  TimesSheet,
} from '../Components/Trip/PlanEditor';
import {C} from '../Components/Marketplace/theme';
import {formatClock, navigateTo} from '../Services/CommonMethods';
import {
  isShortWalk,
  useTripAddable,
  useTripEditor,
  useTripPlanner,
  useTripRoads,
} from '../Services/trip';
import {
  addStop,
  canAdd,
  canDrag,
  canMoveTo,
  canRemove,
  dayPastMidnight,
  daysByPlace,
  earliestArrive,
  isChanged,
  moveToDay,
  moveWithin,
  removeStop,
  sameOrder,
  setTimes,
  sightCount,
  toDraft,
  toPayload,
  viewOf,
} from '../Services/tripEdit';
import {formatDuration, withRoadKm} from '../Services/tripMap';
import {tripReturn} from '../Services/tripAccount';

/** Waiting for one sheet to close before the next opens; iOS drops a second modal presented mid-dismiss. */
const SHEET_HANDOFF_MS = 350;

// ── Pieces ──────────────────────────────────────────────────────────────────

/**
 * How the traveller got here, as the first row of day one.
 *
 * The server names the first bus that leaves after they land, or — when the
 * day's last one has already gone — tomorrow's first, flagged `tomorrow`.
 * That one has to say so: printed plainly, a 09:20 bus under a 10:30 arrival
 * reads as a connection they have already missed.
 */
const Arrival = ({arrival}) => {
  const {t} = useTranslation();
  const bus = arrival.onward;
  // A trip saved without an arrival time said "You arrive at Kankavli
  // Railway Station," — the sentence with the time cut off the end.
  const at = formatClock(arrival.at, t);
  const busText = bus
    ? t(bus.tomorrow ? 'TRIP.BUS_LEG_TOMORROW' : 'TRIP.BUS_LEG', {
        depart: formatClock(bus.depart, t),
        route: bus.route_no,
      })
    : null;

  return (
    <View style={s.arrival}>
      <Ionicons name="enter-outline" size={18} color={C.oceanMid} />
      <View style={s.arrivalBody}>
        <GlobalText
          style={s.arrivalTitle}
          text={
            !arrival.from
              ? t('TRIP.ARRIVE_BY_ROAD')
              : at
              ? t('TRIP.ARRIVE_AT_PLACE', {place: arrival.from, at})
              : t('TRIP.ARRIVE_AT_PLACE_NO_TIME', {place: arrival.from})
          }
        />
        {busText ? <GlobalText style={s.arrivalBus} text={busText} /> : null}
      </View>
    </View>
  );
};

/**
 * Travel between two stops. A bus line is only drawn when the server found a
 * real service in route_stops — otherwise it says road, rather than implying a
 * connection that does not run.
 */
const Leg = ({leg, onOpen}) => {
  const {t} = useTranslation();

  // Two places the traveller has just put next to each other: a road
  // estimate until the plan is saved and the server finds the buses.
  if (leg.estimate) {
    return (
      <View style={s.leg}>
        <Ionicons name="time-outline" size={16} color={C.textLight} />
        <GlobalText
          style={[s.legTxt, s.legTxtEstimate]}
          text={t('TRIP.EDIT_LEG_ESTIMATE', {
            time: formatDuration(leg.minutes, t),
          })}
        />
      </View>
    );
  }

  const bus = leg.bus && leg.bus.length ? leg.bus[0] : null;
  const walk = isShortWalk(leg);

  let text = t('TRIP.BY_ROAD', {km: leg.distance_km});
  if (bus) {
    text = t('TRIP.BUS_LEG', {
      depart: formatClock(bus.depart, t),
      route: bus.route_no,
    });
  } else if (walk) {
    text = t('TRIP.SHORT_WALK');
  }

  let icon = 'car-outline';
  if (bus) {
    icon = 'bus-outline';
  } else if (walk) {
    icon = 'walk-outline';
  }

  return (
    <TouchableOpacity
      style={s.leg}
      onPress={onOpen}
      activeOpacity={0.75}
      accessibilityRole="button"
      accessibilityLabel={t('TRIP.TRAVEL_OPTIONS')}>
      <Ionicons name={icon} size={16} color={bus ? C.oceanMid : C.textLight} />
      <GlobalText style={[s.legTxt, !!bus && s.legTxtBus]} text={text} />
      <Ionicons name="chevron-forward" size={13} color={C.textLight} />
    </TouchableOpacity>
  );
};

const Generating = () => {
  const {t} = useTranslation();

  const steps = [
    {key: 'STEP_PLACES', done: true},
    {key: 'STEP_BUSES', done: true},
    {key: 'STEP_DAYS', active: true},
    {key: 'STEP_CONTACTS'},
  ];

  return (
    <View style={s.center}>
      <View style={s.bigIcon}>
        <Ionicons name="paper-plane-outline" size={42} color={C.oceanFoam} />
      </View>
      <GlobalText
        text={t('TRIP.GENERATING_TITLE')}
        style={s.centerTitleLight}
      />
      <GlobalText text={t('TRIP.GENERATING_BODY')} style={s.centerBodyLight} />

      <View style={s.steps}>
        {steps.map(step => (
          <View key={step.key} style={s.step}>
            {step.done ? (
              <View style={s.stepDone}>
                <Ionicons name="checkmark" size={14} color={C.oceanDeep} />
              </View>
            ) : step.active ? (
              <ActivityIndicator size="small" color={C.oceanFoam} />
            ) : (
              <View style={s.stepTodo} />
            )}
            <GlobalText
              text={t(`TRIP.${step.key}`)}
              style={[s.stepTxt, !step.done && !step.active && s.stepTxtOff]}
            />
          </View>
        ))}
      </View>

      <GlobalText text={t('TRIP.NOTHING_CHARGED')} style={s.reassure} />
    </View>
  );
};

/**
 * One refusal, one action that fixes it.
 *
 * `signInReturn` is where a sign-in started from here comes back to. The
 * review screen tells a guest to sign in before they get this far, but an
 * older backend cannot always say who needs to, and this is the backstop.
 */
const Problem = ({
  reason,
  retryAfter,
  retryScope,
  onRetry,
  onEdit,
  navigation,
  signInReturn,
}) => {
  const {t} = useTranslation();

  /**
   * Retry-After in whole minutes, rounded up — "1 minute" is honest for 40
   * seconds in a way "0 minutes" is not. Null when the server sent no header,
   * and then the screen simply omits the countdown rather than inventing one.
   */
  const waitMins =
    retryAfter != null && retryAfter > 0 ? Math.ceil(retryAfter / 60) : null;

  /**
   * The wait, in a unit a person would use.
   *
   * A daily limit's Retry-After is up to 86400 seconds, and this used to be
   * rendered as minutes — so the screen said "give it a minute" and then
   * printed 1440 of them. Anything from an hour up is said in hours, and the
   * daily limit says tomorrow, because that is what it means.
   */
  const wait = () => {
    if (retryScope === 'day') {
      return t('TRIP.RATE_TOMORROW');
    }
    if (waitMins == null) {
      return null;
    }
    if (waitMins >= 60) {
      return t('TRIP.RATE_HOURS', {hours: Math.ceil(waitMins / 60)});
    }

    return t('TRIP.BUS_DURATION', {mins: waitMins});
  };

  const copy = {
    // 429 from Laravel's throttle, which answers before the controller runs.
    // The reassurance is the point: a traveller who has just been refused
    // assumes it cost them something, and it did not.
    rate_limited: {
      icon: 'time-outline',
      title: t('TRIP.RATE_TITLE'),
      body: t('TRIP.RATE_BODY') + (wait() ? `\n\n${wait()}` : ''),
      cta: t('TRIP.RATE_CTA'),
      action: () => navigation.navigate(t('SCREEN.MY_TRIPS')),
      hint: t('TRIP.RATE_NOTE'),
    },
    // Logged in but unverified. SCREEN.EMAIL takes the address and sends the
    // code; it is registered inside the logged-in group, which is where a
    // traveller seeing this already is.
    // More places than the days can hold. The planner refuses before it
    // spends anything, so there is nothing to reassure them about — just the
    // two ways out.
    cart_too_big: {
      icon: 'remove-circle-outline',
      title: t('TRIP.TOO_MANY_TITLE'),
      body: t('TRIP.TOO_MANY_BODY'),
      cta: t('TRIP.EDIT_PLACES'),
      action: onEdit,
    },
    verification_required: {
      icon: 'shield-outline',
      title: t('TRIP.VERIFY_TITLE'),
      body: t('TRIP.VERIFY_BODY'),
      cta: t('TRIP.VERIFY_CTA'),
      // Signing in then lands back on the trip, which came across with them,
      // instead of on Home.
      action: () =>
        navigation.navigate(t('SCREEN.EMAIL'), {returnTo: signInReturn}),
    },
    insufficient_credits: {
      icon: 'time-outline',
      title: t('TRIP.QUOTA_TITLE'),
      body: t('TRIP.QUOTA_BODY'),
      cta: t('TRIP.EDIT_PLACES'),
      action: onEdit,
    },
    // We gave up waiting; the server may have finished anyway. Sending them
    // to My Trips is the useful action, because the plan may already be
    // sitting there — and the credit was spent either way.
    timeout: {
      icon: 'time-outline',
      title: t('TRIP.TIMEOUT_TITLE'),
      body: t('TRIP.TIMEOUT_BODY'),
      cta: t('TRIP.RATE_CTA'),
      action: () => navigation.navigate(t('SCREEN.MY_TRIPS')),
      hint: t('TRIP.TIMEOUT_NOTE'),
    },
    cart_too_small: {
      icon: 'add-circle-outline',
      title: t('TRIP.EMPTY_TITLE'),
      body: t('TRIP.NEED_MORE', {count: 3}),
      cta: t('TRIP.ADD_MORE'),
      action: onEdit,
    },
    network: {
      icon: 'cloud-offline-outline',
      title: t('TRIP.NETWORK_TITLE'),
      body: t('TRIP.NETWORK_BODY'),
      cta: t('TRIP.TRY_AGAIN'),
      action: onRetry,
    },
  }[reason] || {
    // Everything the pipeline refuses for its own reasons — a thin day, too
    // few days, a dropped pick. The credit has already been returned.
    icon: 'alert-circle-outline',
    title: t('TRIP.FAILED_TITLE'),
    body: t('TRIP.FAILED_BODY'),
    hint: t('TRIP.FAILED_HELP'),
    cta: t('TRIP.TRY_AGAIN'),
    action: onRetry,
  };

  return (
    <View style={s.center}>
      <View style={s.bigIconLight}>
        <Ionicons name={copy.icon} size={42} color={C.oceanDeep} />
      </View>
      <GlobalText text={copy.title} style={s.centerTitle} />
      <GlobalText text={copy.body} style={s.centerBody} />
      {!!copy.hint && <GlobalText text={copy.hint} style={s.hint} />}

      <TouchableOpacity
        style={s.primaryBtn}
        accessibilityRole="button"
        onPress={copy.action}>
        <GlobalText text={copy.cta} style={s.primaryTxt} />
      </TouchableOpacity>

      <TouchableOpacity
        style={s.linkBtn}
        accessibilityRole="button"
        onPress={onEdit}>
        <GlobalText text={t('TRIP.BACK')} style={s.linkTxt} />
      </TouchableOpacity>
    </View>
  );
};

// ── Screen ──────────────────────────────────────────────────────────────────

const ItineraryScreen = ({navigation, route}) => {
  const {t} = useTranslation();
  const insets = useSafeAreaInsets();
  const {
    itinerary,
    itineraryTripId,
    generating,
    error,
    retryAfter,
    retryScope,
    credits,
    picked,
    generate,
  } = useTripPlanner();

  // Road routes the trip map has fetched, so a leg can give road km.
  const roads = useSelector(state => state.trip.roads);

  const tripId = route?.params?.tripId;
  // The form's filters, when the traveller came that way instead of the cart.
  const filters = route?.params?.filters;
  /**
   * A trip reopened from the saved list: `{trip_id, itinerary, credits}`,
   * already generated and already paid for. It arrives whole, so this screen
   * renders it instead of asking the server for a plan — generating again
   * would spend a second credit to recreate something we already have.
   */
  const saved = route?.params?.saved;
  /**
   * Set by the two screens whose button means "make it now" — review and the
   * cart. Without it, a trip that already had a plan was never re-planned:
   * `mine` saw a matching trip id and showed the stored itinerary, so a
   * traveller who changed the days from two to three got their old two-day
   * plan back and no request was sent at all. Re-planning is free — the
   * ledger keys the spend by trip — so an explicit ask should always ask.
   */
  const fresh = route?.params?.fresh;
  const [day, setDay] = useState(0);
  /**
   * The Full trip tab: every day on one page, and on one map. It is where a
   * plan opens; a day tab shows one day to rearrange or navigate.
   */
  const [whole, setWhole] = useState(true);
  /** Where each tab sits in the strip, to bring an opened day into view. */
  const tabsRef = useRef(null);
  const tabX = useRef({});

  const showDay = useCallback(index => {
    setWhole(false);
    setDay(index);
    const x = tabX.current[index];
    if (x != null) {
      tabsRef.current?.scrollTo({x: Math.max(0, x - 48), animated: true});
    }
  }, []);

  /**
   * Ids the traveller ticked themselves, to badge inside the plan.
   *
   * A FALLBACK ONLY. The plan itself carries `picked` per stop now, which is
   * what a saved trip has to rely on. This is kept for a build that runs
   * against a backend without that field yet, and stays scoped to the cart
   * path: badging from the cart on a form-planned trip would mark places as
   * "yours" that the traveller never chose for this trip.
   */
  const pickedIds = useMemo(
    () => new Set(tripId ? (picked || []).map(p => p.id) : []),
    [picked, tripId],
  );

  /** True once this screen has asked for a plan of its own. */
  const [asked, setAsked] = useState(false);

  /**
   * Does the plan sitting in state answer *this* screen's request?
   *
   * The cart path can tell by the trip id. The form path has no id until the
   * plan comes back, so it has to have asked — otherwise a traveller who
   * planned a cart earlier would arrive from the form and be shown that older
   * trip instead of the one they just described.
   */
  const mine =
    !!saved ||
    (!!itinerary &&
      (filters || fresh ? asked : !tripId || itineraryTripId === tripId));

  /** What this screen draws: a reopened trip wins over whatever is in state. */
  const shown = saved?.itinerary || itinerary;

  const run = useCallback(() => {
    setAsked(true);
    generate({tripId, filters}, navigation);
  }, [generate, tripId, filters, navigation]);

  useEffect(() => {
    // Arriving here IS the request, so a refusal left in state by a previous
    // visit must not stand in for this one. Checking `error` here meant a
    // traveller who fixed the problem — verified their email, freed up a
    // place — came back and was shown the old refusal without anything being
    // asked. `generate` clears the error and ignores a call while one is
    // already in flight, so running unconditionally is safe.
    if (!mine) {
      run();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const edit = useCallback(() => navigation.goBack(), [navigation]);

  // ── Rearranging the plan, where it is read ───────────────────────────────
  const {save} = useTripEditor();
  const addable = useTripAddable();
  /** The trip this plan is saved as. A plan reopened from My Trips carries its own. */
  const planTripId = saved?.trip_id ?? (mine ? itineraryTripId : null);
  /** A plan saved as a trip is edited in place; a sample is only read. */
  const editable = !!planTripId;
  /**
   * The traveller's arrangement of the plan, in minutes (see tripEdit.js).
   * It starts as the plan itself and every card edits it; nothing reaches the
   * server until Save, so Undo is just starting again from the plan.
   */
  const [draft, setDraft] = useState(null);
  /** The cards, or the same day on a map in their place. */
  const [view, setView] = useState('list');
  // Every day's road for the whole-trip map, asked only once the traveller
  // taps "Show road routes" on it (TK-15). Roads the plan stores show anyway.
  const [wholeRoadsOn, setWholeRoadsOn] = useState(false);
  const {roads: tripRoads, loading: roadsLoading} = useTripRoads(
    planTripId,
    shown?.days,
    navigation,
    whole && view === 'map' && wholeRoadsOn,
  );
  const [saving, setSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  /** Index, in the day on screen, of the stop whose sheet is open. */
  const [actionsFor, setActionsFor] = useState(null);
  const [timesFor, setTimesFor] = useState(null);
  const [adding, setAdding] = useState(false);

  // A fresh draft whenever the plan itself changes: first shown, saved, or
  // planned again — the saved plan is the new starting point.
  useEffect(() => {
    setDraft(editable && shown ? toDraft(shown) : null);
    setActionsFor(null);
    setTimesFor(null);
  }, [editable, shown]);

  const changed = useMemo(
    () => !!draft && !!shown && isChanged(draft, shown),
    [draft, shown],
  );

  const undo = useCallback(() => {
    setDraft(shown ? toDraft(shown) : null);
  }, [shown]);

  /** Set once the traveller has agreed to lose their changes and leave. */
  const leaving = useRef(false);

  // Leaving — the button, the gesture or Android's own Back — with unsaved
  // changes asks first, rather than dropping them without a word.
  useEffect(() => {
    if (!changed) {
      return undefined;
    }
    return navigation.addListener('beforeRemove', e => {
      if (leaving.current) {
        return;
      }
      e.preventDefault();
      Alert.alert(t('TRIP.EDIT_DISCARD_TITLE'), t('TRIP.EDIT_DISCARD_BODY'), [
        {text: t('TRIP.EDIT_KEEP_EDITING'), style: 'cancel'},
        {
          text: t('TRIP.EDIT_DISCARD'),
          style: 'destructive',
          onPress: () => {
            leaving.current = true;
            navigation.dispatch(e.data.action);
          },
        },
      ]);
    });
  }, [changed, navigation, t]);

  useEffect(() => {
    if (!justSaved) {
      return undefined;
    }
    const hide = setTimeout(() => setJustSaved(false), 4000);
    return () => clearTimeout(hide);
  }, [justSaved]);

  const saveChanges = useCallback(async () => {
    const late = dayPastMidnight(draft);
    if (late !== -1) {
      showDay(late);
      Alert.alert(
        t('TRIP.EDIT_PAST_MIDNIGHT_TITLE'),
        t('TRIP.EDIT_PAST_MIDNIGHT', {n: draft[late].day}),
      );
      return;
    }
    if (!changed) {
      return;
    }

    setSaving(true);
    const result = await save(planTripId, toPayload(draft), navigation);
    setSaving(false);

    if (result.ok) {
      // A reopened trip is drawn from the params; a fresh one from the
      // store, which the save has already updated. Either way the plan
      // changes, and the draft starts again from it.
      if (saved) {
        navigation.setParams({saved: {...saved, ...result.data}});
      }
      setJustSaved(true);
      return;
    }

    Alert.alert(
      t('TRIP.EDIT_SAVE_FAILED_TITLE'),
      t(`TRIP.EDIT_ERR_${String(result.reason).toUpperCase()}`, {
        defaultValue: t('TRIP.EDIT_ERR_GENERIC'),
      }),
    );
  }, [draft, changed, save, planTripId, navigation, saved, t, showDay]);

  /** Hand one sheet to the next once the first has gone. */
  const openTimesFromActions = useCallback(() => {
    const index = actionsFor;
    setActionsFor(null);
    setTimeout(() => setTimesFor(index), SHEET_HANDOFF_MS);
  }, [actionsFor]);

  // The whole trip as it is now, unsaved changes and all; a day's road only
  // where it still fits the day's order. Kept from one render to the next:
  // made afresh each time, they had the whole-trip map decode every day's
  // road again whenever this screen redrew.
  const shownDays = shown?.days;
  const wholeDays = useMemo(
    () => (shownDays || []).map((d, i) => viewOf(draft?.[i] ?? null, d)),
    [shownDays, draft],
  );
  const wholeRoads = useMemo(() => {
    const out = {};
    (shownDays || []).forEach((d, i) => {
      if (!draft?.[i] || sameOrder(draft[i], d)) {
        out[d.day] = tripRoads[d.day];
      }
    });
    return out;
  }, [shownDays, draft, tripRoads]);

  // A reopened trip is already whole; a generation still in flight from an
  // earlier screen must not replace it with a spinner.
  if (generating && !saved) {
    return (
      <View style={[s.screen, s.screenDark]}>
        <SystemBars style="light" />
        <Generating />
      </View>
    );
  }

  if (error || !mine) {
    return (
      <View style={s.screen}>
        <SystemBars style="dark" />
        <Problem
          reason={error}
          retryAfter={retryAfter}
          retryScope={retryScope}
          onRetry={run}
          onEdit={edit}
          navigation={navigation}
          signInReturn={tripReturn({express: !!filters})}
        />
      </View>
    );
  }

  const days = shown.days || [];
  const current = days[day] || days[0] || {stops: [], legs: []};
  const draftDay = draft ? draft[day] || draft[0] : null;
  // The day as it is now — the traveller's order and times when they have
  // changed anything — in the plan's own shape, so the same cards draw it.
  const shownDay = viewOf(draftDay, current);
  // Road distances once the day's road is known (stored on the plan, or
  // fetched by the map this session); straight-line until then. A pair the
  // edit made new keeps its estimate.
  const legs = withRoadKm(
    shownDay.legs,
    current.road ?? roads[`${planTripId}:${current.day}`],
  );
  // The stored road follows the saved order; a reordered day gets straight
  // lines on the map until it is saved.
  const roadFits = !draftDay || sameOrder(draftDay, current);

  const wholeStops = wholeDays.reduce((n, d) => n + (d.stops?.length || 0), 0);

  const openStop = stop => {
    // A listed place opens its own page, as it does from a list; a pasted
    // pin has no page, so it opens the stop's details.
    const isPlace = Number(stop.site?.id) > 0 && !stop.site?.custom;
    if (isPlace) {
      navigateTo(navigation, t('SCREEN.SITE_DETAIL'), {city: stop.site});
    } else {
      navigateTo(navigation, t('SCREEN.STOP_DETAIL_TRIP'), {
        stop,
        day: current.day,
      });
    }
  };

  const renderStop = ({item: stop, getIndex, drag, isActive}) => {
    const i = getIndex();
    // The stored plan says whose choice each stop was, which is the only
    // thing a trip reopened from My Trips can go on. The cart stays last as
    // a fallback, so an app update ahead of the backend keeps its badges.
    const isPicked =
      !!stop.site?.picked ||
      !!stop.site?.custom ||
      pickedIds.has(stop.site?.id);
    const draggable = editable && canDrag(draftDay, i);

    return (
      <ScaleDecorator activeScale={1.03}>
        <View style={s.stopRow}>
          <TripStopCard
            stop={stop}
            picked={isPicked}
            isActive={isActive}
            onPress={() => openStop(stop)}
            onLongPress={draggable ? drag : undefined}
            onTimePress={editable ? () => setTimesFor(i) : undefined}
            onMore={editable ? () => setActionsFor(i) : undefined}
          />
          {!!legs[i] && !isActive && (
            <Leg
              leg={legs[i]}
              onOpen={() =>
                navigateTo(navigation, t('SCREEN.TRIP_LEG'), {
                  leg: legs[i],
                  day: current.day,
                  fromName: stop.site?.name,
                  toName: shownDay.stops?.[i + 1]?.site?.name,
                })
              }
            />
          )}
        </View>
      </ScaleDecorator>
    );
  };

  const listHeader = (
    <>
      {justSaved && (
        <View style={s.savedNote}>
          <Ionicons name="checkmark-circle" size={17} color={C.forestMid} />
          <GlobalText text={t('TRIP.EDIT_SAVED')} style={s.savedNoteTxt} />
        </View>
      )}
      {!!current.theme && <GlobalText text={current.theme} style={s.theme} />}
      {editable && (
        <View style={s.editHint}>
          <Ionicons name="hand-left-outline" size={15} color={C.oceanMid} />
          <GlobalText text={t('TRIP.EDIT_INLINE_HINT')} style={s.editHintTxt} />
        </View>
      )}
      {day === 0 && shown.arrival ? <Arrival arrival={shown.arrival} /> : null}
    </>
  );

  const tripNotes = (
    <>
      {/* Codes from the server, so they are said in the reader's language;
          the model's own warnings below arrive as English prose. */}
      {(shown.notices || []).includes('no_stay_nearby') && (
        <View style={s.warning}>
          <Ionicons name="bed-outline" size={17} color="#8A6A12" />
          <GlobalText text={t('TRIP.NOTICE_NO_STAY')} style={s.warningTxt} />
        </View>
      )}

      {(shown.warnings || []).map(w => (
        <View key={w} style={s.warning}>
          <Ionicons
            name="information-circle-outline"
            size={17}
            color="#8A6A12"
          />
          <GlobalText text={w} style={s.warningTxt} />
        </View>
      ))}
    </>
  );

  const listFooter = (
    <>
      {/* The draft arrives an effect after the plan, so the first frame
          has a plan and no draft: no editing controls until it is there. */}
      {editable && !!draftDay && (
        <TouchableOpacity
          style={[s.addPlace, !canAdd(draft, day) && s.addPlaceOff]}
          onPress={() => setAdding(true)}
          accessibilityRole="button">
          <Ionicons name="add-circle-outline" size={19} color={C.oceanMid} />
          <GlobalText
            text={t('TRIP.EDIT_ADD_PLACE', {n: shownDay.day})}
            style={s.addPlaceTxt}
          />
        </TouchableOpacity>
      )}

      {tripNotes}
    </>
  );

  return (
    <View style={s.screen}>
      <SystemBars style="light" />

      <View style={[s.header, {paddingTop: insets.top + 8}]}>
        <View style={s.headerTop}>
          <TouchableOpacity
            style={s.back}
            accessibilityRole="button"
            accessibilityLabel={t('TRIP.BACK')}
            onPress={() => navigation.goBack()}>
            <Ionicons name="chevron-back" size={20} color={C.white} />
          </TouchableOpacity>
          <View style={s.headerText}>
            <GlobalText
              text={shown.trip?.title || t('TRIP.MY_TRIP')}
              style={s.headerTitle}
            />
            {credits != null && (
              <GlobalText
                text={t('TRIP.PLANS_LEFT', {count: credits})}
                style={s.headerMeta}
              />
            )}
          </View>
          {/* Every number on the trip in one place — what you want on the
              road, rather than scrolling a day to find the one stop that
              takes bookings. */}
          <TouchableOpacity
            style={s.headerAction}
            accessibilityRole="button"
            accessibilityLabel={t('TRIP.CONTACTS_TITLE')}
            onPress={() =>
              navigateTo(navigation, t('SCREEN.TRIP_CONTACTS'), {days})
            }
            activeOpacity={0.8}
            hitSlop={{top: 8, bottom: 8, left: 8, right: 8}}>
            <Ionicons name="call-outline" size={18} color={C.white} />
          </TouchableOpacity>
        </View>

        {/* Scrolls sideways: a week of days is wider than a phone. */}
        <ScrollView
          ref={tabsRef}
          horizontal
          showsHorizontalScrollIndicator={false}
          style={s.tabsScroll}
          contentContainerStyle={s.tabs}>
          <TouchableOpacity
            accessibilityRole="tab"
            accessibilityState={{selected: whole}}
            style={[s.tab, whole && s.tabOn]}
            onPress={() => setWhole(true)}>
            <GlobalText
              text={t('TRIP.WHOLE_TAB')}
              style={[s.tabTxt, whole && s.tabTxtOn]}
            />
          </TouchableOpacity>
          {days.map((d, i) => {
            const on = !whole && i === day;
            return (
              <TouchableOpacity
                key={d.day}
                accessibilityRole="tab"
                accessibilityState={{selected: on}}
                style={[s.tab, on && s.tabOn]}
                onLayout={e => {
                  tabX.current[i] = e.nativeEvent.layout.x;
                }}
                onPress={() => showDay(i)}>
                <GlobalText
                  text={t('TRIP.DAY_N', {n: d.day})}
                  style={[s.tabTxt, on && s.tabTxtOn]}
                />
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* The day's place count, and the switch between its cards and the
          same day on a map — as the place-picking step offers. */}
      <View style={s.bar}>
        <GlobalText
          text={
            whole
              ? `${t('TRIP.WHOLE_DAYS', {count: days.length})} · ${t(
                  'TRIP.STOPS_COUNT',
                  {count: wholeStops},
                )}`
              : t('TRIP.STOPS_COUNT', {count: shownDay.stops.length})
          }
          style={s.dayCount}
        />
        <View style={s.seg} accessibilityRole="tablist">
          {[
            {key: 'list', icon: 'list', label: t('TRIP.STEP2_TAB_LIST')},
            {key: 'map', icon: 'map-outline', label: t('TRIP.STEP2_TAB_MAP')},
          ].map(opt => {
            const on = view === opt.key;
            return (
              <TouchableOpacity
                key={opt.key}
                style={[s.segBtn, on && s.segOn]}
                onPress={() => setView(opt.key)}
                accessibilityRole="tab"
                accessibilityState={{selected: on}}>
                <Ionicons
                  name={opt.icon}
                  size={15}
                  color={on ? C.white : C.oceanMid}
                />
                <GlobalText
                  text={opt.label}
                  style={[s.segTxt, on && s.segTxtOn]}
                />
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* The list, or the map in the same space. Once opened, a map stays
          built under its list (see KeptMap): the whole trip's while the whole
          trip is on screen, the day's while a day is. */}
      <GestureHandlerRootView style={s.flex}>
        {whole ? (
          <>
            <KeptMap key="whole-map" visible={view === 'map'}>
              <TripWholeMap
                days={wholeDays}
                roads={wholeRoads}
                loading={roadsLoading}
                onOpenDay={showDay}
                onShowRoads={
                  planTripId != null ? () => setWholeRoadsOn(true) : undefined
                }
              />
            </KeptMap>
            {view !== 'map' && (
              <TripWholeList
                days={wholeDays}
                roads={wholeRoads}
                header={
                  <>
                    {justSaved && (
                      <View style={s.savedNote}>
                        <Ionicons
                          name="checkmark-circle"
                          size={17}
                          color={C.forestMid}
                        />
                        <GlobalText
                          text={t('TRIP.EDIT_SAVED')}
                          style={s.savedNoteTxt}
                        />
                      </View>
                    )}
                    {shown.arrival ? <Arrival arrival={shown.arrival} /> : null}
                  </>
                }
                footer={tripNotes}
                onOpenDay={showDay}
              />
            )}
          </>
        ) : (
          <>
            <KeptMap key="day-map" visible={view === 'map'}>
              <TripDayMap
                day={shownDay}
                tripId={planTripId}
                allowRoad={roadFits}
                roadOnTap
                active={view === 'map'}
                navigation={navigation}
              />
            </KeptMap>
            {view !== 'map' && (
              <DraggableFlatList
                data={shownDay.stops}
                keyExtractor={(stop, i) => stop.key ?? `${stop.site?.id}-${i}`}
                renderItem={renderStop}
                onDragEnd={({from, to}) =>
                  setDraft(d => (d ? moveWithin(d, day, from, to) : d))
                }
                ListHeaderComponent={listHeader}
                ListFooterComponent={listFooter}
                containerStyle={s.flex}
                contentContainerStyle={s.body}
                activationDistance={12}
              />
            )}
          </>
        )}
      </GestureHandlerRootView>

      {/* Both footers add the bottom inset: the app draws under the system
          bars, and a 3-button navigation bar would sit over the buttons. */}
      {changed ? (
        <View
          style={[s.footer, s.editFooter, {paddingBottom: 20 + insets.bottom}]}>
          <View style={s.unsaved}>
            <View style={s.unsavedDot} />
            <GlobalText text={t('TRIP.EDIT_UNSAVED')} style={s.unsavedTxt} />
          </View>
          <TouchableOpacity
            style={s.footerGhost}
            accessibilityRole="button"
            disabled={saving}
            onPress={undo}>
            <Ionicons name="arrow-undo-outline" size={16} color={C.textMid} />
            <GlobalText text={t('TRIP.EDIT_UNDO')} style={s.footerGhostTxt} />
          </TouchableOpacity>
          <TouchableOpacity
            style={[s.footerBtn, s.footerSave]}
            accessibilityRole="button"
            disabled={saving}
            onPress={saveChanges}>
            {saving ? (
              <ActivityIndicator color={C.white} />
            ) : (
              <GlobalText
                text={t('TRIP.EDIT_SAVE_SHORT')}
                style={s.footerTxt}
              />
            )}
          </TouchableOpacity>
        </View>
      ) : (
        <View style={[s.footer, {paddingBottom: 20 + insets.bottom}]}>
          {/*
            The plan is already saved — the server persisted it when it was
            generated. This button ends the flow, and it used to call goBack(),
            which dropped the traveller back onto the review screen they had
            just come through. It now lands them where the trip actually lives,
            with Home underneath so Back does not re-enter the stepper.
          */}
          <TouchableOpacity
            style={s.footerBtn}
            accessibilityRole="button"
            onPress={() => {
              // popToTop rather than reset with named routes: the drawer is
              // mounted as SCREEN.MAIN for a guest and SCREEN.HOME once signed
              // in, so naming either one breaks the other. This drops the
              // whole stepper and leaves home underneath My trips.
              navigation.popToTop();
              navigation.navigate(t('SCREEN.MY_TRIPS'));
            }}>
            <GlobalText text={t('TRIP.SAVE_TRIP')} style={s.footerTxt} />
          </TouchableOpacity>
        </View>
      )}

      {!!draftDay && (
        <>
          <StopActionsSheet
            stop={actionsFor != null ? draftDay.stops[actionsFor] : null}
            days={draft
              .map((d, index) => ({index, day: d.day}))
              .filter(d => d.index !== day)
              .map(d => ({
                ...d,
                allowed:
                  actionsFor != null &&
                  canMoveTo(draft, day, actionsFor, d.index),
                why:
                  sightCount(draftDay) <= 1
                    ? t('TRIP.EDIT_LAST_PLACE')
                    : t('TRIP.EDIT_DAY_FULL_SHORT'),
              }))}
            canRemove={actionsFor != null && canRemove(draftDay, actionsFor)}
            onTimes={openTimesFromActions}
            onMove={target => {
              const index = actionsFor;
              setActionsFor(null);
              setDraft(d => moveToDay(d, day, index, target));
            }}
            onRemove={() => {
              const index = actionsFor;
              setActionsFor(null);
              setDraft(d => removeStop(d, day, index));
            }}
            onClose={() => setActionsFor(null)}
          />
          <TimesSheet
            stop={timesFor != null ? draftDay.stops[timesFor] : null}
            earliest={
              timesFor != null ? earliestArrive(draftDay, timesFor) : null
            }
            earliestPlace={
              timesFor > 0 ? draftDay.stops[timesFor - 1].site : null
            }
            onSave={(arrive, depart) => {
              const index = timesFor;
              setTimesFor(null);
              setDraft(d => setTimes(d, day, index, arrive, depart));
            }}
            onClose={() => setTimesFor(null)}
          />
          <AddPlaceSheet
            visible={adding}
            day={draftDay.day}
            full={!canAdd(draft, day)}
            places={addable.places}
            loading={addable.loading}
            failed={addable.failed}
            onSearch={q => addable.search(planTripId, q, navigation)}
            inPlan={daysByPlace(draft)}
            onPick={site => {
              setAdding(false);
              setDraft(d => addStop(d, day, site));
            }}
            onClose={() => setAdding(false)}
          />
        </>
      )}
    </View>
  );
};

const s = StyleSheet.create({
  headerAction: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  screen: {flex: 1, backgroundColor: C.cream},
  screenDark: {backgroundColor: C.oceanDeep},

  header: {backgroundColor: C.oceanDeep, paddingTop: 14, paddingHorizontal: 16},
  headerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12,
  },
  back: {
    width: 38,
    height: 38,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  headerText: {flex: 1, minWidth: 0},
  headerTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: C.white,
    textAlign: 'left',
  },
  headerMeta: {fontSize: 11.5, color: C.oceanFoam, textAlign: 'left'},

  tabsScroll: {flexGrow: 0},
  tabs: {flexDirection: 'row', gap: 6},
  tab: {
    paddingVertical: 9,
    paddingHorizontal: 18,
    borderTopLeftRadius: 10,
    borderTopRightRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  tabOn: {backgroundColor: C.cream},
  tabTxt: {fontSize: 14, fontWeight: '600', color: C.oceanFoam},
  tabTxtOn: {color: C.oceanDeep, fontWeight: '800'},

  body: {padding: 16, paddingBottom: 8},
  theme: {
    fontSize: 13,
    fontWeight: '700',
    color: C.oceanMid,
    textAlign: 'left',
    marginBottom: 10,
  },
  dayCount: {fontSize: 12, color: C.textLight},

  arrival: {
    flexDirection: 'row',
    gap: 11,
    alignItems: 'flex-start',
    backgroundColor: 'rgba(27,107,123,0.08)',
    borderRadius: 14,
    padding: 13,
    marginBottom: 10,
  },
  arrivalBody: {flex: 1},
  arrivalTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    color: C.oceanDeep,
    textAlign: 'left',
  },
  arrivalBus: {
    fontSize: 12,
    color: C.oceanMid,
    marginTop: 2,
    textAlign: 'left',
  },

  leg: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingVertical: 9,
    paddingLeft: 20,
  },
  legTxt: {fontSize: 12.5, fontWeight: '600', color: C.textLight},
  legTxtBus: {color: C.oceanMid},
  legTxtEstimate: {fontWeight: '500', fontStyle: 'italic'},

  warning: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'flex-start',
    backgroundColor: C.sandPale,
    borderRadius: 14,
    padding: 13,
    marginTop: 12,
  },
  warningTxt: {
    flex: 1,
    fontSize: 12.5,
    color: '#6B5614',
    lineHeight: 18,
    textAlign: 'left',
  },

  footer: {
    padding: 16,
    paddingBottom: 20,
    backgroundColor: C.white,
    borderTopWidth: 1,
    borderTopColor: C.line,
  },
  footerBtn: {
    height: 50,
    borderRadius: 999,
    backgroundColor: C.oceanMid,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footerTxt: {fontSize: 15, fontWeight: '700', color: C.white},
  editFooter: {flexDirection: 'row', alignItems: 'center', gap: 10},
  footerGhost: {
    height: 46,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: C.line,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  footerGhostTxt: {fontSize: 15, fontWeight: '700', color: C.textMid},

  addPlace: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 48,
    borderRadius: 14,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: 'rgba(27,107,123,0.4)',
    marginTop: 4,
  },
  addPlaceOff: {opacity: 0.5},
  addPlaceTxt: {fontSize: 14, fontWeight: '700', color: C.oceanMid},
  savedNote: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    backgroundColor: 'rgba(46,92,58,0.1)',
    borderRadius: 12,
    paddingVertical: 9,
    paddingHorizontal: 12,
    marginBottom: 12,
  },
  savedNoteTxt: {fontSize: 13, fontWeight: '700', color: C.forestMid},

  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 30,
  },
  bigIcon: {
    width: 96,
    height: 96,
    borderRadius: 999,
    backgroundColor: 'rgba(184,228,234,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 26,
  },
  bigIconLight: {
    width: 104,
    height: 104,
    borderRadius: 999,
    backgroundColor: C.oceanFoam,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 24,
  },
  centerTitleLight: {
    fontSize: 23,
    fontWeight: '800',
    color: C.white,
    textAlign: 'center',
    marginBottom: 9,
  },
  centerBodyLight: {
    fontSize: 14.5,
    lineHeight: 22,
    color: C.oceanFoam,
    textAlign: 'center',
    marginBottom: 36,
  },
  centerTitle: {
    fontSize: 21,
    fontWeight: '800',
    color: C.textDark,
    textAlign: 'center',
    marginBottom: 10,
  },
  centerBody: {
    fontSize: 15,
    lineHeight: 23,
    color: C.textMid,
    textAlign: 'center',
    marginBottom: 20,
  },
  hint: {
    fontSize: 13.5,
    color: C.textLight,
    textAlign: 'center',
    marginBottom: 20,
  },

  steps: {alignSelf: 'stretch', gap: 15},
  step: {flexDirection: 'row', alignItems: 'center', gap: 13},
  stepDone: {
    width: 26,
    height: 26,
    borderRadius: 999,
    backgroundColor: C.oceanFoam,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepTodo: {
    width: 26,
    height: 26,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: 'rgba(184,228,234,0.3)',
  },
  stepTxt: {fontSize: 14.5, fontWeight: '600', color: C.white},
  stepTxtOff: {color: 'rgba(184,228,234,0.6)'},
  reassure: {
    fontSize: 12,
    color: 'rgba(184,228,234,0.65)',
    textAlign: 'center',
    lineHeight: 18,
    marginTop: 38,
  },

  primaryBtn: {
    alignSelf: 'stretch',
    height: 52,
    borderRadius: 999,
    backgroundColor: C.oceanMid,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryTxt: {fontSize: 16, fontWeight: '700', color: C.white},
  linkBtn: {marginTop: 14, padding: 8},
  linkTxt: {fontSize: 14.5, fontWeight: '600', color: C.oceanMid},
  flex: {flex: 1},
  stopRow: {backgroundColor: C.cream},

  // Count on the left, List | Map on the right — the place picker's switch.
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 4,
    backgroundColor: C.cream,
  },
  seg: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: C.line,
    backgroundColor: C.white,
  },
  segBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 34,
    paddingHorizontal: 13,
    borderRadius: 999,
  },
  segOn: {backgroundColor: C.oceanMid},
  segTxt: {fontSize: 13, fontWeight: '700', color: C.oceanMid},
  segTxtOn: {color: C.white},

  editHint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(27,107,123,0.08)',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginBottom: 12,
  },
  editHintTxt: {
    flex: 1,
    fontSize: 12.5,
    color: C.oceanMid,
    lineHeight: 17,
    textAlign: 'left',
  },

  unsaved: {flex: 1, flexDirection: 'row', alignItems: 'center', gap: 7},
  unsavedDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: C.sandMid,
  },
  unsavedTxt: {
    flexShrink: 1,
    fontSize: 13,
    fontWeight: '700',
    color: C.textDark,
    textAlign: 'left',
  },
  footerSave: {height: 46, paddingHorizontal: 20},
});

export default ItineraryScreen;
