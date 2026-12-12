import en from '../src/localization/translations/en.json';
import mr from '../src/localization/translations/mr.json';
import {
  APPROXIMATE_M,
  DEFAULT_RULES,
  EMPTY_DRAFT,
  FIX_SLACK_MS,
  KIND_GROUPS,
  accuracyMetres,
  betterFix,
  canContinue,
  daysSince,
  distanceMetres,
  draftProblem,
  fixFrom,
  fixState,
  groupKinds,
  imageUrl,
  isFreshFix,
  kindGroup,
  kindGroupKey,
  localName,
  locationErrorKey,
  matchTowns,
  mergeContribution,
  nearbyAction,
  nearestTownId,
  notAddedLine,
  photoPart,
  photoProblem,
  pointsFor,
  pointsLine,
  poorFixKey,
  reasonFrom,
  reasonKey,
  resultCard,
  roleKey,
  routeInStack,
  rulesOf,
  shortDate,
  statusPill,
  submitFields,
} from '../src/Services/communityPlace';

/** A key resolves in both languages, including a plural's base form. */
const resolves = (dict, key) =>
  typeof key
    .split('.')
    .reduce(
      (d, part) => (d && typeof d === 'object' ? d[part] : undefined),
      dict,
    ) === 'string';

const expectTranslated = key => {
  expect(resolves(en, key)).toBe(true);
  expect(resolves(mr, key)).toBe(true);
};

const options = {
  rules: {
    min_accuracy_m: 30,
    nearby_radius_m: 100,
    match_radius_m: 25,
    max_photos: 3,
    points: {place_contributed: 250, place_confirmed: 50},
  },
};

const position = (accuracy, lat = 16.0423, lng = 73.461) => ({
  coords: {latitude: lat, longitude: lng, accuracy},
  timestamp: 1765458000000,
});

describe('rules', () => {
  it('takes the server’s limits and keeps defaults for what it left out', () => {
    const r = rulesOf({rules: {min_accuracy_m: 30}});
    expect(r.min_accuracy_m).toBe(30);
    expect(r.max_photos).toBe(DEFAULT_RULES.max_photos);
    expect(rulesOf(null)).toEqual(DEFAULT_RULES);
  });

  it('has no points until the server says them', () => {
    expect(pointsFor(null, 'place_contributed')).toBeNull();
    expect(pointsFor(options, 'place_contributed')).toBe(250);
    expect(pointsFor(options, 'place_confirmed')).toBe(50);
    expect(
      pointsFor({rules: {points: {place_confirmed: 0}}}, 'place_confirmed'),
    ).toBeNull();
  });
});

describe('accuracy gating', () => {
  it('reads a Geolocation result, and refuses one with no position', () => {
    expect(fixFrom(position(8.4))).toEqual({
      latitude: 16.0423,
      longitude: 73.461,
      accuracy: 8.4,
      at: 1765458000000,
    });
    expect(fixFrom({coords: {latitude: null, longitude: 73}})).toBeNull();
    expect(fixFrom({coords: {latitude: 91, longitude: 73}})).toBeNull();
    expect(fixFrom(undefined)).toBeNull();
  });

  it('lets a fix through only inside the server’s accuracy limit', () => {
    const rules = rulesOf(options);
    expect(fixState(null, rules)).toBe('none');
    expect(fixState(fixFrom(position(30)), rules)).toBe('good');
    expect(fixState(fixFrom(position(30.5)), rules)).toBe('poor');
    expect(canContinue(fixFrom(position(12)), rules)).toBe(true);
    expect(canContinue(fixFrom(position(45)), rules)).toBe(false);
    // The default limit before options arrive is 50 m.
    expect(canContinue(fixFrom(position(45)), DEFAULT_RULES)).toBe(true);
  });

  it('treats a fix with no accuracy as poor: the server cannot judge it', () => {
    const fix = fixFrom(position(undefined));
    expect(fix.accuracy).toBeNull();
    expect(fixState(fix, DEFAULT_RULES)).toBe('poor');
    expect(accuracyMetres(fix)).toBeNull();
  });

  it('says the accuracy in whole metres, never 0', () => {
    expect(accuracyMetres(fixFrom(position(8.4)))).toBe(8);
    expect(accuracyMetres(fixFrom(position(0.3)))).toBe(1);
  });

  it('skips a position the phone knew before we asked, however accurate', () => {
    const asked = 1765458000000;
    const at = (accuracy, ms) => ({
      ...fixFrom(position(accuracy)),
      at: ms,
    });
    // The last known position, from the previous bus stop: 10 m, and good
    // enough by accuracy alone, but taken five minutes before we asked.
    const cached = at(10, asked - 5 * 60 * 1000);
    expect(canContinue(cached, DEFAULT_RULES)).toBe(true);
    expect(isFreshFix(cached, asked)).toBe(false);
    // Taken after we asked, or a moment before: where the traveller is now.
    expect(isFreshFix(at(10, asked + 1500), asked)).toBe(true);
    expect(isFreshFix(at(10, asked - FIX_SLACK_MS + 1), asked)).toBe(true);
    expect(isFreshFix(at(10, asked - FIX_SLACK_MS - 1), asked)).toBe(false);
    // No time to judge by: taken as it is. No fix at all: nothing to take.
    expect(isFreshFix(at(10, null), asked)).toBe(true);
    expect(isFreshFix(null, asked)).toBe(false);
  });

  it('keeps the most accurate fix while a search goes on', () => {
    const wifi = fixFrom(position(65));
    const gps = fixFrom(position(9));
    const unknown = fixFrom(position(undefined));
    expect(betterFix(null, wifi)).toBe(wifi);
    expect(betterFix(wifi, gps)).toBe(gps);
    expect(betterFix(gps, wifi)).toBe(gps);
    expect(betterFix(gps, unknown)).toBe(gps);
    expect(betterFix(unknown, wifi)).toBe(wifi);
    expect(betterFix(gps, null)).toBe(gps);
    const later = {...gps, at: gps.at + 1000};
    expect(betterFix(gps, later)).toBe(later);
  });

  it('tells an iPhone with Precise Location off what will actually help', () => {
    const coarse = fixFrom(position(APPROXIMATE_M + 2000));
    expect(poorFixKey(coarse, 'ios')).toBe('COMMUNITY.PRECISE_OFF');
    // Android asks for a precise permission up front; waiting can help there.
    expect(poorFixKey(coarse, 'android')).toBe('COMMUNITY.ACCURACY_POOR');
    expect(poorFixKey(fixFrom(position(80)), 'ios')).toBe(
      'COMMUNITY.ACCURACY_POOR',
    );
    expect(poorFixKey(fixFrom(position(undefined)), 'ios')).toBe(
      'COMMUNITY.ACCURACY_UNKNOWN',
    );
    [
      'COMMUNITY.PRECISE_OFF',
      'COMMUNITY.OPEN_SETTINGS',
      'COMMUNITY.ACCURACY_POOR',
      'COMMUNITY.ACCURACY_UNKNOWN',
    ].forEach(expectTranslated);
  });

  it('explains each GPS failure', () => {
    expect(locationErrorKey({code: 1})).toBe('COMMUNITY.GPS_DENIED');
    expect(locationErrorKey({code: 2})).toBe('COMMUNITY.GPS_OFF');
    expect(locationErrorKey({code: 3})).toBe('COMMUNITY.GPS_TIMEOUT');
    expect(locationErrorKey({})).toBe('COMMUNITY.GPS_FAILED');
    [1, 2, 3, 4].forEach(code => expectTranslated(locationErrorKey({code})));
  });
});

describe('the nearby list', () => {
  it('offers to confirm only a pending place someone else added', () => {
    expect(nearbyAction({status: 'listed', community: true})).toBe('open');
    expect(nearbyAction({status: 'pending', can_confirm: true})).toBe(
      'confirm',
    );
    expect(
      nearbyAction({status: 'pending', can_confirm: true, mine: true}),
    ).toBe('mine');
    expect(
      nearbyAction({
        status: 'pending',
        can_confirm: false,
        already_confirmed: true,
      }),
    ).toBe('confirmed');
    expect(nearbyAction({status: 'pending', can_confirm: false})).toBe('none');
  });

  it('rounds the distance', () => {
    expect(distanceMetres({distance_m: 12.6})).toBe(13);
    expect(distanceMetres({})).toBeNull();
  });
});

describe('the kind picker', () => {
  const categories = [
    {
      id: 1,
      code: 'beach',
      name: 'Beach',
      mr_name: 'समुद्रकिनारा',
      parent_code: 'kokan_view',
    },
    {
      id: 2,
      code: 'temple',
      name: 'Temple',
      mr_name: 'मंदिर',
      parent_code: 'kokan_view',
    },
    {
      id: 3,
      code: 'msrtc',
      name: 'Bus stop',
      mr_name: 'बस थांबा',
      parent_code: 'transportation',
    },
    {
      id: 4,
      code: 'village',
      name: 'Village',
      mr_name: 'गाव',
      parent_code: 'city',
    },
    {id: 5, code: 'area', name: 'Area', mr_name: null, parent_code: 'city'},
    {
      id: 6,
      code: 'new_kind',
      name: 'Something new',
      parent_code: 'later_parent',
    },
  ];

  it('puts a village and a wadi together, and keeps unknown kinds', () => {
    expect(kindGroup(categories[0])).toBe('kokan_view');
    expect(kindGroup(categories[3])).toBe('village');
    expect(kindGroup(categories[4])).toBe('village');
    expect(kindGroup(categories[5])).toBe('other');
  });

  it('groups in a fixed order and sorts by the name the reader sees', () => {
    const groups = groupKinds(categories, 'en');
    expect(groups.map(g => g.group)).toEqual([
      'kokan_view',
      'village',
      'transportation',
      'other',
    ]);
    expect(groups[0].items.map(c => c.code)).toEqual(['beach', 'temple']);
  });

  it('searches both languages', () => {
    expect(groupKinds(categories, 'mr', 'मंदि')[0].items[0].code).toBe(
      'temple',
    );
    expect(groupKinds(categories, 'en', 'bus')[0].items[0].code).toBe('msrtc');
    expect(groupKinds(categories, 'en', 'nothing like it')).toEqual([]);
    expect(groupKinds(undefined, 'en')).toEqual([]);
  });

  it('names every group in both languages', () => {
    KIND_GROUPS.forEach(g => expectTranslated(kindGroupKey(g)));
  });

  it('uses the Marathi name only in Marathi, and only when there is one', () => {
    expect(localName(categories[0], 'mr')).toBe('समुद्रकिनारा');
    expect(localName(categories[0], 'en')).toBe('Beach');
    expect(localName(categories[4], 'mr')).toBe('Area');
  });
});

describe('the town picker', () => {
  const near = [
    {id: 12, name: 'Kudal', mr_name: 'कुडाळ', distance_km: 2.4},
    {id: 7, name: 'Malvan', mr_name: 'मालवण', distance_km: 18},
    {id: 9, name: 'Sawantwadi', mr_name: 'सावंतवाडी', distance_km: 25},
  ];

  it('picks the nearest town only when the server measured it', () => {
    expect(nearestTownId(near)).toBe(12);
    expect(nearestTownId([{id: 1, name: 'Achara'}])).toBeNull();
    expect(nearestTownId([])).toBeNull();
  });

  it('puts names that start with the search first', () => {
    expect(matchTowns(near, 'wa').map(x => x.id)).toEqual([9]);
    expect(matchTowns(near, 'मा').map(x => x.id)).toEqual([7]);
    expect(
      matchTowns(
        [
          {id: 1, name: 'Devgad'},
          {id: 2, name: 'Gad'},
        ],
        'gad',
      ).map(x => x.id),
    ).toEqual([2, 1]);
    expect(matchTowns(near, '', 2).map(x => x.id)).toEqual([12, 7]);
  });
});

describe('photos', () => {
  it('refuses what the server would refuse', () => {
    expect(photoProblem({type: 'image/jpeg', fileSize: 900000})).toBeNull();
    expect(photoProblem({type: 'image/gif', fileSize: 900000})).toBe(
      'COMMUNITY.PHOTO_WRONG_TYPE',
    );
    expect(photoProblem({type: 'image/png', fileSize: 6 * 1024 * 1024})).toBe(
      'COMMUNITY.PHOTO_TOO_BIG',
    );
    // The picker does not always say; the server checks the bytes anyway.
    expect(photoProblem({uri: 'file:///a.jpg'})).toBeNull();
  });

  it('takes a gallery HEIC the picker has already re-encoded as JPEG', () => {
    // Android image-picker, resizing: JPEG bytes, HEIC type and name.
    const heic = {
      uri: 'file:///cache/rn_image_picker_lib_temp_1.heic',
      type: 'image/heic',
      fileName: 'rn_image_picker_lib_temp_1.heic',
      fileSize: 900000,
    };
    expect(photoProblem(heic)).toBeNull();
    expect(photoProblem({...heic, type: 'image/heif'})).toBeNull();
    // Sent as the JPEG it is: the server keeps the extension it is sent.
    expect(photoPart(heic)).toEqual({
      uri: heic.uri,
      type: 'image/jpeg',
      name: 'rn_image_picker_lib_temp_1.jpg',
    });
    expect(photoPart({uri: 'file:///z', type: 'image/HEIF'}, 2)).toEqual({
      uri: 'file:///z',
      type: 'image/jpeg',
      name: 'place-3.jpg',
    });
  });

  it('builds a multipart part with a name and a type the server accepts', () => {
    expect(photoPart({uri: 'file:///x', type: 'image/jpg'}, 1)).toEqual({
      uri: 'file:///x',
      type: 'image/jpeg',
      name: 'place-2.jpg',
    });
    expect(
      photoPart({uri: 'file:///y', type: 'image/webp', fileName: 'y.webp'}),
    ).toEqual({uri: 'file:///y', type: 'image/webp', name: 'y.webp'});
  });
});

describe('the form', () => {
  const ready = {
    ...EMPTY_DRAFT,
    name: '  Raut Wadi bus stop ',
    category_id: 3,
    parent_id: 12,
    access: 'public',
    photos: [{uri: 'file:///a.jpg'}],
  };

  it('names the first field that needs attention', () => {
    expect(draftProblem(EMPTY_DRAFT)).toBe('COMMUNITY.NEED_NAME');
    expect(draftProblem({...ready, name: ' a '})).toBe('COMMUNITY.NEED_NAME');
    expect(draftProblem({...ready, name: 'x'.repeat(101)})).toBe(
      'COMMUNITY.NAME_TOO_LONG',
    );
    expect(draftProblem({...ready, category_id: null})).toBe(
      'COMMUNITY.NEED_KIND',
    );
    expect(draftProblem({...ready, parent_id: null})).toBe(
      'COMMUNITY.NEED_TOWN',
    );
    expect(draftProblem({...ready, access: null})).toBe(
      'COMMUNITY.NEED_ACCESS',
    );
    expect(draftProblem({...ready, description: 'x'.repeat(1001)})).toBe(
      'COMMUNITY.DESC_TOO_LONG',
    );
    expect(draftProblem({...ready, photos: []})).toBe('COMMUNITY.NEED_PHOTO');
    expect(
      draftProblem({...ready, photos: [{}, {}, {}, {}]}, rulesOf(options)),
    ).toBe('COMMUNITY.TOO_MANY_PHOTOS');
    expect(draftProblem(ready)).toBeNull();
  });

  it('every form problem has a sentence in both languages', () => {
    [
      'COMMUNITY.NEED_NAME',
      'COMMUNITY.NAME_TOO_LONG',
      'COMMUNITY.NEED_KIND',
      'COMMUNITY.NEED_TOWN',
      'COMMUNITY.NEED_ACCESS',
      'COMMUNITY.DESC_TOO_LONG',
      'COMMUNITY.NEED_PHOTO',
      'COMMUNITY.TOO_MANY_PHOTOS',
      'COMMUNITY.PHOTO_WRONG_TYPE',
      'COMMUNITY.PHOTO_TOO_BIG',
    ].forEach(expectTranslated);
  });

  it('sends the contract’s fields, trimmed, leaving out empty optional ones', () => {
    const fix = fixFrom(position(8.46));
    expect(submitFields(ready, fix)).toEqual([
      ['name', 'Raut Wadi bus stop'],
      ['category_id', '3'],
      ['parent_id', '12'],
      ['access', 'public'],
      ['latitude', '16.0423'],
      ['longitude', '73.461'],
      ['accuracy_m', '8.5'],
    ]);
    const full = submitFields(
      {...ready, mr_name: ' राऊत वाडी ', description: ' By the well. '},
      fix,
    );
    expect(full).toContainEqual(['mr_name', 'राऊत वाडी']);
    expect(full).toContainEqual(['description', 'By the well.']);
  });
});

describe('what the server said', () => {
  it('tells a refusal from the transport’s own failures', () => {
    expect(reasonFrom({data: {success: true, data: {}}})).toBeNull();
    expect(
      reasonFrom({
        status: 200,
        data: {success: false, data: {reason: 'town_too_far'}},
      }),
    ).toBe('town_too_far');
    expect(reasonFrom({timedOut: true, data: {success: false}})).toBe(
      'timeout',
    );
    expect(reasonFrom({status: 429, data: {success: false}})).toBe(
      'rate_limited',
    );
    expect(reasonFrom({status: 422, data: {success: false, message: {}}})).toBe(
      'invalid',
    );
    expect(reasonFrom({data: {success: false, data: null}})).toBe('network');
    expect(reasonFrom({status: 500, data: {success: false}})).toBe('unknown');
  });

  it('says the daily limit and a timeout differently for submit and confirm', () => {
    expect(reasonKey('daily_limit', 'submit')).toBe(
      'COMMUNITY.REASON.DAILY_LIMIT_SUBMIT',
    );
    expect(reasonKey('daily_limit', 'confirm')).toBe(
      'COMMUNITY.REASON.DAILY_LIMIT_CONFIRM',
    );
    expect(reasonKey('timeout', 'submit')).toBe(
      'COMMUNITY.REASON.TIMEOUT_SUBMIT',
    );
    expect(reasonKey('timeout', 'confirm')).toBe('COMMUNITY.REASON.TIMEOUT');
    expect(reasonKey('something_new')).toBe('COMMUNITY.REASON.UNKNOWN');
  });

  it('does not blame the places cap for a submit that hit the confirmations cap', () => {
    // A submit at a place someone already added becomes a confirmation, and
    // the server refuses it with the same daily_limit once the
    // confirmations cap is reached, so the sentence has to cover both.
    const submit = reasonKey('daily_limit', 'submit');
    expect(submit).not.toBe(reasonKey('daily_limit', 'confirm'));
    expect(en.COMMUNITY.REASON.DAILY_LIMIT_SUBMIT).toMatch(/confirm/i);
    expect(mr.COMMUNITY.REASON.DAILY_LIMIT_SUBMIT).toMatch(/खात्री/);
  });

  it('has its own sentence, in both languages, for every reason in the contract', () => {
    const submit = [
      'sign_in_required',
      'inaccurate_location',
      'invalid_category',
      'town_too_far',
      'daily_limit',
      'already_listed',
      'already_submitted',
      'already_confirmed',
    ];
    const confirm = [
      'sign_in_required',
      'not_found',
      'own_place',
      'already_confirmed',
      'too_far',
      'inaccurate_location',
      'daily_limit',
    ];
    const transport = [
      'timeout',
      'rate_limited',
      'invalid',
      'network',
      'unknown',
    ];

    submit.forEach(r => {
      expect(reasonKey(r, 'submit')).not.toBe('COMMUNITY.REASON.UNKNOWN');
      expectTranslated(reasonKey(r, 'submit'));
    });
    confirm.forEach(r => {
      expect(reasonKey(r, 'confirm')).not.toBe('COMMUNITY.REASON.UNKNOWN');
      expectTranslated(reasonKey(r, 'confirm'));
    });
    transport.forEach(r => {
      expectTranslated(reasonKey(r, 'submit'));
      expectTranslated(reasonKey(r, 'confirm'));
    });
  });
});

describe('my contributions', () => {
  it('maps each status to its pill', () => {
    expect(statusPill({status: 'pending'})).toEqual({
      tone: 'pending',
      key: 'COMMUNITY.PILL_WAITING',
    });
    expect(statusPill({status: 'approved'})).toEqual({
      tone: 'live',
      key: 'COMMUNITY.PILL_LIVE',
    });
    expect(statusPill({status: 'rejected', merged: true})).toEqual({
      tone: 'rejected',
      key: 'COMMUNITY.PILL_NOT_ADDED',
    });
    ['pending', 'approved', 'rejected'].forEach(status =>
      expectTranslated(statusPill({status}).key),
    );
  });

  it('says who did what', () => {
    expect(roleKey({role: 'added'})).toBe('COMMUNITY.ROLE_ADDED');
    expect(roleKey({role: 'confirmed'})).toBe('COMMUNITY.ROLE_CONFIRMED');
  });

  it('says a merged place in the reader’s language, not the server’s English', () => {
    expect(
      notAddedLine({
        status: 'rejected',
        merged: true,
        rejection_reason: 'Duplicate of Raut Wadi bus stop',
      }),
    ).toEqual({key: 'COMMUNITY.MERGED'});
    // An admin's own reason is theirs, and shown as written.
    expect(
      notAddedLine({
        status: 'rejected',
        merged: false,
        rejection_reason: 'Photos are of a different place',
      }),
    ).toEqual({
      key: 'COMMUNITY.NOT_ADDED_REASON',
      params: {reason: 'Photos are of a different place'},
    });
    expect(notAddedLine({status: 'rejected', rejection_reason: null})).toBe(
      null,
    );
    expect(notAddedLine({status: 'pending', merged: true})).toBeNull();
    ['COMMUNITY.MERGED', 'COMMUNITY.NOT_ADDED_REASON'].forEach(
      expectTranslated,
    );
  });

  it('shows points paid, else points owed while they still can be', () => {
    expect(
      pointsLine({status: 'approved', points: 250, points_pending: 0}),
    ).toEqual({
      key: 'COMMUNITY.POINTS_EARNED',
      count: 250,
    });
    expect(
      pointsLine({status: 'pending', points: 0, points_pending: 50}),
    ).toEqual({
      key: 'COMMUNITY.POINTS_WAITING',
      count: 50,
    });
    expect(
      pointsLine({status: 'rejected', points: 0, points_pending: 250}),
    ).toBeNull();
    expect(
      pointsLine({status: 'approved', points: 0, points_pending: 0}),
    ).toBeNull();
  });

  it('puts a new contribution first and replaces the same one', () => {
    const list = [
      {id: 1, role: 'added', status: 'pending'},
      {id: 2, role: 'confirmed', status: 'pending'},
    ];
    expect(
      mergeContribution(list, {id: 3, role: 'added'}).map(p => p.id),
    ).toEqual([3, 1, 2]);
    const replaced = mergeContribution(list, {
      id: 2,
      role: 'confirmed',
      status: 'approved',
    });
    expect(replaced.map(p => p.id)).toEqual([2, 1]);
    expect(replaced[0].status).toBe('approved');
    expect(mergeContribution(list, null)).toBe(list);
  });

  it('counts calendar days, not 24-hour blocks', () => {
    // Local times, so the test means the same in any time zone.
    const local = (d, h, m = 0) => new Date(2026, 11, d, h, m).getTime();
    const iso = ms => new Date(ms).toISOString();
    expect(daysSince(iso(local(11, 8)), local(11, 21))).toBe(0);
    // 23:00 last night, seen at 09:00: ten hours, but yesterday.
    expect(daysSince(iso(local(10, 23)), local(11, 9))).toBe(1);
    // 01:00 on the 10th, seen at 23:00 on the 11th: 46 hours, yesterday.
    expect(daysSince(iso(local(10, 1)), local(11, 23))).toBe(1);
    expect(daysSince(iso(local(9, 23, 59)), local(11, 0, 1))).toBe(2);
    expect(daysSince('not a date', local(11, 9))).toBeNull();
    expect(daysSince(null, local(11, 9))).toBeNull();
  });

  it('writes a date in the app’s language, with the month in words', () => {
    // Midday, so the day is the 12th in any time zone.
    const at = '2026-11-12T12:00:00+05:30';
    expect(shortDate(at, 'en')).toBe('12 Nov 2026');
    // Marathi month name, never the phone's all-numbers 11/12/2026.
    expect(shortDate(at, 'mr')).toMatch(/नोव्हें/);
    expect(shortDate(at, 'mr')).not.toMatch(/\//);
    expect(shortDate('not a date', 'en')).toBe('');
    expect(shortDate(null, 'en')).toBe('');
  });

  it('goes back to the form already open instead of opening a second one', () => {
    const stack = {
      routes: [
        {name: 'Dashboard'},
        {name: 'SharePlace'},
        {name: 'MyContributions'},
      ],
    };
    expect(routeInStack(stack, 'SharePlace')).toBe(true);
    expect(routeInStack({routes: [{name: 'Dashboard'}]}, 'SharePlace')).toBe(
      false,
    );
    expect(routeInStack(undefined, 'SharePlace')).toBe(false);
  });

  it('loads a full image URL as it is and a bare path from storage', () => {
    expect(imageUrl('https://cdn.example/a.jpg', 'https://s3/')).toBe(
      'https://cdn.example/a.jpg',
    );
    expect(imageUrl('sites/a.jpg', 'https://s3/')).toBe(
      'https://s3/sites/a.jpg',
    );
    expect(imageUrl(null, 'https://s3/')).toBeNull();
  });
});

describe('the result card', () => {
  const points = {added: 250, confirmed: 50};

  it('promises points on approval while the place waits for review', () => {
    expect(
      resultCard(
        'submitted',
        {status: 'pending', points: 0, points_pending: 250},
        points,
      ),
    ).toEqual({
      titleKey: 'COMMUNITY.RESULT_SUBMITTED_TITLE',
      pill: {tone: 'pending', key: 'COMMUNITY.PILL_WAITING'},
      lines: [{key: 'COMMUNITY.POINTS_ON_APPROVAL', count: 250}],
    });
    const confirmed = resultCard(
      'confirmed',
      {status: 'pending', points: 0, points_pending: 50},
      points,
    );
    expect(confirmed.lines).toEqual([
      {key: 'COMMUNITY.RESULT_CONFIRMED_BODY'},
      {key: 'COMMUNITY.CONFIRM_POINTS', count: 50},
    ]);
    // The nearby row already showed the place.
    expect(
      resultCard('confirmed_here', {status: 'pending'}, points).pill,
    ).toBeNull();
    // No amount known anywhere: points, without a number.
    expect(resultCard('submitted', {status: 'pending'}, {}).lines).toEqual([
      {key: 'COMMUNITY.POINTS_ON_APPROVAL_NONE'},
    ]);
  });

  it('says a place auto-approved by this confirmation is live and paid', () => {
    const live = {status: 'approved', points: 50, points_pending: 0};
    const card = resultCard('confirmed', live, points);
    expect(card.pill).toEqual({tone: 'live', key: 'COMMUNITY.PILL_LIVE'});
    expect(card.lines).toEqual([
      {key: 'COMMUNITY.RESULT_CONFIRMED_BODY'},
      {key: 'COMMUNITY.RESULT_LIVE'},
      {key: 'COMMUNITY.POINTS_EARNED', count: 50},
    ]);
    expect(resultCard('confirmed_here', live, points).lines).toEqual([
      {key: 'COMMUNITY.RESULT_LIVE'},
      {key: 'COMMUNITY.POINTS_EARNED', count: 50},
    ]);
    // Nothing about waiting for approval anywhere on it.
    card.lines.forEach(l =>
      expect([
        'COMMUNITY.CONFIRM_POINTS',
        'COMMUNITY.POINTS_ON_APPROVAL',
        'COMMUNITY.POINTS_ON_APPROVAL_NONE',
      ]).not.toContain(l.key),
    );
  });

  it('has every line in both languages', () => {
    [
      'COMMUNITY.RESULT_SUBMITTED_TITLE',
      'COMMUNITY.RESULT_CONFIRMED_TITLE',
      'COMMUNITY.RESULT_CONFIRMED_HERE_TITLE',
      'COMMUNITY.RESULT_CONFIRMED_BODY',
      'COMMUNITY.RESULT_LIVE',
      'COMMUNITY.POINTS_EARNED',
      'COMMUNITY.CONFIRM_POINTS',
      'COMMUNITY.POINTS_ON_APPROVAL',
      'COMMUNITY.POINTS_ON_APPROVAL_NONE',
    ].forEach(expectTranslated);
  });
});

describe('dialogs', () => {
  it('has every button and leave question in both languages', () => {
    [
      'COMMUNITY.OK',
      'COMMUNITY.DISCARD_TITLE',
      'COMMUNITY.DISCARD_MSG',
      'COMMUNITY.DISCARD',
      'COMMUNITY.KEEP',
      'COMMUNITY.STILL_SENDING_TITLE',
      'COMMUNITY.STILL_SENDING_MSG',
      'COMMUNITY.LEAVE',
      'COMMUNITY.WAIT',
    ].forEach(expectTranslated);
    // The Marathi button is Marathi, not AppDialog's English default.
    expect(mr.COMMUNITY.OK).not.toBe('OK');
  });
});
