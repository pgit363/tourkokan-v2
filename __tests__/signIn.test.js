/**
 * Signing in: a stale 401 must not sign out the person who just signed in
 * (src/Services/Api/session.js), and the welcome screen that covers the hop
 * to Home comes and goes as it should (src/Reducers/welcomeSlice.js).
 */
import {rejectsCurrentSession} from '../src/Services/Api/session';
import welcome, {welcomeHidden, welcomeShown} from '../src/Reducers/welcomeSlice';

describe('rejectsCurrentSession', () => {
  test('a 401 for the token on the phone ends the session', () => {
    expect(rejectsCurrentSession('token-a', 'token-a')).toBe(true);
  });

  test('a request sent before sign-in, with no token, does not sign anyone out', () => {
    // The unread check fires as the Google sheet closes; its 401 can land
    // after the new token is saved.
    expect(rejectsCurrentSession(null, 'new-token')).toBe(false);
  });

  test('an answer for an earlier session does not end the new one', () => {
    expect(rejectsCurrentSession('old-token', 'new-token')).toBe(false);
  });

  test('with no token on the phone, a 401 is handled as before', () => {
    expect(rejectsCurrentSession(null, null)).toBe(true);
    expect(rejectsCurrentSession('old-token', null)).toBe(true);
  });
});

describe('welcome slice', () => {
  const start = welcome(undefined, {type: '@@init'});

  test('starts hidden, shows on sign-in and hides when Home is drawn', () => {
    expect(start).toEqual({visible: false});
    const shown = welcome(start, welcomeShown());
    expect(shown).toEqual({visible: true});
    expect(welcome(shown, welcomeHidden())).toEqual({visible: false});
  });

  test('a sign-out takes it down', () => {
    const shown = welcome(start, welcomeShown());
    expect(welcome(shown, {type: 'ResetStore'})).toEqual({visible: false});
  });
});
