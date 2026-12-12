/**
 * Who may make a plan, and how a sign-in started from the trip finds its way
 * back to it. Kept apart from the screens so the decisions can be tested.
 *
 * Making a plan needs a verified account. That is deliberate — free plans are
 * granted against an identity, and a guest costs nothing to create — so the
 * review screen says so up front instead of letting a guest walk into the
 * refusal after tapping "Make my plan".
 */
import STRING from './Constants/STRINGS';

/**
 * True when this traveller will be refused a plan until they sign in.
 *
 * The server's answer wins: the trip/cart and trip/questionSet responses
 * carry `needs_account`, which also covers a signed-in account that has not
 * been verified. An older backend does not send it (null), and then the
 * app's own guest flag stands in.
 */
export const needsAccount = (serverFlag, isGuest) =>
  typeof serverFlag === 'boolean' ? serverFlag : !!isGuest;

/**
 * The review footer's line, as a translation key and its values.
 *
 * A reason to wait comes first — a sign-in will not fix too few places. Then
 * a traveller who must sign in is told what an account brings, never "N free
 * plans left": those plans are not theirs to use until they have one.
 */
export const reviewVerdict = ({needed = 0, credits = null, mustSignIn}) => {
  if (needed > 0) {
    return {key: 'TRIP.STEP3_TOO_FEW', params: {needed}};
  }
  if (mustSignIn) {
    return credits != null
      ? {key: 'TRIP.STEP4_SIGNIN_VERDICT', params: {count: credits}}
      : {key: 'TRIP.STEP4_SIGNIN_VERDICT_FREE', params: {}};
  }
  if (credits != null) {
    return {key: 'TRIP.PLANS_LEFT', params: {count: credits}};
  }

  return {key: 'TRIP.FREE_FOREVER', params: {}};
};

/** Where a sign-in started from the trip comes back to: the review screen. */
export const tripReturn = ({express} = {}) => ({
  name: STRING.SCREEN.TRIP_REVIEW,
  params: {express: !!express},
});

/** The return target a sign-in screen was opened with, or null. */
export const returnTarget = route => {
  const target = route?.params?.returnTo;
  return target && typeof target.name === 'string' ? target : null;
};

/**
 * Params for the next sign-in screen, carrying the return target along.
 *
 * Every hop has to pass it on — email, OTP, password, sign-up — or the
 * screen that finally signs the traveller in no longer knows where they
 * came from, and drops them on Home with their trip behind them.
 */
export const withReturn = (route, params) => {
  const returnTo = returnTarget(route);
  return returnTo ? {...(params || {}), returnTo} : params;
};

/**
 * The navigation state a successful sign-in resets to.
 *
 * Always a reset, so no sign-in screen is left behind to go Back to. From
 * the trip: Home with the trip on top, so the traveller lands where they
 * were and Back still reaches Home. Otherwise Home alone, as before.
 */
export const afterSignIn = (returnTo, homeRouteName) =>
  returnTo
    ? {
        index: 1,
        routes: [
          {name: homeRouteName},
          {name: returnTo.name, params: returnTo.params},
        ],
      }
    : {index: 0, routes: [{name: homeRouteName}]};
