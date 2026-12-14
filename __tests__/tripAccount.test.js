import tripReducer, {
  accountChanged,
  cartCleared,
  cartReceived,
  optionsReceived,
} from '../src/Reducers/tripSlice';
import {
  afterSignIn,
  needsAccount,
  returnTarget,
  reviewVerdict,
  tripReturn,
  withReturn,
} from '../src/Services/tripAccount';

describe('needsAccount', () => {
  it('takes the server at its word when it says', () => {
    expect(needsAccount(true, false)).toBe(true);
    expect(needsAccount(false, true)).toBe(false);
  });

  it('falls back to the guest flag for a backend that does not say', () => {
    expect(needsAccount(null, true)).toBe(true);
    expect(needsAccount(undefined, true)).toBe(true);
    expect(needsAccount(null, false)).toBe(false);
    expect(needsAccount(undefined, undefined)).toBe(false);
  });
});

describe('reviewVerdict', () => {
  it('names the places still missing before anything else', () => {
    expect(reviewVerdict({needed: 2, credits: 3, mustSignIn: true})).toEqual({
      key: 'TRIP.STEP3_TOO_FEW',
      params: {needed: 2},
    });
  });

  it('tells a guest what an account brings, not plans left', () => {
    expect(reviewVerdict({needed: 0, credits: 3, mustSignIn: true})).toEqual({
      key: 'TRIP.STEP4_SIGNIN_VERDICT',
      params: {count: 3},
    });
    expect(reviewVerdict({credits: null, mustSignIn: true})).toEqual({
      key: 'TRIP.STEP4_SIGNIN_VERDICT_FREE',
      params: {},
    });
  });

  it('keeps the plans-left line for a traveller who can plan', () => {
    expect(reviewVerdict({needed: 0, credits: 0, mustSignIn: false})).toEqual({
      key: 'TRIP.PLANS_LEFT',
      params: {count: 0},
    });
    expect(reviewVerdict({mustSignIn: false})).toEqual({
      key: 'TRIP.FREE_FOREVER',
      params: {},
    });
  });
});

describe('the way back from sign-in', () => {
  const back = tripReturn({express: true});

  it('points at the review screen, keeping how the trip was being made', () => {
    expect(back).toEqual({name: 'TripReview', params: {express: true}});
    expect(tripReturn()).toEqual({
      name: 'TripReview',
      params: {express: false},
    });
  });

  it('reads the target off a route, and ignores anything else', () => {
    expect(returnTarget({params: {returnTo: back}})).toBe(back);
    expect(returnTarget({params: {returnTo: 'TripReview'}})).toBeNull();
    expect(returnTarget({params: {}})).toBeNull();
    expect(returnTarget(undefined)).toBeNull();
  });

  it('passes the target on to the next sign-in screen', () => {
    const route = {params: {returnTo: back}};

    expect(withReturn(route, {email: 'a@b.c'})).toEqual({
      email: 'a@b.c',
      returnTo: back,
    });
    expect(withReturn(route)).toEqual({returnTo: back});
  });

  it('leaves the params alone when sign-in did not start from the trip', () => {
    expect(withReturn({params: {}}, {email: 'a@b.c'})).toEqual({
      email: 'a@b.c',
    });
    expect(withReturn({params: {}})).toBeUndefined();
  });

  it('lands on the trip with Home behind it, or on Home alone', () => {
    expect(afterSignIn(back, 'Home')).toEqual({
      index: 1,
      routes: [{name: 'Home'}, {name: 'TripReview', params: {express: true}}],
    });
    expect(afterSignIn(null, 'Home')).toEqual({
      index: 0,
      routes: [{name: 'Home'}],
    });
  });
});

describe('needsAccount in the trip store', () => {
  const start = tripReducer(undefined, {type: '@@init'});

  it('is unknown until the server says', () => {
    expect(start.needsAccount).toBeNull();
  });

  it('is taken from the cart and from the question set', () => {
    const fromCart = tripReducer(start, cartReceived({needs_account: true}));
    expect(fromCart.needsAccount).toBe(true);

    const fromForm = tripReducer(
      fromCart,
      optionsReceived({towns: [], needs_account: false}),
    );
    expect(fromForm.needsAccount).toBe(false);
  });

  it('is left alone by a response from an older backend', () => {
    const known = tripReducer(start, cartReceived({needs_account: true}));

    expect(tripReducer(known, cartReceived({trip_id: 4})).needsAccount).toBe(
      true,
    );
    expect(tripReducer(known, optionsReceived({towns: []})).needsAccount).toBe(
      true,
    );
  });

  it('is forgotten when someone signs in, or the trip is cleared', () => {
    const known = tripReducer(start, cartReceived({needs_account: true}));

    expect(tripReducer(known, accountChanged()).needsAccount).toBeNull();
    expect(tripReducer(known, cartCleared()).needsAccount).toBeNull();
  });
});
