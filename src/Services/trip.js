/**
 * The one way to read or change the trip cart, anywhere in the app.
 *
 * Screens do not own cart state and do not call the API directly. A place card
 * calls `useInTrip(siteId)` and gets `{inTrip, pending, toggle}`; every other
 * card showing the same place, and the cart badge in the header, move at the
 * same moment.
 *
 * Mirrors `favourites.js` deliberately — same shape, same habits — so the two
 * read alike. The difference is that every cart endpoint returns the whole
 * cart, so there is no per-item reconciliation here.
 */
import {useCallback, useEffect, useMemo, useRef} from 'react';
import {useDispatch, useSelector} from 'react-redux';
import i18n from '../localization/i18n';
import store from '../../Store';
import {createLogger} from './Logger';
import {mapStops} from './tripMap';
import {
  addToCart,
  browsePlaces,
  claimGuestTrip,
  dayRoute,
  getCart,
  navRoute,
  planFromCart,
  planTrip,
  quoteTrip,
  removeCustomStop,
  removeFromCart,
  reorderCart,
  tripQuestionSet,
  updateCart,
  updatePlan,
} from './Api/TripServices';
import {
  accountChanged,
  cartCleared,
  cartLoading,
  cartOpFailed,
  cartOpStarted,
  browseReceived,
  browseStarted,
  cartReceived,
  generateFailed,
  generateStarted,
  generateSucceeded,
  itineraryEdited,
  addableReceived,
  addableStarted,
  optionsReceived,
  optionsStarted,
  quoteReceived,
  quoteStarted,
  roadReceived,
  navRouteReceived,
  selectCart,
  selectCartPending,
  selectInCart,
} from '../Reducers/tripSlice';

const log = createLogger('trip');

/** True when the envelope says the call worked. HTTP 200 alone does not. */
const ok = res => res?.data?.success === true;

/**
 * The cart itself, plus the actions the cart screen needs.
 */
export const useTripCart = () => {
  const dispatch = useDispatch();
  const cart = useSelector(selectCart);

  /** Load exactly this trip, or the open draft when `tripId` is undefined. */
  const load = useCallback(
    async (tripId, navigation) => {
      dispatch(cartLoading(true));
      try {
        const res = await getCart(tripId, navigation);
        if (ok(res)) {
          dispatch(cartReceived(res.data.data));
          return true;
        }
        dispatch(cartLoading(false));
      } catch (e) {
        log.error('cart refresh failed', {message: e?.message});
        dispatch(cartLoading(false));
      }
      return false;
    },
    [dispatch],
  );

  /** Load the open cart, or a specific trip. */
  const refresh = useCallback(
    (tripId, navigation) => load(tripId ?? cart.tripId, navigation),
    [load, cart.tripId],
  );

  /**
   * Start the next trip. Once a trip is generated it is finished, but it was
   * still the trip remembered here, so planning again reopened it with all
   * its answers filled in. This forgets it and opens the traveller's draft;
   * the server makes a new one when there is none.
   */
  const startNew = useCallback(
    navigation => {
      dispatch(cartCleared());
      return load(undefined, navigation);
    },
    [dispatch, load],
  );

  /** Days, base town or title. Each returns the whole cart. */
  const update = useCallback(
    async (changes, navigation) => {
      if (!cart.tripId) {
        return false;
      }
      dispatch(cartLoading(true));
      try {
        const res = await updateCart(cart.tripId, changes, navigation);
        if (ok(res)) {
          dispatch(cartReceived(res.data.data));
          return true;
        }
        dispatch(cartLoading(false));
      } catch (e) {
        log.error('cart update failed', {message: e?.message});
        dispatch(cartLoading(false));
      }
      return false;
    },
    [dispatch, cart.tripId],
  );

  /**
   * Persist the order after a drag. The caller has already reordered its own
   * list for the gesture to feel immediate; the server response then replaces
   * it, so a rejected reorder snaps back to the truth on its own.
   */
  const reorder = useCallback(
    async (siteIds, navigation) => {
      if (!cart.tripId) {
        return false;
      }
      try {
        const res = await reorderCart(cart.tripId, siteIds, navigation);
        if (ok(res)) {
          dispatch(cartReceived(res.data.data));
          return true;
        }
      } catch (e) {
        log.error('cart reorder failed', {message: e?.message});
      }
      return false;
    },
    [dispatch, cart.tripId],
  );

  const clear = useCallback(() => dispatch(cartCleared()), [dispatch]);

  return {cart, refresh, startNew, update, reorder, clear};
};

/**
 * After any sign-in: bring across the trip built while browsing as a guest.
 *
 * Every sign-in path calls this — Google, email code, password — with the
 * token it read BEFORE storing the new one, and only AFTER the new one is
 * stored, so the claim authenticates as the account just signed into while
 * the old token travels as proof the cart was theirs. Only Google did this
 * once, so a guest who signed in any other way lost every place they had
 * picked. The server ignores a token that was not a guest's.
 *
 * Never throws and never blocks the sign-in: arriving with no trip is a
 * disappointment, arriving nowhere is a broken app.
 */
export const carryGuestTrip = async (guestToken, navigation) => {
  // Whether they still need an account is the server's to say again.
  store.dispatch(accountChanged());

  if (!guestToken) {
    return;
  }

  try {
    const res = await claimGuestTrip(guestToken, navigation);
    const claimed = ok(res) ? res.data.data?.cart : null;

    // The trip on screen, now theirs: take it as the server sends it, so
    // the review screen shows the account's own numbers straight away. A
    // different open trip of theirs is left for the cart to load.
    if (claimed && claimed.trip_id === store.getState().trip.tripId) {
      store.dispatch(cartReceived(claimed));
    }
  } catch (e) {
    log.warn('could not carry the guest trip over', {message: e?.message});
  }
};

/**
 * One place's membership of the trip. This is what a place card binds to.
 *
 * `toggle` is safe to call repeatedly — a second tap while the first is in
 * flight is ignored rather than queued, which is what stops a double tap from
 * adding and immediately removing.
 */
export const useInTrip = (siteId, customKey = null) => {
  const dispatch = useDispatch();
  const inTrip = useSelector(selectInCart(siteId));
  const pending = useSelector(selectCartPending(siteId));
  const tripId = useSelector(state => state.trip.tripId);

  const toggle = useCallback(
    async navigation => {
      if (pending || !siteId) {
        return;
      }

      dispatch(cartOpStarted(siteId));

      try {
        // A pasted place has no row in `sites`, so removeFromCart had nothing
        // to delete and its X was a button that did nothing. There is no
        // "add" side to it either — it is created by addCustomStop, not
        // ticked — so for these the toggle only ever removes.
        const res = customKey
          ? await removeCustomStop(tripId, customKey, navigation)
          : inTrip
          ? await removeFromCart(siteId, tripId, navigation)
          : // No trip_id on the first tick: the server opens the cart, so
            // browsing never has to think about trips.
            await addToCart(siteId, tripId, navigation);

        if (ok(res)) {
          dispatch(cartReceived(res.data.data));
          return;
        }

        // A refusal the traveller should see rather than a silent no-op —
        // adding a bus stop, for instance.
        log.warn('cart toggle refused', {
          siteId,
          reason: res?.data?.data?.reason,
        });
        dispatch(cartOpFailed(siteId));
      } catch (e) {
        log.error('cart toggle failed', {siteId, message: e?.message});
        dispatch(cartOpFailed(siteId));
      }
    },
    [customKey, dispatch, inTrip, pending, siteId, tripId],
  );

  return {inTrip, pending, toggle};
};

/**
 * Generating a plan from the cart.
 *
 * Separate from `useTripCart` because the itinerary screen cares about a
 * different question — is it ready, did it fail, and why — and nothing else
 * in the app needs to trigger a generation.
 */
export const useTripPlanner = () => {
  const dispatch = useDispatch();
  const {
    itinerary,
    itineraryTripId,
    generating,
    error,
    retryAfter,
    retryScope,
    credits,
    tripId,
    places,
  } = useSelector(selectCart);

  /**
   * Generate, from a cart or from the form's filters.
   *
   * Both entry points land here and both come back in the same shape, so the
   * itinerary screen never needs to know which one it was.
   */
  const generate = useCallback(
    async ({tripId: id, filters} = {}, navigation) => {
      const target = id ?? (filters ? null : tripId);

      if (!target && !filters) {
        return false;
      }

      if (generating) {
        return false;
      }

      dispatch(generateStarted());

      try {
        // From the form, the draft its answers were saved on is named, so the
        // server plans that draft rather than making a second trip and leaving
        // the draft holding every answer (the next trip opened with them all
        // filled in). The server ignores an id that is not the caller's draft.
        const res = filters
          ? await planTrip(
              tripId ? {...filters, trip_id: tripId} : filters,
              navigation,
            )
          : await planFromCart(target, navigation);

        if (ok(res)) {
          dispatch(generateSucceeded(res.data.data));
          return true;
        }

        // Throttling is the one refusal the server cannot phrase in our own
        // envelope: Laravel's rate limiter answers 429 with its own body
        // before the controller runs, so there is no `reason` to read. Map it
        // here, carrying Retry-After so the screen can count down honestly.
        if (res?.status === 429) {
          // The server answers a throttle in our own envelope now and says
          // WHICH limit fired, so the screen can tell "in a few minutes" from
          // "tomorrow" instead of printing a day as 1440 minutes. The
          // header is still the fallback for an older backend.
          const body = res?.data?.data || {};
          dispatch(
            generateFailed({
              reason: 'rate_limited',
              scope: body.scope || null,
              retry_after: body.retry_after || res?.retryAfter || null,
            }),
          );
          return false;
        }

        // We stopped waiting — the server may well still be writing the
        // plan. Distinct from a refusal on purpose: "that did not come out
        // right" sends the traveller looking for a problem with their trip,
        // when the honest answer is to look in My Trips in a moment.
        if (res?.timedOut) {
          dispatch(generateFailed({reason: 'timeout'}));
          return false;
        }

        // A refusal, not a crash: the server names the reason and the screen
        // decides what to say about it.
        dispatch(generateFailed(res?.data?.data || {}));
      } catch (e) {
        log.error('generation failed', {tripId: target, message: e?.message});
        dispatch(generateFailed({reason: 'network'}));
      }

      return false;
    },
    [dispatch, generating, tripId],
  );

  return {
    itinerary,
    itineraryTripId,
    generating,
    error,
    /** Seconds until a throttled traveller may plan again; null otherwise. */
    retryAfter,
    /** Which throttle refused: 'hour' or 'day'. Null when it was neither. */
    retryScope,
    credits,
    /** The places the traveller picked themselves, to badge in the plan. */
    picked: places,
    generate,
  };
};

/**
 * Saving the traveller's own changes to a generated plan.
 *
 * The draft is the screen's while it is being edited — it is the traveller's
 * unsaved work, not server data. What the server sends back is: it goes into
 * the store, and the screen draws the plan from there (or from its params,
 * for a trip reopened from My Trips, which the caller updates).
 *
 * Resolves `{ok: true, data}` with `{trip_id, itinerary, credits}`, or
 * `{ok: false, reason}` with the server's reason code, `network` or `timeout`.
 */
export const useTripEditor = () => {
  const dispatch = useDispatch();

  const save = useCallback(
    async (tripId, days, navigation) => {
      try {
        const res = await updatePlan(tripId, days, navigation);
        if (ok(res)) {
          dispatch(itineraryEdited(res.data.data));
          return {ok: true, data: res.data.data};
        }
        if (res?.timedOut) {
          return {ok: false, reason: 'timeout'};
        }
        return {ok: false, reason: res?.data?.data?.reason || 'save_failed'};
      } catch (e) {
        log.error('saving plan edits failed', {tripId, message: e?.message});
        return {ok: false, reason: 'network'};
      }
    },
    [dispatch],
  );

  return {save};
};

/** Numbers each search for places to add, so only the newest answer is kept. */
let addableSeq = 0;

/**
 * Places that can be added to a generated trip: those around the trip's own
 * towns, as the planner would offer them, narrowed by name as the traveller
 * types. The server finds the towns from the trip id.
 */
export const useTripAddable = () => {
  const dispatch = useDispatch();
  const {addable, addableLoading, addableFailed} = useSelector(selectCart);

  const search = useCallback(
    async (tripId, text, navigation) => {
      const seq = ++addableSeq;
      dispatch(addableStarted());
      try {
        const term = (text || '').trim();
        const res = await browsePlaces(
          term ? {trip_id: tripId, search: term} : {trip_id: tripId},
          navigation,
        );
        if (seq !== addableSeq) {
          return;
        }
        dispatch(addableReceived(ok(res) ? res.data.data : null));
      } catch (e) {
        if (seq !== addableSeq) {
          return;
        }
        log.error('places to add failed', {tripId, message: e?.message});
        dispatch(addableReceived(null));
      }
    },
    [dispatch],
  );

  return {
    places: addable,
    loading: addableLoading,
    failed: addableFailed,
    search,
  };
};

/**
 * A day of a saved plan along the roads, for the trip map.
 *
 * `road` is undefined until the server answers, then the route or null —
 * null meaning straight lines, which is a full answer and not an error: the
 * server has no routing key, or Google did not reply. A route already stored
 * on the plan (`stored`, from the itinerary's day) is used as it is.
 *
 * A failed request is kept as null too, so a map with no signal still draws
 * its lines instead of waiting.
 */
export const useDayRoad = (tripId, dayNumber, stored, navigation) => {
  const dispatch = useDispatch();
  const key = `${tripId}:${dayNumber}`;
  const asked = useSelector(state => state.trip.roads[key]);
  const known = stored ?? asked;

  const fetchRoad = useCallback(async () => {
    if (tripId == null || dayNumber == null) {
      return;
    }
    let road = null;
    try {
      const res = await dayRoute(tripId, dayNumber, navigation);
      road = ok(res) ? res.data.data?.road ?? null : null;
    } catch (e) {
      log.warn('day route failed', {tripId, dayNumber, message: e?.message});
    }
    dispatch(roadReceived({tripId, day: dayNumber, road}));
  }, [dispatch, tripId, dayNumber, navigation]);

  return {road: known, asked: known !== undefined, fetchRoad};
};

/**
 * Every day's road at once, for the whole-trip map: `{roads, loading}`, with
 * `roads` keyed by day number — the road the plan stores, else what this
 * session was told, else undefined while it is still to be asked.
 *
 * While `enabled`, the days not yet asked are asked one after another (the
 * next once the last has answered), so a week's trip does not send seven
 * requests at once. Each answer lands where useDayRoad looks too, so opening
 * a day afterwards asks nothing.
 */
export const useTripRoads = (tripId, days, navigation, enabled) => {
  const dispatch = useDispatch();
  const asked = useSelector(state => state.trip.roads);
  // Only while a request is out: a day whose road is cleared later (a save
  // that changes it) is asked again.
  const inFlight = useRef(new Set());

  const roads = useMemo(() => {
    const out = {};
    (days || []).forEach(d => {
      out[d.day] = d.road ?? asked[`${tripId}:${d.day}`];
    });
    return out;
  }, [days, asked, tripId]);

  // A day needs asking when it has a line to draw and no answer yet.
  const next = useMemo(() => {
    if (!enabled || tripId == null) {
      return null;
    }
    const waiting = (days || []).find(
      d => roads[d.day] === undefined && mapStops(d).points.length >= 2,
    );
    return waiting ? waiting.day : null;
  }, [enabled, tripId, days, roads]);

  useEffect(() => {
    const key = `${tripId}:${next}`;
    if (next == null || inFlight.current.has(key)) {
      return;
    }
    inFlight.current.add(key);
    (async () => {
      let road = null;
      try {
        const res = await dayRoute(tripId, next, navigation);
        road = ok(res) ? res.data.data?.road ?? null : null;
      } catch (e) {
        log.warn('day route failed', {
          tripId,
          dayNumber: next,
          message: e?.message,
        });
      } finally {
        inFlight.current.delete(key);
      }
      dispatch(roadReceived({tripId, day: next, road}));
    })();
  }, [next, tripId, navigation, dispatch]);

  return {roads, loading: next != null};
};

/**
 * The road from where the traveller is to the stop they are heading for.
 *
 * `fetchNavRoute` records what it asked (stop, position, time) before the
 * answer comes, so the screen does not ask again while it waits; a failed
 * request leaves a straight line rather than an error — the map still
 * works, and Google Maps is a tap away.
 */
export const useNavRoute = (tripId, navigation) => {
  const dispatch = useDispatch();
  const nav = useSelector(state => state.trip.nav);

  const fetchNavRoute = useCallback(
    async (targetKey, siteId, pos) => {
      const asked = {targetKey, origin: pos, at: Date.now(), road: null};
      dispatch(navRouteReceived(asked));
      if (tripId == null || !(Number(siteId) > 0)) {
        return;
      }
      try {
        const res = await navRoute(
          tripId,
          siteId,
          pos.latitude,
          pos.longitude,
          navigation,
        );
        if (ok(res)) {
          dispatch(
            navRouteReceived({...asked, road: res.data.data?.road ?? null}),
          );
        }
      } catch (e) {
        log.warn('nav route failed', {tripId, siteId, message: e?.message});
      }
    },
    [dispatch, tripId, navigation],
  );

  const endNav = useCallback(
    () => dispatch(navRouteReceived(null)),
    [dispatch],
  );

  return {nav, fetchNavRoute, endNav};
};

/**
 * Numbers each quote request, so only the answer to the newest one is kept.
 *
 * Module-level rather than a ref: two screens use useTripForm, and the quote
 * they show lives in one store, so "newest" has to mean newest app-wide.
 */
let quoteSeq = 0;

/**
 * The plan form: what it may offer, and what the current filters would give.
 *
 * Both halves come from the server. The options do because an interest with
 * nothing behind it must not be offered, and only the database knows which
 * those are. The quote does because the floor — days × stops per day — lives
 * in `ai_configs`, so an app that worked it out locally would eventually
 * promise a plan the server then refuses.
 */
export const useTripForm = () => {
  const dispatch = useDispatch();
  const {options, optionsLoading, quote, quoting} = useSelector(selectCart);

  /** Load the options once per visit to the form. */
  const load = useCallback(
    async navigation => {
      dispatch(optionsStarted());
      try {
        const res = await tripQuestionSet(navigation);
        if (ok(res)) {
          dispatch(optionsReceived(res.data.data));
          return true;
        }
      } catch (e) {
        log.error('question set failed', {message: e?.message});
      }
      dispatch(optionsReceived(null));
      return false;
    },
    [dispatch],
  );

  /**
   * Ask what the filters would give. Called as the traveller changes their
   * mind, so several requests can be in flight at once, and they do not come
   * back in the order they were sent. Only the newest is kept: an older
   * answer landing last would put "60 places" beside a filter set that gives
   * 45, and the arrival bus with it. A superseded answer is dropped
   * unread, and `quoting` stays true until the newest one arrives.
   */
  const ask = useCallback(
    async (filters, navigation) => {
      const seq = ++quoteSeq;
      dispatch(quoteStarted());
      try {
        const res = await quoteTrip(filters, navigation);
        if (seq !== quoteSeq) {
          return false;
        }
        // A refusal is still an answer here: `can_plan: false` with a reason
        // is exactly what the form needs in order to explain itself.
        dispatch(quoteReceived(res?.data?.data ?? null));
        return res?.data?.data?.can_plan === true;
      } catch (e) {
        if (seq !== quoteSeq) {
          return false;
        }
        log.error('quote failed', {message: e?.message});
        dispatch(quoteReceived(null));
      }
      return false;
    },
    [dispatch],
  );

  return {options, loading: optionsLoading, quote, quoting, load, ask};
};

/**
 * Step 2's list of places to pick from.
 *
 * Kept in the store rather than in the screen because the cart badge, the map
 * view and the list all read the same set, and because walking back from step
 * 3 should not refetch what has not changed.
 */
export const useTripPlaces = () => {
  const dispatch = useDispatch();
  const {browse, browseTowns, browseLoading, browseTruncated, minimum} =
    useSelector(selectCart);

  /**
   * Fetch for a filter set. Returns false on refusal so the screen can say
   * what happened rather than showing an empty list as if nothing matched.
   */
  const fetch = useCallback(
    async (filters, navigation) => {
      if (!filters?.town_site_ids?.length) {
        return false;
      }

      dispatch(browseStarted());

      try {
        const res = await browsePlaces(filters, navigation);

        if (ok(res)) {
          dispatch(browseReceived(res.data.data));
          return true;
        }

        log.warn('browse refused', {reason: res?.data?.data?.reason});
      } catch (e) {
        log.error('browse failed', {message: e?.message});
      }

      dispatch(browseReceived(null));
      return false;
    },
    [dispatch],
  );

  return {
    places: browse,
    towns: browseTowns,
    loading: browseLoading,
    truncated: browseTruncated,
    minimum,
    fetch,
  };
};

/**
 * Below this a leg is drawn as a walk, not a road trip. Distances are straight
 * lines rounded to 0.1 km, so two places next door come back as "0 km by
 * road" — true to the decimal, and no use to anyone deciding how to get there.
 */
const SHORT_WALK_KM = 0.5;

/** True for a leg with no bus that is close enough to walk. */
export const isShortWalk = leg =>
  !(leg?.bus && leg.bus.length) &&
  leg?.distance_km != null &&
  Number(leg.distance_km) < SHORT_WALK_KM;

/**
 * A place's category names, in the reader's language.
 *
 * The payload carries `name` and `mr_name` for each category, exactly as it
 * does for the place itself. Reading `c.name` straight is how a Marathi
 * screen came to print "Beach" underneath a Marathi place name — on the same
 * screen whose interest chips said "समुद्रकिनारा". One helper so that rule
 * lives in a single place rather than in each of the six screens that show
 * these rows.
 *
 * The language is read from the i18next instance rather than passed in: every
 * screen rendering these rows subscribes to it through `useTranslation`, so a
 * change re-renders the parent and these children along with it.
 */
export const categoryNames = place =>
  (place?.categories || [])
    .map(c => (i18n.language === 'mr' && c.mr_name ? c.mr_name : c.name))
    .filter(Boolean);
