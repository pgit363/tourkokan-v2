/**
 * Share your place — thin wrappers over comnPost / comnPostForm.
 *
 * Every endpoint is POST and JWT-gated (token auto-attached by
 * CommonServices). Callers read `res.data.success` and `res.data.data`.
 *
 * A refusal is HTTP 200 with `success: false` and `data.reason`, the trip
 * endpoints' convention, so the app can say each reason in the reader's
 * language: see reasonKey in ../communityPlace.
 *
 * A guest account is refused everywhere with `sign_in_required`.
 */
import {comnPost, comnPostForm} from './CommonServices';

const at = fix =>
  fix ? {latitude: fix.latitude, longitude: fix.longitude} : {};

/**
 * What the form may offer, and the live limits:
 *
 *   { categories: [{id, code, name, mr_name, parent_code}],
 *     towns: [{id, name, mr_name, distance_km}],
 *     rules: {min_accuracy_m, nearby_radius_m, match_radius_m, max_photos,
 *             points: {place_contributed, place_confirmed},
 *             daily_submissions, daily_confirmations} }
 *
 * Towns come nearest-first (with `distance_km`) when a position is given,
 * otherwise by name.
 */
export const communityOptions = (fix, navigation) =>
  comnPost('v2/community/options', at(fix), navigation);

/**
 * Places already within `nearby_radius_m` of the traveller, nearest first,
 * ten at most:
 *
 *   { places: [{id, name, mr_name, distance_m, status: 'listed'|'pending',
 *               community, can_confirm, mine, already_confirmed,
 *               confirmations, categories, image}] }
 */
export const communityNearby = (fix, navigation) =>
  comnPost('v2/community/nearby', at(fix), navigation);

/**
 * Add a place. `fields` are [name, value] pairs (submitFields) and `photos`
 * multipart parts (photoPart), sent as `photos[]`.
 *
 *   { outcome: 'submitted'|'confirmed', place: {...contribution} }
 *
 * 'confirmed' means someone had already added it: the server counted this as
 * a confirmation of theirs instead of making a second place.
 */
export const communitySubmit = (fields, photos, navigation) => {
  const form = new FormData();
  fields.forEach(([key, value]) => form.append(key, value));
  photos.forEach(part => form.append('photos[]', part));
  return comnPostForm('v2/community/submit', form, navigation);
};

/** "Yes, I'm here": confirm a place someone else added. `{place}` back. */
export const communityConfirm = (siteId, fix, navigation) =>
  comnPost(
    'v2/community/confirm',
    {
      site_id: siteId,
      latitude: fix?.latitude,
      longitude: fix?.longitude,
      accuracy_m: fix?.accuracy,
    },
    navigation,
  );

/**
 * The places the traveller added or confirmed, newest first, and their
 * points: `{places, points_earned, points_pending}`.
 */
export const myContributions = navigation =>
  comnPost('v2/community/mine', {}, navigation);
