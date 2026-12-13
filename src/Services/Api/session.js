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
