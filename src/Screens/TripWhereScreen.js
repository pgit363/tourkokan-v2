/**
 * Step 1 — the whole brief, asked one question at a time.
 *
 * There used to be two forms behind two buttons on the home card, asking
 * almost the same questions and differing only in what happened next. They are
 * one flow now, and the difference between them is a question on it — pick the
 * places yourself, or let the model do it. That choice decides the length of
 * the rest of the flow (four steps vs two), not the shape of this one.
 *
 * The brief is a wizard: a card per question, a progress bar that fills, a live
 * match count in the header, and a Back/Continue footer. One question at a time
 * is slower than a single scroll but far less daunting on a phone, and it lets
 * each answer have the whole screen. The furniture is BriefChrome; only this
 * screen wears it, so steps 2–4 keep StepChrome.
 *
 * The answers are saved onto the trip rather than carried in route params or
 * Redux, because `planFromCart` reads them off the trip. That also makes the
 * flow resumable: come back tomorrow and the towns are still ticked.
 */
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import {SystemBars} from 'react-native-edge-to-edge';
import {useTranslation} from 'react-i18next';
import GlobalText from '../Components/Customs/Text';
import {C} from '../Components/Marketplace/theme';
import {
  BriefInput,
  CardDivider,
  clock12,
  ModeTiles,
  OptionGrid,
  parseHm,
  PickChip,
  QuestionCard,
  StatRow,
  StepIntro,
  Tiles,
  TimeField,
  TripSummary,
  WizardFooter,
  WizardHeader,
} from '../Components/Trip/BriefChrome';
import STRING from '../Services/Constants/STRINGS';
import {formatClock} from '../Services/CommonMethods';
import {useResponsive} from '../Services/responsive';
import {useTripCart, useTripForm} from '../Services/trip';
import {ChipsSkeleton} from '../Components/Common/Skeleton';

/** How long to wait after a tap before asking the server what it would give. */
const QUOTE_DELAY = 450;

/**
 * An icon per interest, matched on the category code. Codes come from the
 * server and new ones can appear without a release, so anything unmatched
 * falls back to a compass rather than an empty tile.
 */
const INTEREST_ICONS = [
  [/temple|mandir|church|mosque|religio/, 'flame-outline'],
  [/fort|castle|heritage|histor/, 'shield-outline'],
  [/beach|sea|coast/, 'umbrella-outline'],
  [/water.?fall/, 'water-outline'],
  [/dam|lake|river/, 'boat-outline'],
  [/garden|park/, 'leaf-outline'],
  [/play|sport/, 'football-outline'],
  [/cave/, 'moon-outline'],
  [/hill|mountain|trek/, 'trail-sign-outline'],
  [/food|restaurant|cafe/, 'restaurant-outline'],
];
const interestIcon = code =>
  INTEREST_ICONS.find(([re]) => re.test(String(code).toLowerCase()))?.[1] ||
  'compass-outline';

const TRIP_TYPE_ICONS = {
  family: 'people-outline',
  friends: 'chatbubbles-outline',
  couple: 'heart-outline',
  work: 'briefcase-outline',
};

const ARRIVAL_ICONS = {
  train: 'train-outline',
  own_vehicle: 'car-outline',
  bus: 'bus-outline',
  flight: 'airplane-outline',
};

const TripWhereScreen = ({navigation, route}) => {
  const {t} = useTranslation();
  const {isTablet} = useResponsive();
  // Two tiles a row on a phone, three on a tablet, so answers fill the width.
  const columns = isTablet ? 3 : 2;
  const {options, loading, quote, load, ask} = useTripForm();
  const {cart, refresh, startNew, update} = useTripCart();

  const [towns, setTowns] = useState([]);
  const [interests, setInterests] = useState([]);
  const [days, setDays] = useState(2);
  const [adults, setAdults] = useState(2);
  const [children, setChildren] = useState(0);
  // The youngest child's age band, or null for "did not say". Never
  // defaulted to a number: picking one for them would assert a fact they
  // never gave, and a guess of five would pace a family of teenagers like a
  // family of toddlers.
  const [youngestAge, setYoungestAge] = useState(null);
  const [tripType, setTripType] = useState(null);
  /**
   * Anything else they want the plan to know. Deliberately NOT part of the
   * `filters` memo below — that memo drives the quote, and a sentence about a
   * walking stick cannot change how many candidates there are. It is merged in
   * at save time instead, where it is actually read.
   */
  const [note, setNote] = useState('');
  const [stay, setStay] = useState('suggest');
  // Null until they say. The whole question is optional, and a trip planned
  // without it is the trip we were already planning.
  const [arrivalMode, setArrivalMode] = useState(null);
  const [arrivalPoint, setArrivalPoint] = useState(null);
  const [arrivalAt, setArrivalAt] = useState('');
  /**
   * 'pick' walks the map and the list; 'ai' hands the choosing over. Defaults
   * to picking, because that is the thing the extra screens exist for.
   */
  const [mode, setMode] = useState('pick');
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  // Only true once the cart has been read, so the prefill below runs on real
  // answers and not on the empty cart the hook starts with.
  const [restored, setRestored] = useState(false);

  // Which card is on screen, and which way the next one should slide in.
  const [step, setStep] = useState(0);
  const anim = useRef(new Animated.Value(1)).current;
  const dir = useRef(1);
  const scrollRef = useRef(null);

  useEffect(() => {
    load(navigation);
    // Creates the draft trip if there is not one, which is what gives us a
    // trip_id to save the answers against.
    //
    // Opened to plan (the AI Trip button, the home card, My Trips) after a trip
    // was generated: that trip is done, so this is the next one, with an empty
    // form. "Change" on the review always names a step, and edits the trip
    // being planned, generated or not.
    const planningNext =
      cart.status === 'generated' && !route?.params?.step && !route?.params?.mode;
    (planningNext ? startNew(navigation) : refresh(undefined, navigation)).then(() =>
      setRestored(true),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Walking back into step 1 should find the answers still ticked.
  //
  // Once per screen, held by a ref and not only by `restored`. This copies
  // the SAVED draft over the answers on screen, and those are saved only when
  // the form is finished — so running it a second time throws away whatever
  // was changed since. A live reload does exactly that: React re-runs a
  // screen's effects, whatever their dependencies, and an arrival switched to
  // PM came back as AM the moment the bundler pushed an update. The ref
  // survives the reload, so the answers do too.
  const didRestore = useRef(false);
  useEffect(() => {
    if (!restored || didRestore.current) {
      return;
    }
    didRestore.current = true;

    const saved = cart.filters || {};
    // Opened from a bus route's "plan a trip there" card: that town is ticked
    // too, after any already chosen. Too many for the trip's length, and the
    // limit below keeps the newest, which is this one.
    const fromRoute = route?.params?.town;
    setTowns(current => {
      const base = current.length ? current : saved.town_site_ids || [];
      return fromRoute && !base.includes(fromRoute) ? [...base, fromRoute] : base;
    });
    setInterests(current =>
      current.length ? current : saved.category_codes || [],
    );
    setDays(cart.days || saved.days || 2);
    setAdults(saved.group?.adults ?? 2);
    setChildren(saved.group?.children ?? 0);
    setYoungestAge(saved.group?.youngest_age ?? null);
    setTripType(saved.trip_type ?? null);
    setNote(saved.traveller_note ?? '');
    if (saved.stay) {
      setStay(saved.stay);
    }
    if (saved.arrival?.mode) {
      setArrivalMode(saved.arrival.mode);
      setArrivalPoint(saved.arrival.site_id || null);
      setArrivalAt(saved.arrival.at || '');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [restored]);

  // Longer trips may be based in more towns: the server sends the limit for
  // every trip length, and this step follows the days chosen on step 1. Older
  // servers send only the single number, which stays the fallback.
  const baseTowns = options?.max_towns ?? 3;
  const maxTowns = options?.towns_by_days?.[days] ?? baseTowns;
  // The backend caps the quote and the plan at ai_configs max_days, so a
  // stepper that let someone pick 14 was offering a trip the server would
  // trim without saying so.
  const maxDays = options?.days?.max ?? 7;
  const noteMax = options?.note?.max ?? 500;

  // Shortening the trip can leave more towns ticked than the new limit allows,
  // and the save would then be refused. Keep the most recent picks.
  useEffect(() => {
    setTowns(current =>
      current.length > maxTowns ? current.slice(-maxTowns) : current,
    );
  }, [maxTowns]);

  const pointsForMode = useMemo(
    () =>
      (options?.arrival?.points || []).filter(p =>
        (p.modes || []).includes(arrivalMode),
      ),
    [options?.arrival?.points, arrivalMode],
  );

  /**
   * The cards, in order. The note is only a step when the server leaves the
   * box on — an admin can set the ceiling to zero during an abuse spike, and a
   * card that is drawn but refused on every submission is worse than no card.
   */
  const steps = useMemo(() => {
    // Who is going comes first: it is the easiest question to answer, and it
    // is the frame every later answer (how many towns, how many places) sits in.
    const list = ['trip', 'where', 'interests', 'stay', 'arrival'];
    if (options?.note?.available) {
      list.push('note');
    }
    list.push('mode');

    return list;
  }, [options?.note?.available]);
  const total = steps.length;
  const current = steps[Math.min(step, total - 1)];
  const isLast = step >= total - 1;

  /**
   * "Change" on the review screen names the card to reopen — "where" or
   * "interests" — and how the places were being chosen, whether this screen
   * is still in the stack or opens fresh. The mode is not saved on the trip,
   * so without it a fresh form fell back to picking by hand, and Continue
   * on its last card went to the map instead of back to the review.
   *
   * Cleared once used, so a second "Change" for the same card still reads as
   * a new request rather than as a value already seen.
   */
  const wanted = route?.params?.step;
  const wantedMode = route?.params?.mode;
  useEffect(() => {
    if (!wanted && !wantedMode) {
      return;
    }
    if (wantedMode === 'ai' || wantedMode === 'pick') {
      setMode(wantedMode);
    }
    const index = wanted ? steps.indexOf(wanted) : -1;
    if (index >= 0) {
      dir.current = -1;
      setStep(index);
    }
    navigation.setParams({step: undefined, mode: undefined});
  }, [wanted, wantedMode, steps, navigation]);

  /**
   * The words for a served age band. The server sends the numbers because they
   * move with its own pacing threshold; the app owns the sentence they sit in.
   */
  const ageLabel = useCallback(
    band => {
      if (band.to === null || band.to === undefined) {
        return t('TRIP.AGE_OVER', {age: band.from});
      }

      if (band.from === 0) {
        return t('TRIP.AGE_UNDER', {age: band.to + 1});
      }

      return t('TRIP.AGE_BETWEEN', {from: band.from, to: band.to});
    },
    [t],
  );

  const filters = useMemo(() => {
    const base = {
      town_site_ids: towns,
      category_codes: interests,
      days,
      stay,
      radius_km: options?.radius_km ?? 40,
      // Who is going. Sent always, because two adults is a real answer and not
      // a missing one — the server paces the days from it.
      group: {
        adults,
        children,
        ...(children > 0 && youngestAge !== null
          ? {youngest_age: youngestAge}
          : {}),
      },
    };

    if (tripType) {
      base.trip_type = tripType;
    }

    // Omitted entirely rather than sent half-filled: the server wants a point
    // for everything except driving, so an incomplete answer would be a
    // validation error on every keystroke.
    if (arrivalMode === 'own_vehicle') {
      base.arrival = {mode: arrivalMode, at: arrivalAt || null};
    } else if (arrivalMode && arrivalPoint) {
      base.arrival = {
        mode: arrivalMode,
        site_id: arrivalPoint,
        at: arrivalAt || null,
      };
    }

    return base;
  }, [
    towns,
    interests,
    days,
    adults,
    children,
    youngestAge,
    tripType,
    stay,
    arrivalMode,
    arrivalPoint,
    arrivalAt,
    options?.radius_km,
  ]);

  /**
   * Ask what the filters would give, shortly after they stop tapping. The
   * answer is the match count in the header and what step 2 will show them.
   */
  useEffect(() => {
    if (towns.length === 0) {
      return undefined;
    }

    const timer = setTimeout(() => ask(filters, navigation), QUOTE_DELAY);

    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters]);

  // The form options arrive from the server after the first render, and until
  // they do the screen shows a spinner instead of the card.
  const waitingForOptions = loading && !options;

  // Slide the new card in whenever the step changes — and again once the card
  // is actually mounted. Started while the spinner is up, the animation runs on
  // a value with no view attached; the card then mounts mid-way or after it,
  // the native animation is dropped with the unmounted node, and the value
  // stays at 0. The card is there but fully transparent: a header, a footer
  // and nothing between them.
  useEffect(() => {
    if (waitingForOptions) {
      return undefined;
    }
    anim.setValue(0);
    scrollRef.current?.scrollTo({y: 0, animated: false});
    const a = Animated.timing(anim, {
      toValue: 1,
      duration: 320,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    a.start();

    return () => a.stop();
  }, [step, anim, waitingForOptions]);

  const toggleTown = useCallback(
    id =>
      setTowns(curr => {
        if (curr.includes(id)) {
          return curr.filter(x => x !== id);
        }

        // At the cap the newest choice replaces the oldest, rather than the
        // tap doing nothing — a dead tap reads as a broken screen.
        return curr.length >= maxTowns
          ? [...curr.slice(1), id]
          : [...curr, id];
      }),
    [maxTowns],
  );

  const toggleInterest = useCallback(
    code =>
      setInterests(curr =>
        curr.includes(code)
          ? curr.filter(x => x !== code)
          : [...curr, code],
      ),
    [],
  );

  const next = useCallback(async () => {
    setSaving(true);
    setSaveFailed(false);
    // `days` goes as its own field as well as inside the filters: the planner
    // reads the column, the prompt reads the filters, and they must not drift.
    // The note is sent even when empty: the server merges filters key by key
    // and drops nulls, so a note just deleted would otherwise survive.
    const ok = await update(
      {days, filters: {...filters, traveller_note: note.trim()}},
      navigation,
    );
    setSaving(false);

    if (ok) {
      navigation.navigate(
        mode === 'ai' ? STRING.SCREEN.TRIP_REVIEW : STRING.SCREEN.TRIP_PICK,
        mode === 'ai' ? {express: true} : undefined,
      );
      return;
    }

    // Said out loud. Without this the save fails, the screen does not move and
    // nothing explains why.
    setSaveFailed(true);
  }, [update, days, filters, note, mode, navigation]);

  const onBack = useCallback(() => {
    setSaveFailed(false);
    if (step === 0) {
      navigation.goBack();
      return;
    }
    dir.current = -1;
    setStep(s => s - 1);
  }, [step, navigation]);

  // The towns step is the only one that must be answered before moving on.
  const stepReady = current === 'where' ? towns.length > 0 : true;

  const onNext = useCallback(() => {
    if (!stepReady || saving) {
      return;
    }
    if (isLast) {
      next();
      return;
    }
    dir.current = 1;
    setStep(s => s + 1);
  }, [stepReady, saving, isLast, next]);

  const matchLabel =
    towns.length > 0 && quote && quote.candidates != null
      ? quote.capped
        ? t('TRIP.STEP1_MATCH_PILL_CAPPED', {count: quote.candidates})
        : t('TRIP.STEP1_MATCH_PILL', {count: quote.candidates})
      : null;

  const continueLabel = isLast
    ? mode === 'ai'
      ? t('TRIP.STEP1_NEXT_AI')
      : t('TRIP.STEP1_NEXT')
    : t('TRIP.CONTINUE');

  // "Your trip so far": one line per question already behind them, so the
  // space under a short question shows their answers instead of nothing.
  const answered = steps.slice(0, Math.min(step, total));
  const nameOf = (list, id, key = 'site_id') =>
    (list || []).find(item => item[key] === id)?.name;
  const timeText = () => {
    const at = parseHm(arrivalAt);
    return at
      ? `${clock12(at)} ${at.h >= 12 ? t('TRIP.TIME_PM') : t('TRIP.TIME_AM')}`
      : null;
  };
  const summaryRows = [];
  if (answered.includes('trip')) {
    const who = [
      `${days} ${days === 1 ? t('TRIP.ONE_DAY') : t('TRIP.DAYS_WORD')}`,
      adults === 1 ? t('TRIP.ONE_ADULT') : t('TRIP.N_ADULTS', {count: adults}),
    ];
    if (children > 0) {
      who.push(
        children === 1
          ? t('TRIP.ONE_CHILD')
          : t('TRIP.N_CHILDREN', {count: children}),
      );
    }
    if (tripType) {
      who.push(t(`TRIP.TYPE_${tripType.toUpperCase()}`, tripType));
    }
    summaryRows.push({key: 'trip', icon: 'people-outline', text: who.join(' · ')});
  }
  if (answered.includes('where') && towns.length) {
    summaryRows.push({
      key: 'where',
      icon: 'location-outline',
      text: towns.map(id => nameOf(options?.towns, id)).filter(Boolean).join(', '),
    });
  }
  if (answered.includes('interests') && interests.length) {
    summaryRows.push({
      key: 'interests',
      icon: 'compass-outline',
      text: interests
        .map(code => nameOf(options?.interests, code, 'code'))
        .filter(Boolean)
        .join(', '),
    });
  }
  if (answered.includes('stay')) {
    summaryRows.push({
      key: 'stay',
      icon: 'bed-outline',
      text: stay === 'booked' ? t('TRIP.STAY_BOOKED') : t('TRIP.STAY_SUGGEST'),
    });
  }
  if (answered.includes('arrival') && arrivalMode) {
    const modeOption = (options?.arrival?.modes || []).find(
      m => m.code === arrivalMode,
    );
    const parts = [
      t(`TRIP.ARRIVAL_MODE_${arrivalMode.toUpperCase()}`, modeOption?.label || arrivalMode),
      nameOf(options?.arrival?.points, arrivalPoint),
      timeText(),
    ].filter(Boolean);
    summaryRows.push({key: 'arrival', icon: 'navigate-outline', text: parts.join(' · ')});
  }
  if (answered.includes('note') && note.trim()) {
    const text = note.trim();
    summaryRows.push({
      key: 'note',
      icon: 'chatbubble-ellipses-outline',
      text: text.length > 70 ? `${text.slice(0, 70)}…` : text,
    });
  }

  if (waitingForOptions) {
    return (
      <View style={[s.screen, s.skeleton]}>
        <SystemBars style="dark" />
        <ChipsSkeleton />
      </View>
    );
  }

  const chipRow = items => <View style={s.chips}>{items}</View>;

  const renderStep = () => {
    switch (current) {
      case 'where':
        return (
          <QuestionCard
            icon="location-outline"
            title={t('TRIP.WHERE_LABEL')}
            hint={
              maxTowns > baseTowns
                ? t('TRIP.WHERE_HINT_MORE', {count: maxTowns, days})
                : t('TRIP.WHERE_HINT', {count: maxTowns})
            }>
            <OptionGrid
              columns={columns}
              items={(options?.towns || []).map(town => ({
                key: String(town.site_id),
                icon: 'location-outline',
                label: town.name,
                on: towns.includes(town.site_id),
                onPress: () => toggleTown(town.site_id),
              }))}
            />
            {(options?.towns || []).length === 0 && (
              <GlobalText text={t('TRIP.NO_TOWNS')} style={s.hint} />
            )}
          </QuestionCard>
        );

      case 'interests':
        return (
          <QuestionCard
            icon="compass-outline"
            title={t('TRIP.INTERESTS_LABEL')}
            hint={t('TRIP.STEP1_INTERESTS_HINT')}
            optional={t('TRIP.OPTIONAL')}>
            <OptionGrid
              columns={columns}
              items={(options?.interests || []).map(interest => ({
                key: interest.code,
                icon: interestIcon(interest.code),
                label: interest.name,
                meta: t('TRIP.STEP1_MATCH_PILL', {count: interest.places}),
                on: interests.includes(interest.code),
                onPress: () => toggleInterest(interest.code),
              }))}
            />
          </QuestionCard>
        );

      case 'trip':
        return (
          <QuestionCard
            icon="calendar-outline"
            title={t('TRIP.TRIP_CARD')}
            hint={t('TRIP.WHO_HINT')}>
            <View style={s.panel}>
            <StatRow
              first
              icon="calendar-outline"
              text={`${days} ${days === 1 ? t('TRIP.ONE_DAY') : t('TRIP.DAYS_WORD')}`}
              decOff={days <= 1}
              incOff={days >= maxDays}
              onDec={() => setDays(d => Math.max(1, d - 1))}
              onInc={() => setDays(d => Math.min(maxDays, d + 1))}
            />
            <StatRow
              icon="people-outline"
              text={
                adults === 1
                  ? t('TRIP.ONE_ADULT')
                  : t('TRIP.N_ADULTS', {count: adults})
              }
              decOff={adults <= 1}
              incOff={adults >= 30}
              onDec={() => setAdults(a => Math.max(1, a - 1))}
              onInc={() => setAdults(a => Math.min(30, a + 1))}
            />
            <StatRow
              icon="happy-outline"
              text={
                children === 1
                  ? t('TRIP.ONE_CHILD')
                  : t('TRIP.N_CHILDREN', {count: children})
              }
              decOff={children <= 0}
              incOff={children >= 20}
              onDec={() => setChildren(c => Math.max(0, c - 1))}
              onInc={() => setChildren(c => Math.min(20, c + 1))}
            />
            </View>

            {children > 0 && !!(options?.group?.ages || []).length && (
              <>
                <CardDivider label={t('TRIP.AGE_HINT')} />
                {chipRow(
                  options.group.ages.map(band => (
                    <PickChip
                      key={band.code}
                      label={ageLabel(band)}
                      on={youngestAge === band.value}
                      onPress={() =>
                        setYoungestAge(
                          youngestAge === band.value ? null : band.value,
                        )
                      }
                    />
                  )),
                )}
              </>
            )}

            {/* Served by the backend, never shipped in the app: a type added
                in config must not need a release to appear. */}
            {!!(options?.group?.types || []).length && (
              <>
                <CardDivider label={t('TRIP.TRIP_TYPE_LABEL')} />
                <OptionGrid
                  columns={isTablet ? 4 : 2}
                  items={options.group.types.map(ty => ({
                    key: ty.code,
                    icon: TRIP_TYPE_ICONS[ty.code] || 'person-outline',
                    label: t(`TRIP.TYPE_${ty.code.toUpperCase()}`, ty.name),
                    on: tripType === ty.code,
                    onPress: () =>
                      setTripType(tripType === ty.code ? null : ty.code),
                  }))}
                />
              </>
            )}
          </QuestionCard>
        );

      case 'stay':
        return (
          <QuestionCard icon="moon-outline" title={t('TRIP.STAY_LABEL')}>
            <Tiles
              value={stay}
              onChange={setStay}
              options={[
                {
                  value: 'suggest',
                  icon: 'bed-outline',
                  label: t('TRIP.STAY_SUGGEST'),
                  hint: t('TRIP.STAY_SUGGEST_HINT'),
                },
                {
                  value: 'booked',
                  icon: 'checkmark-circle-outline',
                  label: t('TRIP.STAY_BOOKED'),
                  hint: t('TRIP.STAY_BOOKED_HINT'),
                },
              ]}
            />
            {stay === 'booked' && (
              <View style={s.note}>
                <Ionicons
                  name="information-circle-outline"
                  size={17}
                  color="#8A6A12"
                />
                <GlobalText text={t('TRIP.STAY_PICK_LATER')} style={s.noteTxt} />
              </View>
            )}
          </QuestionCard>
        );

      case 'arrival':
        return (
          <QuestionCard
            icon="navigate-outline"
            title={t('TRIP.ARRIVAL_LABEL')}
            hint={t('TRIP.ARRIVAL_HINT')}
            optional={t('TRIP.OPTIONAL')}>
            <OptionGrid
              columns={isTablet ? 4 : 2}
              items={(options?.arrival?.modes || []).map(m => ({
                key: m.code,
                icon: ARRIVAL_ICONS[m.code] || 'navigate-outline',
                label: t(`TRIP.ARRIVAL_MODE_${m.code.toUpperCase()}`, m.label),
                on: arrivalMode === m.code,
                onPress: () => {
                  // Changing mode invalidates the point: a railway station
                  // is not somewhere a flight lands.
                  setArrivalMode(cur => (cur === m.code ? null : m.code));
                  setArrivalPoint(null);
                },
              }))}
            />

            {arrivalMode && arrivalMode !== 'own_vehicle' ? (
              pointsForMode.length === 0 ? (
                <GlobalText text={t('TRIP.ARRIVAL_NO_POINTS')} style={s.hint} />
              ) : (
                <View style={[s.chips, s.chipsSpaced]}>
                  {pointsForMode.map(point => (
                    <PickChip
                      key={point.site_id}
                      label={point.name}
                      on={arrivalPoint === point.site_id}
                      onPress={() =>
                        setArrivalPoint(cur =>
                          cur === point.site_id ? null : point.site_id,
                        )
                      }
                    />
                  ))}
                </View>
              )
            ) : null}

            {arrivalMode ? (
              <>
                <CardDivider label={t('TRIP.ARRIVAL_AT')} />
                <TimeField
                  value={arrivalAt}
                  onChange={setArrivalAt}
                  labels={{
                    pick: t('TRIP.PICK_TIME'),
                    am: t('TRIP.TIME_AM'),
                    pm: t('TRIP.TIME_PM'),
                    clear: t('TRIP.CLEAR_TIME'),
                    hour: t('TRIP.TIME_HOUR'),
                    minute: t('TRIP.TIME_MINUTE'),
                    done: t('TRIP.TIME_DONE'),
                  }}
                />
              </>
            ) : null}

            {/* `tomorrow` means today's last bus has already gone, so the one
                named is tomorrow's first — and the start time is not about
                that bus at all, so it is not offered beside it. */}
            {quote?.arrival?.onward ? (
              <View style={s.conn}>
                <Ionicons name="bus" size={17} color={C.oceanMid} />
                <GlobalText
                  style={s.connTxt}
                  text={
                    quote.arrival.onward.tomorrow
                      ? t('TRIP.ARRIVAL_ONWARD_TOMORROW', {
                          depart: formatClock(quote.arrival.onward.depart, t),
                          route: quote.arrival.onward.route_no,
                        })
                      : t('TRIP.ARRIVAL_ONWARD', {
                          depart: formatClock(quote.arrival.onward.depart, t),
                          route: quote.arrival.onward.route_no,
                          start: formatClock(quote.arrival.earliest_start, t),
                        })
                  }
                />
              </View>
            ) : null}

            {/* Landing after the hour each day's plan ends leaves day one with
                nothing in it, and the server refuses such a plan. The quote
                says so for free; without this the traveller found out only
                after generating, from a message about adding more places. */}
            {quote?.arrival?.after_day_end ? (
              <View style={s.note}>
                <Ionicons
                  name="information-circle-outline"
                  size={17}
                  color="#8A6A12"
                />
                <GlobalText
                  text={t('TRIP.ARRIVAL_TOO_LATE', {
                    end: formatClock(quote.arrival.day_ends_at, t),
                  })}
                  style={s.noteTxt}
                />
              </View>
            ) : null}

            {quote?.arrival && !quote.arrival.onward && arrivalPoint ? (
              <View style={s.note}>
                <Ionicons
                  name="information-circle-outline"
                  size={17}
                  color="#8A6A12"
                />
                <GlobalText text={t('TRIP.ARRIVAL_NO_BUS')} style={s.noteTxt} />
              </View>
            ) : null}
          </QuestionCard>
        );

      case 'note':
        return (
          <QuestionCard
            icon="chatbubble-ellipses-outline"
            title={t('TRIP.NOTE_LABEL')}
            hint={t('TRIP.NOTE_HINT')}
            optional={t('TRIP.OPTIONAL')}>
            <BriefInput
              multiline
              value={note}
              onChangeText={setNote}
              placeholder={t('TRIP.NOTE_PLACEHOLDER')}
              textAlignVertical="top"
              maxLength={noteMax}
            />
            {note.length > 0 && (
              <GlobalText
                style={s.noteCount}
                text={`${note.length} / ${noteMax}`}
              />
            )}
          </QuestionCard>
        );

      case 'mode':
        return (
          <QuestionCard
            icon="color-wand-outline"
            title={t('TRIP.MODE_LABEL')}
            hint={t('TRIP.STEP1_MODE_SUB')}>
            <ModeTiles
              value={mode}
              onChange={setMode}
              options={[
                {
                  value: 'pick',
                  icon: 'map-outline',
                  label: t('TRIP.MODE_PICK'),
                  hint: t('TRIP.MODE_PICK_HINT'),
                },
                {
                  value: 'ai',
                  icon: 'sparkles',
                  ai: true,
                  label: t('TRIP.MODE_AI'),
                  hint: t('TRIP.MODE_AI_HINT'),
                },
              ]}
            />
          </QuestionCard>
        );

      default:
        return null;
    }
  };

  return (
    <View style={s.screen}>
      <SystemBars style="light" />

      <WizardHeader
        step={step}
        total={total}
        counter={t('TRIP.STEP_OF', {step: step + 1, total})}
        matchLabel={matchLabel}
      />

      <KeyboardAvoidingView
        style={s.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          ref={scrollRef}
          style={s.flex}
          contentContainerStyle={s.stage}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
          {step === 0 && (
            <StepIntro
              title={t('TRIP.INTRO_TITLE')}
              body={t('TRIP.INTRO_BODY', {count: total})}
            />
          )}
          <Animated.View
            style={{
              opacity: anim,
              transform: [
                {
                  translateY: anim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [dir.current > 0 ? 22 : -16, 0],
                  }),
                },
              ],
            }}>
            {renderStep()}
          </Animated.View>
          {/* Pushes the summary to the bottom of a short question. */}
          <View style={s.flex} />
          {summaryRows.length > 0 && (
            <TripSummary title={t('TRIP.SUMMARY_TITLE')} rows={summaryRows} />
          )}
        </ScrollView>

        <WizardFooter
          label={continueLabel}
          ready={stepReady}
          busy={saving}
          error={saveFailed ? t('TRIP.SAVE_FAILED') : null}
          onBack={onBack}
          onPress={onNext}
        />
      </KeyboardAvoidingView>
    </View>
  );
};

const s = StyleSheet.create({
  skeleton: {paddingHorizontal: 20, paddingTop: 80},
  screen: {flex: 1, backgroundColor: C.cream},
  flex: {flex: 1},
  centered: {alignItems: 'center', justifyContent: 'center'},
  // flexGrow lets the spacer push the summary down when the question is short,
  // and still scroll when it is long.
  stage: {flexGrow: 1, padding: 20, paddingBottom: 28},
  panel: {
    paddingHorizontal: 16,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: C.line,
    backgroundColor: C.white,
  },

  chips: {flexDirection: 'row', flexWrap: 'wrap', gap: 9},
  chipsSpaced: {marginTop: 10},
  hint: {fontSize: 12.5, color: C.textLight, marginTop: 10, textAlign: 'left'},

  note: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 14,
    padding: 11,
    borderRadius: 12,
    backgroundColor: '#FDF6E3',
  },
  noteTxt: {
    flex: 1,
    fontSize: 12.5,
    color: '#6B5614',
    lineHeight: 18,
    textAlign: 'left',
  },

  conn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 14,
    padding: 11,
    borderRadius: 12,
    backgroundColor: 'rgba(27,107,123,0.08)',
  },
  connTxt: {flex: 1, fontSize: 12.5, color: C.textMid, textAlign: 'left'},


  noteCount: {
    marginTop: 8,
    fontSize: 11.5,
    color: C.textLight,
    textAlign: 'right',
  },
});

export default TripWhereScreen;
