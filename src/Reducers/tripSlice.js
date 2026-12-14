/**
 * The trip a traveller is filling — one cart, shared by every screen.
 *
 * Simpler than `favouritesSlice` on purpose. Favourites track a per-item
 * `serverValue` because each toggle is its own request and only that item comes
 * back. Here every cart endpoint returns the WHOLE cart, so the last server
 * response is always the complete truth: there is nothing to reconcile and no
 * per-item rollback target to keep.
 *
 * What is optimistic is only the in-flight marker, so a tapped checkbox can
 * show a spinner and ignore further taps without the list going stale.
 *
 * `minimum` and `canPlan` come from the server rather than being re-derived
 * here. The minimum lives in `ai_configs`, so an admin can change it without an
 * app release — an app that hardcoded 3 would silently disagree the moment it
 * moved.
 */
import {createSlice} from '@reduxjs/toolkit';

const initialState = {
  tripId: null,
  title: null,
  status: 'draft',
  days: 2,
  baseSiteId: null,
  count: 0,
  minimum: 3,
  canPlan: false,
  places: [],
  /** Step-1 answers as the server has them: towns, interests, radius. */
  filters: {},

  // ── Step 2: the places on offer ───────────────────────────────────────────
  /** What `trip/places` last returned for the current step-1 answers. */
  browse: [],
  /** The town NAMES the browse response reported, for step 2's caption. */
  browseTowns: [],
  browseLoading: false,
  /** True when the server capped the list rather than returning all of it. */
  browseTruncated: false,
  /** siteId -> true while an add or remove is in flight. */
  pending: {},
  loading: false,

  // ── Generation ────────────────────────────────────────────────────────────
  /** The finished plan, or null. Kept separate from the cart it came from. */
  itinerary: null,
  /** Which trip the plan above belongs to, so a different trip re-generates. */
  itineraryTripId: null,
  generating: false,
  /** A refusal reason from the server, which the screen maps to copy. */
  error: null,
  /** Seconds until a throttle lifts, and which throttle it was. */
  retryAfter: null,
  retryScope: null,
  /** Picked places that are no longer plannable. Usually 0. */
  unavailable: 0,
  /** Free plans left, as the server last reported them. */
  credits: null,
  /**
   * True when the server will refuse this traveller a plan until they sign
   * in (a guest, or an unverified account); null when it has not said — an
   * older backend — and the screens fall back to the app's own guest flag.
   */
  needsAccount: null,

  // ── The plan form ─────────────────────────────────────────────────────────
  /**
   * The form's options as the server serves them: towns, interests and the
   * live limits. Never shipped in the app — an interest nothing carries would
   * go on being offered until the next release.
   */
  options: null,
  optionsLoading: false,
  /** The last answer to "what would this filter set give me". Free to ask. */
  quote: null,
  quoting: false,

  // ── Adding to a plan already made ─────────────────────────────────────────
  /**
   * Places near a generated trip's towns, for its edit mode. Apart from
   * `browse` on purpose: that is step 2's list for the trip being built, and
   * searching here must not change what step 2 shows.
   */
  addable: [],
  addableLoading: false,
  addableFailed: false,

  // ── The trip map ──────────────────────────────────────────────────────────
  /**
   * Road routes by `${tripId}:${day}`. A value of null means the server had
   * none to give (no routing key, or Google did not answer), and the map
   * draws straight lines; an absent key means not asked yet.
   */
  roads: {},
  /**
   * In-app navigation: the road last asked for to the next stop —
   * {targetKey, origin, at, road}; `road` null means a straight line.
   */
  nav: null,
};

const trip = createSlice({
  name: 'trip',
  initialState,
  reducers: {
    cartLoading(state, action) {
      state.loading = action.payload !== false;
    },

    /** A tap has been sent; the checkbox shows a spinner and stops responding. */
    cartOpStarted(state, action) {
      state.pending[action.payload] = true;
    },

    /**
     * The server's view of the cart, which replaces ours entirely.
     * Payload is `res.data.data` from any cart endpoint.
     */
    cartReceived(state, action) {
      const d = action.payload || {};

      state.tripId = d.trip_id ?? null;
      state.title = d.title ?? null;
      state.status = d.status ?? 'draft';
      state.days = d.days ?? 2;
      state.baseSiteId = d.base_site_id ?? null;
      state.count = d.count ?? 0;
      state.minimum = d.minimum ?? 3;
      state.canPlan = !!d.can_plan;
      state.places = Array.isArray(d.places) ? d.places : [];
      // The stepper's step-1 answers, kept so walking back into step 1 finds
      // the towns and interests still ticked.
      state.filters = d.filters || {};
      // Every cart endpoint reports it, so the review screen's "N free plans
      // left" is this request's number rather than whatever the last
      // unrelated call left behind. Guarded so an older backend that does not
      // send it leaves the existing value alone instead of blanking it.
      if (d.credits != null) {
        state.credits = d.credits;
      }
      // Guarded the same way: absent means an older backend, not "no".
      if (typeof d.needs_account === 'boolean') {
        state.needsAccount = d.needs_account;
      }
      // Places the traveller ticked that can no longer be planned around.
      // Almost always 0; when it is not, a row has left the list and the
      // screens say why instead of letting it vanish.
      state.unavailable = d.unavailable ?? 0;
      state.pending = {};
      state.loading = false;
    },

    /**
     * The call failed. Only the spinner is cleared — the list on screen is
     * still what the server last confirmed, so there is nothing to undo.
     */
    cartOpFailed(state, action) {
      delete state.pending[action.payload];
      state.loading = false;
    },

    /** Signing out, or starting a fresh trip. */
    cartCleared() {
      return {...initialState};
    },

    /**
     * Someone signed in. Whether they still need an account is no longer
     * known; the next cart or question-set response says, and until then
     * the screens use the guest flag the sign-in has just written. Without
     * this the review screen went on asking a signed-in traveller to sign in
     * until its refresh came back.
     */
    accountChanged(state) {
      state.needsAccount = null;
    },

    generateStarted(state) {
      state.generating = true;
      state.error = null;
    },

    generateSucceeded(state, action) {
      state.generating = false;
      state.error = null;
      state.itinerary = action.payload?.itinerary ?? null;
      state.itineraryTripId = action.payload?.trip_id ?? null;
      state.credits = action.payload?.credits ?? state.credits;
      // The cart has become a trip; the cart screen should reflect that
      // rather than still offering to plan it.
      state.status = 'generated';
    },

    /**
     * The traveller saved their own changes to a plan. Replaces the plan in
     * state only when it is the same trip: a plan reopened from My Trips is
     * carried in the screen's params, and must not overwrite another trip's.
     */
    itineraryEdited(state, action) {
      const d = action.payload || {};
      if (d.trip_id != null && d.trip_id === state.itineraryTripId) {
        state.itinerary = d.itinerary ?? state.itinerary;
      }
      if (d.trip_id != null) {
        Object.keys(state.roads)
          .filter(k => k.startsWith(`${d.trip_id}:`))
          .forEach(k => delete state.roads[k]);
      }
    },

    /**
     * Payload is the server's `reason`, not a sentence. Copy is chosen in the
     * screen so the same reason can read differently in different places.
     */
    generateFailed(state, action) {
      state.generating = false;
      state.error = action.payload?.reason ?? 'generation_failed';
      // Seconds until the throttle lifts. Only a 429 carries one; every other
      // refusal clears it so a stale countdown cannot outlive its cause.
      state.retryAfter = action.payload?.retry_after ?? null;
      // Which throttle it was — 'hour' or 'day'. A day expressed in minutes
      // is 1440 of them, which is not something to say to anyone.
      state.retryScope = action.payload?.scope ?? null;
      if (action.payload?.credits != null) {
        state.credits = action.payload.credits;
      }
    },

    browseStarted(state) {
      state.browseLoading = true;
    },

    browseReceived(state, action) {
      const d = action.payload || {};

      state.browseLoading = false;
      state.browse = Array.isArray(d.places) ? d.places : [];
      state.browseTowns = Array.isArray(d.towns) ? d.towns : [];
      state.browseTruncated = !!d.truncated;
      // The server owns the minimum, so a browse response refreshes it too —
      // the step-2 counter and the cart footer then cannot disagree.
      if (d.minimum != null) {
        state.minimum = d.minimum;
      }
    },

    optionsStarted(state) {
      state.optionsLoading = true;
    },

    optionsReceived(state, action) {
      state.optionsLoading = false;
      state.options = action.payload ?? null;
      state.credits = action.payload?.credits ?? state.credits;
      if (typeof action.payload?.needs_account === 'boolean') {
        state.needsAccount = action.payload.needs_account;
      }
    },

    addableStarted(state) {
      state.addableLoading = true;
      state.addableFailed = false;
    },

    /** Null when the search failed: the sheet says so, rather than "none". */
    addableReceived(state, action) {
      state.addableLoading = false;
      state.addableFailed = action.payload == null;
      state.addable = Array.isArray(action.payload?.places) ? action.payload.places : [];
    },

    /**
     * A day's road route from the server, or null for straight lines. Any
     * saved edit to the plan clears them, as the stops they ran through may
     * have moved.
     */
    roadReceived(state, action) {
      const {tripId, day, road} = action.payload || {};
      state.roads[`${tripId}:${day}`] = road ?? null;
    },

    navRouteReceived(state, action) {
      state.nav = action.payload ?? null;
    },

    quoteStarted(state) {
      state.quoting = true;
    },

    /**
     * Null clears it — the filters changed and the old answer is about a set
     * the traveller is no longer asking for.
     */
    quoteReceived(state, action) {
      state.quoting = false;
      state.quote = action.payload ?? null;
      if (action.payload?.credits != null) {
        state.credits = action.payload.credits;
      }
    },
  },
});

export const {
  cartLoading,
  cartOpStarted,
  cartReceived,
  cartOpFailed,
  cartCleared,
  accountChanged,
  generateStarted,
  generateSucceeded,
  generateFailed,
  itineraryEdited,
  browseStarted,
  browseReceived,
  optionsStarted,
  optionsReceived,
  quoteStarted,
  quoteReceived,
  addableStarted,
  addableReceived,
  roadReceived,
  navRouteReceived,
} = trip.actions;

// ── Selectors ───────────────────────────────────────────────────────────────

export const selectCart = state => state.trip;
export const selectCartCount = state => state.trip.count;
export const selectCanPlan = state => state.trip.canPlan;

/** Is this place already in the trip? Drives the ticked state on a card. */
export const selectInCart = siteId => state =>
  state.trip.places.some(p => p.id === siteId);

export const selectCartPending = siteId => state => !!state.trip.pending[siteId];

export const selectItinerary = state => state.trip.itinerary;
export const selectGenerating = state => state.trip.generating;
export const selectGenerateError = state => state.trip.error;

export default trip.reducer;
