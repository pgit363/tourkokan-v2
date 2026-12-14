import React from 'react';
import renderer, {act} from 'react-test-renderer';
import {Provider} from 'react-redux';
import {configureStore} from '@reduxjs/toolkit';
import communityReducer from '../src/Reducers/communitySlice';
import {useCommunityOptions, useConfirmPlace} from '../src/Services/community';
import {
  communityConfirm,
  communityOptions,
} from '../src/Services/Api/CommunityServices';

jest.mock('../src/Services/Api/CommunityServices', () => ({
  communityConfirm: jest.fn(),
  communityNearby: jest.fn(),
  communityOptions: jest.fn(),
  communitySubmit: jest.fn(),
  myContributions: jest.fn(),
}));

/** A promise the test settles when it chooses. */
const later = () => {
  let resolve;
  const promise = new Promise(r => {
    resolve = r;
  });
  return {promise, resolve};
};

const answer = data => ({status: 200, data: {success: true, data}});

const rules = {min_accuracy_m: 50, max_photos: 3};

/** Hooks mounted on a store of their own; `hooks` always holds the latest. */
const mount = () => {
  const store = configureStore({reducer: {community: communityReducer}});
  const hooks = {};
  const Probe = () => {
    hooks.options = useCommunityOptions();
    hooks.confirm = useConfirmPlace();
    return null;
  };
  act(() => {
    renderer.create(
      <Provider store={store}>
        <Probe />
      </Provider>,
    );
  });
  return {store, hooks};
};

const fix = accuracy => ({latitude: 16.0423, longitude: 73.461, accuracy});

beforeEach(() => {
  jest.clearAllMocks();
});

describe('the form’s options', () => {
  const byName = answer({
    rules,
    towns: [
      {id: 1, name: 'Achara', distance_km: null},
      {id: 12, name: 'Kudal', distance_km: null},
    ],
  });
  const nearest = answer({
    rules,
    towns: [
      {id: 12, name: 'Kudal', distance_km: 2.4},
      {id: 1, name: 'Achara', distance_km: 21},
    ],
  });

  it('keeps the nearest-first towns when the position-less answer lands last', async () => {
    const {store, hooks} = mount();
    const plain = later();
    const withFix = later();
    communityOptions
      .mockReturnValueOnce(plain.promise)
      .mockReturnValueOnce(withFix.promise);

    let first;
    let second;
    await act(async () => {
      first = hooks.options.load(null);
      second = hooks.options.load(fix(8));
    });

    await act(async () => {
      withFix.resolve(nearest);
      await second;
    });
    expect(store.getState().community.options.towns[0]).toEqual({
      id: 12,
      name: 'Kudal',
      distance_km: 2.4,
    });

    // The slow first answer arrives after it, and is dropped.
    await act(async () => {
      plain.resolve(byName);
      await first;
    });
    expect(store.getState().community.options.towns[0].distance_km).toBe(2.4);
    expect(store.getState().community.optionsLoading).toBe(false);
  });

  it('stays loading until the newest request has answered', async () => {
    const {store, hooks} = mount();
    const plain = later();
    const withFix = later();
    communityOptions
      .mockReturnValueOnce(plain.promise)
      .mockReturnValueOnce(withFix.promise);

    let first;
    let second;
    await act(async () => {
      first = hooks.options.load(null);
      second = hooks.options.load(fix(8));
    });

    await act(async () => {
      plain.resolve(byName);
      await first;
    });
    expect(store.getState().community.optionsLoading).toBe(true);
    expect(store.getState().community.options).toBeNull();

    await act(async () => {
      withFix.resolve(nearest);
      await second;
    });
    expect(store.getState().community.optionsLoading).toBe(false);
    expect(store.getState().community.options.towns[0].id).toBe(12);
  });
});

describe('confirming a place', () => {
  it('does not send a position the server would refuse', async () => {
    const {hooks} = mount();
    let r;

    // A refreshed fix with no accuracy: the server would answer 422.
    await act(async () => {
      r = await hooks.confirm.confirm(7, fix(null));
    });
    expect(r).toEqual({ok: false, reason: 'inaccurate_location'});

    // Worse than the limit.
    await act(async () => {
      r = await hooks.confirm.confirm(7, fix(120));
    });
    expect(r).toEqual({ok: false, reason: 'inaccurate_location'});
    expect(communityConfirm).not.toHaveBeenCalled();
  });

  it('sends a good one', async () => {
    const {hooks} = mount();
    communityConfirm.mockResolvedValueOnce(
      answer({place: {id: 7, role: 'confirmed', status: 'pending'}}),
    );
    let r;
    await act(async () => {
      r = await hooks.confirm.confirm(7, fix(12));
    });
    expect(communityConfirm).toHaveBeenCalledWith(7, fix(12), undefined);
    expect(r.ok).toBe(true);
    expect(r.place.id).toBe(7);
  });
});
