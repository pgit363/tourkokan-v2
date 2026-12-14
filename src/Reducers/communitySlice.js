/**
 * Share your place — what the server has said, shared by every screen.
 *
 * The form itself (the name being typed, the photos picked) is the screen's:
 * it is the traveller's unsaved work, not server data. What lives here is the
 * form's options, the places near them, and their contributions, so the Home
 * card, the share screen and My contributions read one copy.
 *
 * A submit or confirm that worked puts its contribution straight into `mine`,
 * so My contributions shows it before it has been asked again. The point
 * totals are left alone until it is: they are the ledger's sums, and adding
 * them up here would be the app guessing at the server's arithmetic.
 */
import {createSlice} from '@reduxjs/toolkit';
import {mergeContribution} from '../Services/communityPlace';

const initialState = {
  /** `community/options`: categories, towns and the live rules. */
  options: null,
  optionsLoading: false,
  optionsFailed: false,

  /** `community/nearby` for the last position asked about. */
  nearby: [],
  nearbyLoading: false,
  nearbyFailed: false,
  /** Site id -> true while a confirmation is in flight. */
  confirming: {},

  submitting: false,

  /** `community/mine`. Null until loaded, so "none yet" differs from "not asked". */
  mine: null,
  pointsEarned: 0,
  pointsPending: 0,
  mineLoading: false,
  mineFailed: false,
};

const community = createSlice({
  name: 'community',
  initialState,
  reducers: {
    optionsStarted(state) {
      state.optionsLoading = true;
      state.optionsFailed = false;
    },

    /**
     * Null when the call failed: the options already held are kept, since
     * the ones from a moment ago are better than none.
     */
    optionsReceived(state, action) {
      state.optionsLoading = false;
      state.optionsFailed = action.payload == null;
      if (action.payload) {
        state.options = action.payload;
      }
    },

    nearbyStarted(state) {
      state.nearbyLoading = true;
      state.nearbyFailed = false;
    },

    /** Null when the search failed: the screen says so, rather than "none". */
    nearbyReceived(state, action) {
      state.nearbyLoading = false;
      state.nearbyFailed = action.payload == null;
      state.nearby = Array.isArray(action.payload?.places)
        ? action.payload.places
        : [];
    },

    nearbyCleared(state) {
      state.nearby = [];
      state.nearbyLoading = false;
      state.nearbyFailed = false;
    },

    confirmStarted(state, action) {
      state.confirming[action.payload] = true;
    },

    /**
     * `place` is the server's contribution on success, null on refusal. On
     * success the row in the nearby list stops offering to be confirmed.
     */
    confirmFinished(state, action) {
      const {siteId, place} = action.payload || {};
      delete state.confirming[siteId];
      if (!place) {
        return;
      }
      state.nearby = state.nearby.map(p =>
        p.id === siteId
          ? {
              ...p,
              can_confirm: false,
              already_confirmed: true,
              confirmations: place.confirmations ?? p.confirmations,
            }
          : p,
      );
      if (state.mine) {
        state.mine = mergeContribution(state.mine, place);
      }
    },

    submitStarted(state) {
      state.submitting = true;
    },

    submitFinished(state, action) {
      state.submitting = false;
      if (action.payload && state.mine) {
        state.mine = mergeContribution(state.mine, action.payload);
      }
    },

    mineStarted(state) {
      state.mineLoading = true;
      state.mineFailed = false;
    },

    /** Null when the call failed; the list already shown stays. */
    mineReceived(state, action) {
      const d = action.payload;
      state.mineLoading = false;
      state.mineFailed = d == null;
      if (d) {
        state.mine = Array.isArray(d.places) ? d.places : [];
        state.pointsEarned = Number(d.points_earned) || 0;
        state.pointsPending = Number(d.points_pending) || 0;
      }
    },
  },
  extraReducers: builder => {
    // A 401 dispatches plain 'ResetStore' (see CommonServices). Contributions
    // belong to the account that signed out, so they go with it.
    builder.addMatcher(
      action => action.type === 'ResetStore',
      () => ({...initialState}),
    );
  },
});

export const {
  optionsStarted,
  optionsReceived,
  nearbyStarted,
  nearbyReceived,
  nearbyCleared,
  confirmStarted,
  confirmFinished,
  submitStarted,
  submitFinished,
  mineStarted,
  mineReceived,
} = community.actions;

export const selectCommunity = state => state.community;

export default community.reducer;
