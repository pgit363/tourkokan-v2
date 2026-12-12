/**
 * Sharing a place — the rules the screens apply, kept apart so they can be
 * tested without a phone (__tests__/communityPlace.test.js).
 *
 * The server decides everything that matters: whether two people are at the
 * same place, whether a town is close enough, who gets points. What lives here
 * is only what the app has to know before it asks — is the GPS fix good enough
 * to send, is the form filled in — and how to say each answer that comes back.
 *
 * Every limit has a default for the moment before `community/options` answers,
 * and the server's value replaces it as soon as it does, so an admin changing
 * a limit never needs an app release. Points have no default on purpose: a
 * number shown before the server said it could be the wrong one.
 */

/** Until the server's own rules arrive. Mirrors config/community.php. */
export const DEFAULT_RULES = {
  min_accuracy_m: 50,
  nearby_radius_m: 100,
  match_radius_m: 25,
  max_photos: 3,
  points: null,
  daily_submissions: null,
  daily_confirmations: null,
};

/** The upload rules the server checks: jpeg/png/webp, 5 MB each. */
export const PHOTO_TYPES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
];
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

/**
 * Labels the picker leaves on a photo it has already turned into a JPEG.
 * On Android, image-picker re-encodes every photo it resizes (the screen
 * always asks for quality 0.8, so that is every photo) as JPEG, but keeps a
 * HEIC/HEIF original's type and `.heic` name. The bytes are what the server
 * checks, so these go up relabelled as the JPEG they are.
 */
export const REENCODED_TYPES = ['image/heic', 'image/heif'];

export const NAME_MIN = 2;
export const NAME_MAX = 100;
export const DESCRIPTION_MAX = 1000;

/** The server's limits, with the defaults filling anything it left out. */
export const rulesOf = options => {
  const r = options?.rules || {};
  const merged = {...DEFAULT_RULES};
  Object.keys(DEFAULT_RULES).forEach(k => {
    if (r[k] != null) {
      merged[k] = r[k];
    }
  });
  return merged;
};

/**
 * Points a kind of contribution earns, or null when the server has not said.
 * `kind` is the bonus code: place_contributed or place_confirmed.
 */
export const pointsFor = (options, kind) => {
  const n = Number(options?.rules?.points?.[kind]);
  return Number.isFinite(n) && n > 0 ? n : null;
};

// ── Where are you? ───────────────────────────────────────────────────────────

/**
 * A Geolocation result as the screen keeps it, or null when it carries no
 * usable position. `accuracy` is the phone's own estimate, in metres.
 */
export const fixFrom = position => {
  const c = position?.coords;
  const latitude = Number(c?.latitude);
  const longitude = Number(c?.longitude);
  if (
    c?.latitude == null ||
    c?.longitude == null ||
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    Math.abs(latitude) > 90 ||
    Math.abs(longitude) > 180
  ) {
    return null;
  }
  const accuracy = Number(c?.accuracy);
  return {
    latitude,
    longitude,
    accuracy: Number.isFinite(accuracy) && accuracy > 0 ? accuracy : null,
    at: position?.timestamp ?? null,
  };
};

/**
 * 'none' before any fix, 'good' when it may be sent, 'poor' otherwise.
 *
 * A fix with no accuracy at all is poor, not good: the server refuses a
 * position it cannot judge, so letting it through would only move the
 * refusal to the end of the form.
 */
export const fixState = (fix, rules = DEFAULT_RULES) => {
  if (!fix) {
    return 'none';
  }
  const limit = Number(rules?.min_accuracy_m) || DEFAULT_RULES.min_accuracy_m;
  return fix.accuracy != null && fix.accuracy <= limit ? 'good' : 'poor';
};

/** May the traveller go on from "Where are you?" */
export const canContinue = (fix, rules) => fixState(fix, rules) === 'good';

/**
 * How long before the search began a fix may have been taken and still count
 * as where the traveller is now.
 */
export const FIX_SLACK_MS = 10000;

/**
 * Was this fix taken after we asked, give or take FIX_SLACK_MS?
 *
 * An iPhone answers a new search with its last known position first, which
 * can be minutes old and from the previous bus stop, and with a good
 * accuracy figure, since that is how accurate it was back then. Its time is
 * the only thing that gives it away. A fix with no time cannot be judged and
 * is taken as it is.
 */
export const isFreshFix = (fix, since, slack = FIX_SLACK_MS) => {
  if (!fix) {
    return false;
  }
  const at = Number(fix.at);
  if (fix.at == null || !Number.isFinite(at) || !Number.isFinite(since)) {
    return true;
  }
  return at >= since - slack;
};

/**
 * The better of two fixes while a search goes on: the more accurate one, one
 * with an accuracy over one without, and the newer on a tie.
 */
export const betterFix = (best, next) => {
  if (!next) {
    return best || null;
  }
  if (!best) {
    return next;
  }
  if (next.accuracy == null) {
    return best.accuracy == null ? next : best;
  }
  if (best.accuracy == null) {
    return next;
  }
  return next.accuracy <= best.accuracy ? next : best;
};

/**
 * Coarser than this after a full search, an iPhone fix is not GPS at all: it
 * is what the phone gives an app that may only know roughly where it is.
 */
export const APPROXIMATE_M = 1000;

/**
 * Why a fix cannot be sent, as the sentence to show. On iPhone, a fix of a
 * kilometre or more almost always means Precise Location is off for the app,
 * which no amount of waiting or refreshing changes, so it says that instead.
 */
export const poorFixKey = (fix, platform) => {
  if (fix?.accuracy == null) {
    return 'COMMUNITY.ACCURACY_UNKNOWN';
  }
  if (platform === 'ios' && fix.accuracy >= APPROXIMATE_M) {
    return 'COMMUNITY.PRECISE_OFF';
  }
  return 'COMMUNITY.ACCURACY_POOR';
};

/** "Accurate to about N m": whole metres, never 0. */
export const accuracyMetres = fix =>
  fix?.accuracy != null ? Math.max(1, Math.round(fix.accuracy)) : null;

/** A Geolocation error code, as the sentence that explains it. */
export const locationErrorKey = error => {
  switch (error?.code) {
    case 1:
      return 'COMMUNITY.GPS_DENIED';
    case 2:
      return 'COMMUNITY.GPS_OFF';
    case 3:
      return 'COMMUNITY.GPS_TIMEOUT';
    default:
      return 'COMMUNITY.GPS_FAILED';
  }
};

// ── Is it one of these? ──────────────────────────────────────────────────────

/**
 * What a row in the nearby list offers:
 *   open      — already on Tourkokan; open its page
 *   mine      — the traveller added it themselves
 *   confirmed — they have confirmed it already
 *   confirm   — waiting for review, and they may confirm it
 *   none      — nothing they can do with it
 */
export const nearbyAction = place => {
  if (place?.status === 'listed') {
    return 'open';
  }
  if (place?.mine) {
    return 'mine';
  }
  if (place?.already_confirmed) {
    return 'confirmed';
  }
  if (place?.status === 'pending' && place?.can_confirm) {
    return 'confirm';
  }
  return 'none';
};

/** Whole metres for "N m away". */
export const distanceMetres = place => {
  const m = Number(place?.distance_m);
  return Number.isFinite(m) ? Math.max(0, Math.round(m)) : null;
};

// ── About the place ──────────────────────────────────────────────────────────

/** A name in the reader's language: Marathi when there is one. */
export const localName = (item, lang) =>
  (lang === 'mr' && item?.mr_name ? item.mr_name : item?.name) || '';

/**
 * The groups the kind picker shows, in this order. Each category's parent
 * decides its group; the two kinds that are not under a public parent
 * (a village and a wadi) are put together, and anything the server adds later
 * that fits none of these lands in 'other' rather than disappearing.
 */
export const KIND_GROUPS = [
  'kokan_view',
  'tourist_interest',
  'village',
  'transportation',
  'sport_activity',
  'education',
  'emergency',
  'other',
];

/** The public parents a kind can sit under (config/community.php allowed_parents). */
const PARENT_GROUPS = [
  'kokan_view',
  'tourist_interest',
  'transportation',
  'sport_activity',
  'education',
  'emergency',
];

export const kindGroup = category => {
  const parent = category?.parent_code;
  if (PARENT_GROUPS.includes(parent)) {
    return parent;
  }
  if (category?.code === 'village' || category?.code === 'area') {
    return 'village';
  }
  return 'other';
};

/** The translation key for a group's heading. */
export const kindGroupKey = group =>
  `COMMUNITY.GROUP.${String(group).toUpperCase()}`;

/**
 * The kinds on offer, grouped and sorted by the name the reader sees, narrowed
 * to those whose name (in either language) or code contains `query`. Empty
 * groups are left out.
 */
export const groupKinds = (categories, lang, query = '') => {
  const q = String(query || '')
    .trim()
    .toLowerCase();
  const matches = c =>
    !q ||
    [c?.name, c?.mr_name, c?.code]
      .filter(Boolean)
      .some(s => String(s).toLowerCase().includes(q));

  const byGroup = {};
  (Array.isArray(categories) ? categories : [])
    .filter(c => c && c.id != null && matches(c))
    .forEach(c => {
      const g = kindGroup(c);
      (byGroup[g] = byGroup[g] || []).push(c);
    });

  return KIND_GROUPS.filter(g => byGroup[g]?.length).map(g => ({
    group: g,
    items: byGroup[g]
      .slice()
      .sort((a, b) => localName(a, lang).localeCompare(localName(b, lang))),
  }));
};

/**
 * The town to start with: the nearest, but only when the server measured it.
 * Without a position the list is alphabetical, and its first entry is just
 * the first letter of the alphabet.
 */
export const nearestTownId = towns => {
  const first = Array.isArray(towns) ? towns[0] : null;
  return first && first.distance_km != null ? first.id : null;
};

/** Towns matching what was typed, names starting with it first. */
export const matchTowns = (towns, query, limit = 8) => {
  const list = Array.isArray(towns) ? towns : [];
  const q = String(query || '')
    .trim()
    .toLowerCase();
  if (!q) {
    return list.slice(0, limit);
  }
  const names = x =>
    [x?.name, x?.mr_name].filter(Boolean).map(n => String(n).toLowerCase());
  const starts = list.filter(x => names(x).some(n => n.startsWith(q)));
  const contains = list.filter(
    x => !starts.includes(x) && names(x).some(n => n.includes(q)),
  );
  return [...starts, ...contains].slice(0, limit);
};

/** A picked photo the server would refuse, as the sentence that says why. */
export const photoProblem = asset => {
  const type = String(asset?.type || '').toLowerCase();
  if (type && !PHOTO_TYPES.includes(type) && !REENCODED_TYPES.includes(type)) {
    return 'COMMUNITY.PHOTO_WRONG_TYPE';
  }
  if (Number(asset?.fileSize) > MAX_PHOTO_BYTES) {
    return 'COMMUNITY.PHOTO_TOO_BIG';
  }
  return null;
};

/**
 * A photo as a multipart part. A re-encoded HEIC goes up as the JPEG it is,
 * name included: the server stores a file under the extension it was sent
 * with, and a `.heic` holding JPEG bytes would not show anywhere.
 */
export const photoPart = (asset, index = 0) => {
  const type = String(asset?.type || '').toLowerCase();
  const known = PHOTO_TYPES.includes(type) ? type : 'image/jpeg';
  const fallback = `place-${index + 1}.jpg`;
  let name = asset?.fileName || fallback;
  if (REENCODED_TYPES.includes(type)) {
    name = asset?.fileName
      ? String(asset.fileName).replace(/\.(heic|heif)$/i, '') + '.jpg'
      : fallback;
  }
  return {
    uri: asset?.uri,
    type: known === 'image/jpg' ? 'image/jpeg' : known,
    name,
  };
};

/** An empty form. */
export const EMPTY_DRAFT = {
  name: '',
  mr_name: '',
  category_id: null,
  parent_id: null,
  access: null,
  description: '',
  photos: [],
};

/**
 * The first thing wrong with the form, as a translation key, or null when it
 * can be sent. Checked in the order the fields appear, so the message is
 * always about the first field that needs attention.
 */
export const draftProblem = (draft, rules = DEFAULT_RULES) => {
  const name = String(draft?.name || '').trim();
  if (name.length < NAME_MIN) {
    return 'COMMUNITY.NEED_NAME';
  }
  if (
    name.length > NAME_MAX ||
    String(draft?.mr_name || '').trim().length > NAME_MAX
  ) {
    return 'COMMUNITY.NAME_TOO_LONG';
  }
  if (!draft?.category_id) {
    return 'COMMUNITY.NEED_KIND';
  }
  if (!draft?.parent_id) {
    return 'COMMUNITY.NEED_TOWN';
  }
  if (draft?.access !== 'public' && draft?.access !== 'private') {
    return 'COMMUNITY.NEED_ACCESS';
  }
  if (String(draft?.description || '').trim().length > DESCRIPTION_MAX) {
    return 'COMMUNITY.DESC_TOO_LONG';
  }
  const photos = Array.isArray(draft?.photos) ? draft.photos : [];
  if (photos.length < 1) {
    return 'COMMUNITY.NEED_PHOTO';
  }
  const max = Number(rules?.max_photos) || DEFAULT_RULES.max_photos;
  if (photos.length > max) {
    return 'COMMUNITY.TOO_MANY_PHOTOS';
  }
  return null;
};

/**
 * The text fields of `community/submit`, in order, as [name, value] pairs.
 * Optional fields are left out when empty rather than sent blank.
 */
export const submitFields = (draft, fix) => {
  const fields = [['name', String(draft?.name || '').trim()]];
  const mr = String(draft?.mr_name || '').trim();
  if (mr) {
    fields.push(['mr_name', mr]);
  }
  fields.push(['category_id', String(draft?.category_id)]);
  fields.push(['parent_id', String(draft?.parent_id)]);
  const description = String(draft?.description || '').trim();
  if (description) {
    fields.push(['description', description]);
  }
  fields.push(['access', String(draft?.access)]);
  fields.push(['latitude', String(fix?.latitude)]);
  fields.push(['longitude', String(fix?.longitude)]);
  fields.push([
    'accuracy_m',
    String(Math.round(Number(fix?.accuracy) * 10) / 10),
  ]);
  return fields;
};

// ── What the server said ─────────────────────────────────────────────────────

/**
 * Why a call did not work, from a CommonServices response.
 *
 * The server says no with HTTP 200 and `data.reason`. The rest are the
 * transport's: a timeout, Laravel's throttle (429, before any controller
 * runs, so with no reason of ours), a 422 for input the form should never
 * have sent, and no answer at all.
 */
export const reasonFrom = res => {
  if (res?.data?.success === true) {
    return null;
  }
  if (res?.timedOut) {
    return 'timeout';
  }
  if (res?.status === 429) {
    return 'rate_limited';
  }
  if (res?.status === 422) {
    return 'invalid';
  }
  const reason = res?.data?.data?.reason;
  if (reason) {
    return String(reason);
  }
  if (!res?.status) {
    return 'network';
  }
  return 'unknown';
};

const REASONS = {
  sign_in_required: 'COMMUNITY.REASON.SIGN_IN_REQUIRED',
  inaccurate_location: 'COMMUNITY.REASON.INACCURATE_LOCATION',
  invalid_category: 'COMMUNITY.REASON.INVALID_CATEGORY',
  town_too_far: 'COMMUNITY.REASON.TOWN_TOO_FAR',
  already_listed: 'COMMUNITY.REASON.ALREADY_LISTED',
  already_submitted: 'COMMUNITY.REASON.ALREADY_SUBMITTED',
  already_confirmed: 'COMMUNITY.REASON.ALREADY_CONFIRMED',
  not_found: 'COMMUNITY.REASON.NOT_FOUND',
  own_place: 'COMMUNITY.REASON.OWN_PLACE',
  too_far: 'COMMUNITY.REASON.TOO_FAR',
  rate_limited: 'COMMUNITY.REASON.RATE_LIMITED',
  invalid: 'COMMUNITY.REASON.INVALID',
  network: 'COMMUNITY.REASON.NETWORK',
};

/**
 * A reason as the sentence to show. `action` is 'submit' or 'confirm'.
 *
 * A confirm's daily limit is the confirmations one. A submit's can be either:
 * the server turns a submit at a place someone already added into a
 * confirmation, and refuses it with the same `daily_limit` once the
 * confirmations cap is reached. So the submit sentence names both limits
 * rather than claim the wrong one. And a timed-out submit may still have
 * gone through, which a timed-out confirm does not need to say.
 */
export const reasonKey = (reason, action = 'submit') => {
  if (reason === 'daily_limit') {
    return action === 'confirm'
      ? 'COMMUNITY.REASON.DAILY_LIMIT_CONFIRM'
      : 'COMMUNITY.REASON.DAILY_LIMIT_SUBMIT';
  }
  if (reason === 'timeout') {
    return action === 'submit'
      ? 'COMMUNITY.REASON.TIMEOUT_SUBMIT'
      : 'COMMUNITY.REASON.TIMEOUT';
  }
  return REASONS[reason] || 'COMMUNITY.REASON.UNKNOWN';
};

// ── My contributions ─────────────────────────────────────────────────────────

/** The status pill: its tone (theme TONE) and its words. */
export const statusPill = contribution => {
  switch (contribution?.status) {
    case 'approved':
      return {tone: 'live', key: 'COMMUNITY.PILL_LIVE'};
    case 'rejected':
      return {tone: 'rejected', key: 'COMMUNITY.PILL_NOT_ADDED'};
    default:
      return {tone: 'pending', key: 'COMMUNITY.PILL_WAITING'};
  }
};

export const roleKey = contribution =>
  contribution?.role === 'confirmed'
    ? 'COMMUNITY.ROLE_CONFIRMED'
    : 'COMMUNITY.ROLE_ADDED';

/**
 * The line under a place that was not added, or null. A merged place's
 * `rejection_reason` is the server's own English ("Duplicate of …"), not an
 * admin's words, so it gets a sentence in the reader's language instead. An
 * admin's reason is theirs and is shown as written.
 */
export const notAddedLine = contribution => {
  if (contribution?.status !== 'rejected') {
    return null;
  }
  if (contribution.merged) {
    return {key: 'COMMUNITY.MERGED'};
  }
  if (contribution.rejection_reason) {
    return {
      key: 'COMMUNITY.NOT_ADDED_REASON',
      params: {reason: contribution.rejection_reason},
    };
  }
  return null;
};

/**
 * The points line under a contribution, or null when there is nothing to say:
 * what it has paid, else what approval would pay while it still could.
 */
export const pointsLine = contribution => {
  const paid = Number(contribution?.points) || 0;
  if (paid > 0) {
    return {key: 'COMMUNITY.POINTS_EARNED', count: paid};
  }
  const waiting = Number(contribution?.points_pending) || 0;
  if (contribution?.status === 'pending' && waiting > 0) {
    return {key: 'COMMUNITY.POINTS_WAITING', count: waiting};
  }
  return null;
};

/**
 * Add or replace a contribution in a list, newest first. One place can be
 * in the list twice only if the traveller both added and confirmed it, which
 * the server does not allow, so id and role together are the identity.
 */
export const mergeContribution = (list, place) => {
  if (!place || place.id == null) {
    return Array.isArray(list) ? list : [];
  }
  const rest = (Array.isArray(list) ? list : []).filter(
    p => !(p?.id === place.id && p?.role === place.role),
  );
  return [place, ...rest];
};

/** Midnight at the start of a moment's day, on the phone's own calendar. */
const startOfDay = ms => {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};

/**
 * Calendar days between `iso` and `now` on the phone's calendar (0 today,
 * 1 yesterday), or null for a date that does not parse. Counted in days, not
 * 24-hour blocks: 23:00 last night is yesterday, even at 09:00.
 */
export const daysSince = (iso, now = Date.now()) => {
  if (!iso) {
    return null;
  }
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) {
    return null;
  }
  // Rounded, since a day with a clock change is not 24 hours long.
  return Math.max(
    0,
    Math.round((startOfDay(now) - startOfDay(then)) / 86400000),
  );
};

/**
 * A date as "12 Nov 2026" in the app's language, not the phone's: an
 * all-numbers date reads as a different day to someone used to the other
 * order. Empty for a date that does not parse.
 */
export const shortDate = (iso, lang) => {
  const d = iso ? new Date(iso) : null;
  if (!d || !Number.isFinite(d.getTime())) {
    return '';
  }
  return d.toLocaleDateString(lang === 'mr' ? 'mr-IN' : 'en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
};

/**
 * What the card after a submit or a confirmation says. `kind` is 'submitted',
 * 'confirmed' (a submit the server counted as confirming someone else's
 * place) or 'confirmed_here' (from the nearby list). `place` is the server's
 * contribution; `points` the options' amounts, which stand in until the
 * contribution says its own.
 *
 * A confirmation can put a place live on the spot when an admin has turned
 * auto-approval on, and pay at once, so the card reads the place's status
 * rather than promising points "when it's approved" for one already paid.
 *
 *   {titleKey, pill: {tone, key} | null, lines: [{key, count?}]}
 */
export const resultCard = (kind, place, points = {}) => {
  const lines = [];
  if (kind === 'confirmed') {
    lines.push({key: 'COMMUNITY.RESULT_CONFIRMED_BODY'});
  }

  if (place?.status === 'approved') {
    lines.push({key: 'COMMUNITY.RESULT_LIVE'});
    const paid = Number(place.points) || 0;
    if (paid > 0) {
      lines.push({key: 'COMMUNITY.POINTS_EARNED', count: paid});
    }
  } else {
    const owed = Number(place?.points_pending);
    const n =
      owed > 0
        ? owed
        : kind === 'submitted'
        ? points?.added
        : points?.confirmed;
    if (!n) {
      lines.push({key: 'COMMUNITY.POINTS_ON_APPROVAL_NONE'});
    } else {
      lines.push({
        key:
          kind === 'submitted'
            ? 'COMMUNITY.POINTS_ON_APPROVAL'
            : 'COMMUNITY.CONFIRM_POINTS',
        count: n,
      });
    }
  }

  return {
    titleKey:
      kind === 'submitted'
        ? 'COMMUNITY.RESULT_SUBMITTED_TITLE'
        : kind === 'confirmed'
        ? 'COMMUNITY.RESULT_CONFIRMED_TITLE'
        : 'COMMUNITY.RESULT_CONFIRMED_HERE_TITLE',
    // The nearby row it came from already showed the place.
    pill: kind === 'confirmed_here' ? null : statusPill(place),
    lines,
  };
};

/**
 * Is a screen of this name already in the stack? Opening one that is would
 * push a second copy, and both share the one community store.
 */
export const routeInStack = (state, name) =>
  Array.isArray(state?.routes) && state.routes.some(r => r?.name === name);

/**
 * An image the API gave, as something to load. The contract says a full URL,
 * but older rows hold a bare storage path, so one without a scheme is put
 * under the storage base the rest of the app uses.
 */
export const imageUrl = (image, base = '') => {
  if (!image) {
    return null;
  }
  const s = String(image);
  if (/^https?:\/\//i.test(s)) {
    return s;
  }
  return base ? `${base}${s}` : null;
};
