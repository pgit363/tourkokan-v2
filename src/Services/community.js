/**
 * The one way to read or change "Share your place" state, anywhere in the app.
 *
 * Screens do not call the community API directly. Each hook here reads its
 * part of the community slice and offers the calls that change it, the way
 * `trip.js` does for the trip cart.
 *
 * Calls that can be refused resolve `{ok: true, ...}` or `{ok: false, reason}`
 * with the server's reason code, or one of the transport's own: `timeout`,
 * `rate_limited`, `invalid` or `network` (see reasonFrom). The screen turns a
 * reason into a sentence with reasonKey, so this file never chooses copy.
 */
import {useCallback} from 'react';
import {useDispatch, useSelector} from 'react-redux';
import {createLogger} from './Logger';
import {
  communityConfirm,
  communityNearby,
  communityOptions,
  communitySubmit,
  myContributions,
} from './Api/CommunityServices';
import {
  canContinue,
  photoPart,
  reasonFrom,
  rulesOf,
  submitFields,
} from './communityPlace';
import {
  confirmFinished,
  confirmStarted,
  mineReceived,
  mineStarted,
  nearbyCleared,
  nearbyReceived,
  nearbyStarted,
  optionsReceived,
  optionsStarted,
  selectCommunity,
  submitFinished,
  submitStarted,
} from '../Reducers/communitySlice';

const log = createLogger('community');

/** True when the envelope says the call worked. HTTP 200 alone does not. */
const ok = res => res?.data?.success === true;

/** Numbers each options request, so only the newest answer is kept. */
let optionsSeq = 0;

/**
 * The form's options: kinds, towns and the live rules.
 *
 * Asked once without a position (for the rules and kinds) and again with one
 * once the traveller has a fix, which brings the towns back nearest-first.
 * Resolves the reason when refused, null when it worked.
 *
 * Only the newest request's answer is kept. On a slow line the first,
 * position-less one can land after the one with the fix, and would put the
 * towns back in A–Z order without their distances; it is dropped unread,
 * and `loading` stays on until the newest has answered.
 */
export const useCommunityOptions = () => {
  const dispatch = useDispatch();
  const {options, optionsLoading, optionsFailed} = useSelector(selectCommunity);

  const load = useCallback(
    async (fix, navigation) => {
      const seq = ++optionsSeq;
      dispatch(optionsStarted());
      try {
        const res = await communityOptions(fix, navigation);
        if (seq !== optionsSeq) {
          return null;
        }
        if (ok(res)) {
          dispatch(optionsReceived(res.data.data || {}));
          return null;
        }
        dispatch(optionsReceived(null));
        return reasonFrom(res);
      } catch (e) {
        if (seq !== optionsSeq) {
          return null;
        }
        log.error('options failed', {message: e?.message});
        dispatch(optionsReceived(null));
        return 'network';
      }
    },
    [dispatch],
  );

  return {options, loading: optionsLoading, failed: optionsFailed, load};
};

/** Numbers each nearby search, so only the newest answer is kept. */
let nearbySeq = 0;

/**
 * "Is it one of these?" — places already within reach of the traveller.
 *
 * A refreshed position asks again while the last answer may still be on its
 * way; the older answer is dropped unread rather than landing last and
 * listing places around where the traveller no longer is.
 */
export const useNearbyPlaces = () => {
  const dispatch = useDispatch();
  const {nearby, nearbyLoading, nearbyFailed, confirming} =
    useSelector(selectCommunity);

  const search = useCallback(
    async (fix, navigation) => {
      if (!fix) {
        return null;
      }
      const seq = ++nearbySeq;
      dispatch(nearbyStarted());
      try {
        const res = await communityNearby(fix, navigation);
        if (seq !== nearbySeq) {
          return null;
        }
        dispatch(nearbyReceived(ok(res) ? res.data.data || {} : null));
        return ok(res) ? null : reasonFrom(res);
      } catch (e) {
        if (seq !== nearbySeq) {
          return null;
        }
        log.error('nearby failed', {message: e?.message});
        dispatch(nearbyReceived(null));
        return 'network';
      }
    },
    [dispatch],
  );

  const clear = useCallback(() => {
    nearbySeq += 1;
    dispatch(nearbyCleared());
  }, [dispatch]);

  return {
    places: nearby,
    loading: nearbyLoading,
    failed: nearbyFailed,
    confirming,
    search,
    clear,
  };
};

/**
 * "Yes, I'm here — confirm it." A second tap while the first is in flight is
 * ignored rather than sent twice.
 *
 * A fix the server would refuse is refused here, with the server's own
 * reason, before anything is sent: a refreshed position can be worse than
 * the one the list was found with, or carry no accuracy at all, which the
 * server answers with a 422 the traveller could do nothing about.
 */
export const useConfirmPlace = () => {
  const dispatch = useDispatch();
  const {confirming, options} = useSelector(selectCommunity);

  const confirm = useCallback(
    async (siteId, fix, navigation) => {
      if (siteId == null || !fix || confirming[siteId]) {
        return {ok: false, reason: null};
      }
      if (!canContinue(fix, rulesOf(options))) {
        return {ok: false, reason: 'inaccurate_location'};
      }
      dispatch(confirmStarted(siteId));
      try {
        const res = await communityConfirm(siteId, fix, navigation);
        if (ok(res)) {
          const place = res.data.data?.place || null;
          dispatch(confirmFinished({siteId, place}));
          return {ok: true, place};
        }
        dispatch(confirmFinished({siteId, place: null}));
        return {ok: false, reason: reasonFrom(res)};
      } catch (e) {
        log.error('confirm failed', {siteId, message: e?.message});
        dispatch(confirmFinished({siteId, place: null}));
        return {ok: false, reason: 'network'};
      }
    },
    [dispatch, confirming, options],
  );

  return {confirming, confirm};
};

/**
 * Sending the form. Resolves `{ok: true, outcome, place}`, where outcome is
 * 'submitted' or 'confirmed' (someone had already added it), or
 * `{ok: false, reason, data}` — `data.place` names the listing an
 * `already_listed` refusal is about.
 */
export const useSharePlace = () => {
  const dispatch = useDispatch();
  const {submitting} = useSelector(selectCommunity);

  const submit = useCallback(
    async (draft, fix, navigation) => {
      if (submitting) {
        return {ok: false, reason: null};
      }
      dispatch(submitStarted());
      try {
        const res = await communitySubmit(
          submitFields(draft, fix),
          (draft?.photos || []).map(photoPart),
          navigation,
        );
        if (ok(res)) {
          const d = res.data.data || {};
          dispatch(submitFinished(d.place || null));
          return {
            ok: true,
            outcome: d.outcome === 'confirmed' ? 'confirmed' : 'submitted',
            place: d.place || null,
          };
        }
        dispatch(submitFinished(null));
        return {
          ok: false,
          reason: reasonFrom(res),
          data: res?.data?.data || null,
        };
      } catch (e) {
        log.error('submit failed', {message: e?.message});
        dispatch(submitFinished(null));
        return {ok: false, reason: 'network', data: null};
      }
    },
    [dispatch, submitting],
  );

  return {submitting, submit};
};

/** The traveller's own contributions and points, for My contributions. */
export const useMyContributions = () => {
  const dispatch = useDispatch();
  const {mine, pointsEarned, pointsPending, mineLoading, mineFailed} =
    useSelector(selectCommunity);

  const load = useCallback(
    async navigation => {
      dispatch(mineStarted());
      try {
        const res = await myContributions(navigation);
        if (ok(res)) {
          dispatch(mineReceived(res.data.data || {}));
          return null;
        }
        dispatch(mineReceived(null));
        return reasonFrom(res);
      } catch (e) {
        log.error('my contributions failed', {message: e?.message});
        dispatch(mineReceived(null));
        return 'network';
      }
    },
    [dispatch],
  );

  return {
    places: mine,
    pointsEarned,
    pointsPending,
    loading: mineLoading,
    failed: mineFailed,
    load,
  };
};
