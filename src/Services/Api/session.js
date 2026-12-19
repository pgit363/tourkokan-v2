/* global atob */
/**
 * Whether a 401 from the server ends the session that is on the phone now.
 *
 * A 401 says the token a request carried is no good. That is only news about
 * the current session if the request carried the current token. A request sent
 * with no token, or with one a sign-in has since replaced, was answered for a
 * session that no longer exists: the unread-count check that fires as the
 * Google account sheet closes goes out with no token, and its 401 can arrive
 * after the new token is saved. Treating that as a sign-out deleted the token
 * of the person who had just signed in and dropped them back on the login
 * screen.
 *
 * With no token on the phone at all there is nothing to protect, so a 401 is
 * handled as it always was: clear what is left and go to sign-in.
 */
export const rejectsCurrentSession = (sentToken, currentToken) =>
  !currentToken || sentToken === currentToken;

/**
 * When a token was issued, in ms since 1970, read from its own `iat` claim.
 * Null for anything that is not a readable JWT; the app then simply does not
 * renew ahead of time, and a refused request still renews.
 */
export const issuedAt = token => {
  if (typeof token !== 'string') return null;
  const part = token.split('.')[1];
  // atob is a global in React Native 0.74+ and in Node.
  if (!part || typeof atob !== 'function') return null;
  try {
    const b64 = part.replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const iat = JSON.parse(atob(padded)).iat;
    return Number.isFinite(iat) ? iat * 1000 : null;
  } catch (e) {
    return null;
  }
};

/**
 * A sign-in lasts a week on the server. Renewing it once it is a few days old,
 * whenever the app is opened, means an active traveller is never refused.
 */
export const RENEW_AFTER_MS = 3 * 24 * 60 * 60 * 1000;

export const needsRenewal = (token, nowMs, afterMs = RENEW_AFTER_MS) => {
  const at = issuedAt(token);
  return at !== null && nowMs - at >= afterMs;
};

/**
 * What to do when a request is refused with a 401.
 *
 *  - 'retry'    The token has changed since the request left (a renewal or a
 *               new sign-in): send it again with the current one.
 *  - 'renew'    The current token was refused: try to renew it, then resend.
 *  - 'sign-out' There is nothing to renew (no token was sent, or none is
 *               on the phone): handled as before.
 */
export const after401 = (sentToken, currentToken) => {
  if (sentToken && currentToken && sentToken !== currentToken) return 'retry';
  if (sentToken && currentToken) return 'renew';
  return 'sign-out';
};

/**
 * Runs `fn` once for any number of callers at the same moment: when several
 * requests are refused together they share one renewal instead of each
 * renewing (and each blacklisting the token the others just got).
 */
export const singleFlight = fn => {
  let pending = null;
  return (...args) => {
    if (!pending) {
      pending = Promise.resolve()
        .then(() => fn(...args))
        .finally(() => {
          pending = null;
        });
    }
    return pending;
  };
};
