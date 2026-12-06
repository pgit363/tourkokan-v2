/**
 * The finished trip, day by day.
 *
 * One screen holds the whole arrival: it generates on mount, shows progress
 * while it waits, then the plan — or a refusal with the one action that fixes
 * it. Splitting those into separate screens would mean a back stack where
 * "back" from a failure lands on a spinner.
 *
 * Every fact rendered here came from our own rows. The model chose the order
 * and wrote the notes; names, phone numbers and bus times were attached by the
 * server afterwards, so nothing on this screen is something a model said.
 */
import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
  ActivityIndicator,
  Linking,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import {SystemBars} from 'react-native-edge-to-edge';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import Ionicons from 'react-native-vector-icons/Ionicons';
import {useTranslation} from 'react-i18next';
import GlobalText from '../Components/Customs/Text';
import PackageCard from '../Components/Cards/PackageCard';
import {C} from '../Components/Marketplace/theme';
import {clockParts, formatClock, navigateTo} from '../Services/CommonMethods';
import {useResponsive} from '../Services/responsive';
import {isShortWalk, useTripPlanner} from '../Services/trip';

// ── Pieces ──────────────────────────────────────────────────────────────────

/**
 * How the traveller got here, as the first row of day one.
 *
 * The server names the first bus that leaves after they land, or — when the
 * day's last one has already gone — tomorrow's first, flagged `tomorrow`.
 * That one has to say so: printed plainly, a 09:20 bus under a 10:30 arrival
 * reads as a connection they have already missed.
 */
const Arrival = ({arrival}) => {
  const {t} = useTranslation();
  const bus = arrival.onward;
  const busText = bus
    ? t(bus.tomorrow ? 'TRIP.BUS_LEG_TOMORROW' : 'TRIP.BUS_LEG', {
        depart: formatClock(bus.depart, t),
        route: bus.route_no,
      })
    : null;

  return (
    <View style={s.arrival}>
      <Ionicons name="enter-outline" size={18} color={C.oceanMid} />
      <View style={s.arrivalBody}>
        <GlobalText
          style={s.arrivalTitle}
          text={
            arrival.from
              ? t('TRIP.ARRIVE_AT_PLACE', {
                  place: arrival.from,
                  at: formatClock(arrival.at, t) || '',
                })
              : t('TRIP.ARRIVE_BY_ROAD')
          }
        />
        {busText ? <GlobalText style={s.arrivalBus} text={busText} /> : null}
      </View>
    </View>
  );
};


const Stop = ({stop, picked, onOpen}) => {
  const {t} = useTranslation();
  const {ms} = useResponsive();
  const site = stop.site || {};
  // "11:30" over "AM". The column is narrow on purpose, and on a tablet the
  // font grows with the screen, so the time is kept to one line and the
  // column grows with it rather than breaking "11:30" in two.
  const clock = clockParts(stop.arrive, t);

  return (
    <TouchableOpacity
      style={s.stop}
      onPress={onOpen}
      activeOpacity={0.75}
      accessibilityRole="button"
      accessibilityLabel={site.name}>
      <View style={[s.time, {width: ms(48)}]}>
        <GlobalText
          text={clock ? clock.time : stop.arrive || '—'}
          style={s.timeTxt}
          numberOfLines={1}
        />
        {clock ? (
          <GlobalText text={clock.suffix} style={s.timeSuffix} numberOfLines={1} />
        ) : null}
      </View>
      <View style={s.rule} />

      <View style={s.stopBody}>
        <View style={s.stopTitleRow}>
          <GlobalText text={site.name} style={s.stopName} />
          {/* Where they sleep that night — the server closes each night with
              one when they asked for a stay. */}
          {!!stop.stay && (
            <View style={[s.yours, s.stayChip]}>
              <Ionicons name="bed-outline" size={11} color={C.oceanMid} />
              <GlobalText text={t('TRIP.STAY_CHIP')} style={s.yoursTxt} />
            </View>
          )}
          {picked && (
            <View style={s.yours}>
              <GlobalText text={t('TRIP.YOURS')} style={s.yoursTxt} />
            </View>
          )}
          {!!site.verified && (
            <Ionicons name="shield-checkmark" size={13} color={C.oceanMid} />
          )}
        </View>
        {/* A stay the server added has no note of the model's to show. */}
        {stop.note || stop.stay ? (
          <GlobalText
            text={stop.note || t('TRIP.STAY_NOTE')}
            style={s.stopNote}
          />
        ) : null}
      </View>

      {/* The live number from the row, so a traveller can ring ahead. */}
      {!!site.phone && (
        <TouchableOpacity
          style={s.call}
          accessibilityRole="button"
          accessibilityLabel={t('TRIP.CONTACTS')}
          onPress={() => Linking.openURL(`tel:${site.phone}`)}>
          <Ionicons name="call-outline" size={17} color={C.oceanMid} />
        </TouchableOpacity>
      )}
    </TouchableOpacity>
  );
};

/**
 * A stop at a place we list, drawn with the card the site lists use, so a
 * place looks the same in a plan as it does everywhere else in the app. The
 * plan's own facts sit around it — the time and badges above, the model's
 * note below — and tapping the card opens the place's page, as it does from
 * a list.
 *
 * The traveller's pasted pins have no row behind them, so they keep `Stop`.
 */
const PlaceStop = ({stop, picked, onOpenPlace}) => {
  const {t, i18n} = useTranslation();
  const site = stop.site || {};

  // The card's own shape. The server adds the town, rating and a photo to
  // each listed stop — read fresh, so a trip saved before it did has them
  // too. Without them the card leaves the rows out rather than show an empty
  // pin or "★ 0".
  const mr = i18n.language === 'mr';
  const town = (mr && site.town_mr) || site.town;
  const card = {
    id: site.id,
    name: mr && site.mr_name ? site.mr_name : site.name,
    image: site.image,
    gallery: site.gallery,
    site: town ? {name: town} : null,
    rating_avg_rate: site.rating_avg_rate,
  };

  return (
    <View style={s.placeStop}>
      <View style={s.placeHead}>
        <Ionicons name="time-outline" size={14} color={C.oceanMid} />
        <GlobalText
          text={formatClock(stop.arrive, t) || '—'}
          style={s.placeTime}
        />
        {!!stop.stay && (
          <View style={[s.yours, s.stayChip]}>
            <Ionicons name="bed-outline" size={11} color={C.oceanMid} />
            <GlobalText text={t('TRIP.STAY_CHIP')} style={s.yoursTxt} />
          </View>
        )}
        {picked && (
          <View style={s.yours}>
            <GlobalText text={t('TRIP.YOURS')} style={s.yoursTxt} />
          </View>
        )}
        {!!site.verified && (
          <Ionicons name="shield-checkmark" size={13} color={C.oceanMid} />
        )}
        <View style={s.placeHeadSpacer} />
        {/* The live number from the row, so a traveller can ring ahead. */}
        {!!site.phone && (
          <TouchableOpacity
            style={s.call}
            accessibilityRole="button"
            accessibilityLabel={t('TRIP.CONTACTS')}
            onPress={() => Linking.openURL(`tel:${site.phone}`)}>
            <Ionicons name="call-outline" size={17} color={C.oceanMid} />
          </TouchableOpacity>
        )}
      </View>

      {/* The card sets its own width and side margins for a full-bleed list;
          this cancels the screen's padding so it fits exactly. */}
      <View style={s.cardWrap}>
        <PackageCard data={card} cardType="long" onClick={onOpenPlace} />
      </View>

      {stop.note || stop.stay ? (
        <GlobalText
          text={stop.note || t('TRIP.STAY_NOTE')}
          style={[s.stopNote, s.placeNote]}
        />
      ) : null}
    </View>
  );
};

/**
 * Travel between two stops. A bus line is only drawn when the server found a
 * real service in route_stops — otherwise it says road, rather than implying a
 * connection that does not run.
 */
const Leg = ({leg, onOpen}) => {
  const {t} = useTranslation();
  const bus = leg.bus && leg.bus.length ? leg.bus[0] : null;
  const walk = isShortWalk(leg);

  let text = t('TRIP.BY_ROAD', {km: leg.distance_km});
  if (bus) {
    text = t('TRIP.BUS_LEG', {
      depart: formatClock(bus.depart, t),
      route: bus.route_no,
    });
  } else if (walk) {
    text = t('TRIP.SHORT_WALK');
  }

  let icon = 'car-outline';
  if (bus) {
    icon = 'bus-outline';
  } else if (walk) {
    icon = 'walk-outline';
  }

  return (
    <TouchableOpacity
      style={s.leg}
      onPress={onOpen}
      activeOpacity={0.75}
      accessibilityRole="button"
      accessibilityLabel={t('TRIP.TRAVEL_OPTIONS')}>
      <Ionicons name={icon} size={16} color={bus ? C.oceanMid : C.textLight} />
      <GlobalText style={[s.legTxt, !!bus && s.legTxtBus]} text={text} />
      <Ionicons name="chevron-forward" size={13} color={C.textLight} />
    </TouchableOpacity>
  );
};

const Generating = () => {
  const {t} = useTranslation();

  const steps = [
    {key: 'STEP_PLACES', done: true},
    {key: 'STEP_BUSES', done: true},
    {key: 'STEP_DAYS', active: true},
    {key: 'STEP_CONTACTS'},
  ];

  return (
    <View style={s.center}>
      <View style={s.bigIcon}>
        <Ionicons name="paper-plane-outline" size={42} color={C.oceanFoam} />
      </View>
      <GlobalText
        text={t('TRIP.GENERATING_TITLE')}
        style={s.centerTitleLight}
      />
      <GlobalText text={t('TRIP.GENERATING_BODY')} style={s.centerBodyLight} />

      <View style={s.steps}>
        {steps.map(step => (
          <View key={step.key} style={s.step}>
            {step.done ? (
              <View style={s.stepDone}>
                <Ionicons name="checkmark" size={14} color={C.oceanDeep} />
              </View>
            ) : step.active ? (
              <ActivityIndicator size="small" color={C.oceanFoam} />
            ) : (
              <View style={s.stepTodo} />
            )}
            <GlobalText
              text={t(`TRIP.${step.key}`)}
              style={[s.stepTxt, !step.done && !step.active && s.stepTxtOff]}
            />
          </View>
        ))}
      </View>

      <GlobalText text={t('TRIP.NOTHING_CHARGED')} style={s.reassure} />
    </View>
  );
};

/** One refusal, one action that fixes it. */
const Problem = ({reason, retryAfter, retryScope, onRetry, onEdit, navigation}) => {
  const {t} = useTranslation();

  /**
   * Retry-After in whole minutes, rounded up — "1 minute" is honest for 40
   * seconds in a way "0 minutes" is not. Null when the server sent no header,
   * and then the screen simply omits the countdown rather than inventing one.
   */
  const waitMins =
    retryAfter != null && retryAfter > 0 ? Math.ceil(retryAfter / 60) : null;

  /**
   * The wait, in a unit a person would use.
   *
   * A daily limit's Retry-After is up to 86400 seconds, and this used to be
   * rendered as minutes — so the screen said "give it a minute" and then
   * printed 1440 of them. Anything from an hour up is said in hours, and the
   * daily limit says tomorrow, because that is what it means.
   */
  const wait = () => {
    if (retryScope === 'day') {
      return t('TRIP.RATE_TOMORROW');
    }
    if (waitMins == null) {
      return null;
    }
    if (waitMins >= 60) {
      return t('TRIP.RATE_HOURS', {hours: Math.ceil(waitMins / 60)});
    }

    return t('TRIP.BUS_DURATION', {mins: waitMins});
  };

  const copy = {
    // 429 from Laravel's throttle, which answers before the controller runs.
    // The reassurance is the point: a traveller who has just been refused
    // assumes it cost them something, and it did not.
    rate_limited: {
      icon: 'time-outline',
      title: t('TRIP.RATE_TITLE'),
      body: t('TRIP.RATE_BODY') + (wait() ? `\n\n${wait()}` : ''),
      cta: t('TRIP.RATE_CTA'),
      action: () => navigation.navigate(t('SCREEN.MY_TRIPS')),
      hint: t('TRIP.RATE_NOTE'),
    },
    // Logged in but unverified. SCREEN.EMAIL takes the address and sends the
    // code; it is registered inside the logged-in group, which is where a
    // traveller seeing this already is.
    // More places than the days can hold. The planner refuses before it
    // spends anything, so there is nothing to reassure them about — just the
    // two ways out.
    cart_too_big: {
      icon: 'remove-circle-outline',
      title: t('TRIP.TOO_MANY_TITLE'),
      body: t('TRIP.TOO_MANY_BODY'),
      cta: t('TRIP.EDIT_PLACES'),
      action: onEdit,
    },
    verification_required: {
      icon: 'shield-outline',
      title: t('TRIP.VERIFY_TITLE'),
      body: t('TRIP.VERIFY_BODY'),
      cta: t('TRIP.VERIFY_CTA'),
      action: () => navigation.navigate(t('SCREEN.EMAIL')),
    },
    insufficient_credits: {
      icon: 'time-outline',
      title: t('TRIP.QUOTA_TITLE'),
      body: t('TRIP.QUOTA_BODY'),
      cta: t('TRIP.EDIT_PLACES'),
      action: onEdit,
    },
    // We gave up waiting; the server may have finished anyway. Sending them
    // to My Trips is the useful action, because the plan may already be
    // sitting there — and the credit was spent either way.
    timeout: {
      icon: 'time-outline',
      title: t('TRIP.TIMEOUT_TITLE'),
      body: t('TRIP.TIMEOUT_BODY'),
      cta: t('TRIP.RATE_CTA'),
      action: () => navigation.navigate(t('SCREEN.MY_TRIPS')),
      hint: t('TRIP.TIMEOUT_NOTE'),
    },
    cart_too_small: {
      icon: 'add-circle-outline',
      title: t('TRIP.EMPTY_TITLE'),
      body: t('TRIP.NEED_MORE', {count: 3}),
      cta: t('TRIP.ADD_MORE'),
      action: onEdit,
    },
    network: {
      icon: 'cloud-offline-outline',
      title: t('TRIP.NETWORK_TITLE'),
      body: t('TRIP.NETWORK_BODY'),
      cta: t('TRIP.TRY_AGAIN'),
      action: onRetry,
    },
  }[reason] || {
    // Everything the pipeline refuses for its own reasons — a thin day, too
    // few days, a dropped pick. The credit has already been returned.
    icon: 'alert-circle-outline',
    title: t('TRIP.FAILED_TITLE'),
    body: t('TRIP.FAILED_BODY'),
    hint: t('TRIP.FAILED_HELP'),
    cta: t('TRIP.TRY_AGAIN'),
    action: onRetry,
  };

  return (
    <View style={s.center}>
      <View style={s.bigIconLight}>
        <Ionicons name={copy.icon} size={42} color={C.oceanDeep} />
      </View>
      <GlobalText text={copy.title} style={s.centerTitle} />
      <GlobalText text={copy.body} style={s.centerBody} />
      {!!copy.hint && <GlobalText text={copy.hint} style={s.hint} />}

      <TouchableOpacity
        style={s.primaryBtn}
        accessibilityRole="button"
        onPress={copy.action}>
        <GlobalText text={copy.cta} style={s.primaryTxt} />
      </TouchableOpacity>

      <TouchableOpacity
        style={s.linkBtn}
        accessibilityRole="button"
        onPress={onEdit}>
        <GlobalText text={t('TRIP.BACK')} style={s.linkTxt} />
      </TouchableOpacity>
    </View>
  );
};

// ── Screen ──────────────────────────────────────────────────────────────────

const ItineraryScreen = ({navigation, route}) => {
  const {t} = useTranslation();
  const insets = useSafeAreaInsets();
  const {
    itinerary,
    itineraryTripId,
    generating,
    error,
    retryAfter,
    retryScope,
    credits,
    picked,
    generate,
  } = useTripPlanner();

  const tripId = route?.params?.tripId;
  // The form's filters, when the traveller came that way instead of the cart.
  const filters = route?.params?.filters;
  /**
   * A trip reopened from the saved list: `{trip_id, itinerary, credits}`,
   * already generated and already paid for. It arrives whole, so this screen
   * renders it instead of asking the server for a plan — generating again
   * would spend a second credit to recreate something we already have.
   */
  const saved = route?.params?.saved;
  /**
   * Set by the two screens whose button means "make it now" — review and the
   * cart. Without it, a trip that already had a plan was never re-planned:
   * `mine` saw a matching trip id and showed the stored itinerary, so a
   * traveller who changed the days from two to three got their old two-day
   * plan back and no request was sent at all. Re-planning is free — the
   * ledger keys the spend by trip — so an explicit ask should always ask.
   */
  const fresh = route?.params?.fresh;
  const [day, setDay] = useState(0);

  /**
   * Ids the traveller ticked themselves, to badge inside the plan.
   *
   * A FALLBACK ONLY. The plan itself carries `picked` per stop now, which is
   * what a saved trip has to rely on. This is kept for a build that runs
   * against a backend without that field yet, and stays scoped to the cart
   * path: badging from the cart on a form-planned trip would mark places as
   * "yours" that the traveller never chose for this trip.
   */
  const pickedIds = useMemo(
    () => new Set(tripId ? (picked || []).map(p => p.id) : []),
    [picked, tripId],
  );

  /** True once this screen has asked for a plan of its own. */
  const [asked, setAsked] = useState(false);

  /**
   * Does the plan sitting in state answer *this* screen's request?
   *
   * The cart path can tell by the trip id. The form path has no id until the
   * plan comes back, so it has to have asked — otherwise a traveller who
   * planned a cart earlier would arrive from the form and be shown that older
   * trip instead of the one they just described.
   */
  const mine =
    !!saved ||
    (!!itinerary &&
      (filters || fresh ? asked : !tripId || itineraryTripId === tripId));

  /** What this screen draws: a reopened trip wins over whatever is in state. */
  const shown = saved?.itinerary || itinerary;

  const run = useCallback(() => {
    setAsked(true);
    generate({tripId, filters}, navigation);
  }, [generate, tripId, filters, navigation]);

  useEffect(() => {
    // Arriving here IS the request, so a refusal left in state by a previous
    // visit must not stand in for this one. Checking `error` here meant a
    // traveller who fixed the problem — verified their email, freed up a
    // place — came back and was shown the old refusal without anything being
    // asked. `generate` clears the error and ignores a call while one is
    // already in flight, so running unconditionally is safe.
    if (!mine) {
      run();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const edit = useCallback(() => navigation.goBack(), [navigation]);

  // A reopened trip is already whole; a generation still in flight from an
  // earlier screen must not replace it with a spinner.
  if (generating && !saved) {
    return (
      <View style={[s.screen, s.screenDark]}>
        <SystemBars style="light" />
        <Generating />
      </View>
    );
  }

  if (error || !mine) {
    return (
      <View style={s.screen}>
        <SystemBars style="dark" />
        <Problem
          reason={error}
          retryAfter={retryAfter}
          retryScope={retryScope}
          onRetry={run}
          onEdit={edit}
          navigation={navigation}
        />
      </View>
    );
  }

  const days = shown.days || [];
  const current = days[day] || days[0] || {stops: [], legs: []};
  const legs = current.legs || [];

  return (
    <View style={s.screen}>
      <SystemBars style="light" />

      <View style={[s.header, {paddingTop: insets.top + 8}]}>
        <View style={s.headerTop}>
          <TouchableOpacity
            style={s.back}
            accessibilityRole="button"
            accessibilityLabel={t('TRIP.BACK')}
            onPress={() => navigation.goBack()}>
            <Ionicons name="chevron-back" size={20} color={C.white} />
          </TouchableOpacity>
          <View style={s.headerText}>
            <GlobalText
              text={shown.trip?.title || t('TRIP.MY_TRIP')}
              style={s.headerTitle}
            />
            {credits != null && (
              <GlobalText
                text={t('TRIP.PLANS_LEFT', {count: credits})}
                style={s.headerMeta}
              />
            )}
          </View>
          {/* Every number on the trip in one place — what you want on the
              road, rather than scrolling a day to find the one stop that
              takes bookings. */}
          <TouchableOpacity
            style={s.headerAction}
            accessibilityRole="button"
            accessibilityLabel={t('TRIP.CONTACTS_TITLE')}
            onPress={() =>
              navigateTo(navigation, t('SCREEN.TRIP_CONTACTS'), {days})
            }
            activeOpacity={0.8}
            hitSlop={{top: 8, bottom: 8, left: 8, right: 8}}>
            <Ionicons name="call-outline" size={18} color={C.white} />
          </TouchableOpacity>
        </View>

        <View style={s.tabs}>
          {days.map((d, i) => (
            <TouchableOpacity
              key={d.day}
              accessibilityRole="tab"
              accessibilityState={{selected: i === day}}
              style={[s.tab, i === day && s.tabOn]}
              onPress={() => setDay(i)}>
              <GlobalText
                text={t('TRIP.DAY_N', {n: d.day})}
                style={[s.tabTxt, i === day && s.tabTxtOn]}
              />
            </TouchableOpacity>
          ))}
        </View>
      </View>

      <ScrollView contentContainerStyle={s.body}>
        <View style={s.dayHead}>
          {!!current.theme && (
            <GlobalText text={current.theme} style={s.theme} />
          )}
          <GlobalText
            text={t('TRIP.STOPS_COUNT', {count: (current.stops || []).length})}
            style={s.dayCount}
          />
        </View>

        {day === 0 && shown.arrival ? (
          <Arrival arrival={shown.arrival} />
        ) : null}

        {(current.stops || []).map((stop, i) => {
          // The stored plan now says whose choice each stop was, which is the
          // only thing a trip reopened from My Trips can go on — its cart is
          // long gone, so reading the live one lost every badge. The cart
          // stays last as a fallback, so an app update that lands ahead of
          // the backend keeps the badges it has.
          const isPicked =
            !!stop.site?.picked ||
            !!stop.site?.custom ||
            pickedIds.has(stop.site?.id);
          // A place we list has a positive id; a pasted pin is negative.
          const isPlace = Number(stop.site?.id) > 0 && !stop.site?.custom;

          return (
          <View key={`${stop.site?.id}-${i}`}>
            {isPlace ? (
              <PlaceStop
                stop={stop}
                picked={isPicked}
                onOpenPlace={() =>
                  navigateTo(navigation, t('SCREEN.SITE_DETAIL'), {
                    city: stop.site,
                  })
                }
              />
            ) : (
              <Stop
                stop={stop}
                picked={isPicked}
                onOpen={() =>
                  navigateTo(navigation, t('SCREEN.STOP_DETAIL_TRIP'), {
                    stop,
                    day: current.day,
                  })
                }
              />
            )}
            {!!legs[i] && (
              <Leg
                leg={legs[i]}
                onOpen={() =>
                  navigateTo(navigation, t('SCREEN.TRIP_LEG'), {
                    leg: legs[i],
                    day: current.day,
                    fromName: stop.site?.name,
                    toName: current.stops?.[i + 1]?.site?.name,
                  })
                }
              />
            )}
          </View>
          );
        })}

        {/* Codes from the server, so they are said in the reader's language;
            the model's own warnings below arrive as English prose. */}
        {(shown.notices || []).includes('no_stay_nearby') && (
          <View style={s.warning}>
            <Ionicons name="bed-outline" size={17} color="#8A6A12" />
            <GlobalText text={t('TRIP.NOTICE_NO_STAY')} style={s.warningTxt} />
          </View>
        )}

        {(shown.warnings || []).map(w => (
          <View key={w} style={s.warning}>
            <Ionicons
              name="information-circle-outline"
              size={17}
              color="#8A6A12"
            />
            <GlobalText text={w} style={s.warningTxt} />
          </View>
        ))}
      </ScrollView>

      <View style={s.footer}>
        {/*
          The plan is already saved — the server persisted it when it was
          generated. This button ends the flow, and it used to call goBack(),
          which dropped the traveller back onto the review screen they had
          just come through. It now lands them where the trip actually lives,
          with Home underneath so Back does not re-enter the stepper.
        */}
        <TouchableOpacity
          style={s.footerBtn}
          accessibilityRole="button"
          onPress={() => {
            // popToTop rather than reset with named routes: the drawer is
            // mounted as SCREEN.MAIN for a guest and SCREEN.HOME once signed
            // in, so naming either one breaks the other. This drops the
            // whole stepper and leaves home underneath My trips.
            navigation.popToTop();
            navigation.navigate(t('SCREEN.MY_TRIPS'));
          }}>
          <GlobalText text={t('TRIP.SAVE_TRIP')} style={s.footerTxt} />
        </TouchableOpacity>
      </View>
    </View>
  );
};

const s = StyleSheet.create({
  headerAction: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  screen: {flex: 1, backgroundColor: C.cream},
  screenDark: {backgroundColor: C.oceanDeep},

  header: {backgroundColor: C.oceanDeep, paddingTop: 14, paddingHorizontal: 16},
  headerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12,
  },
  back: {
    width: 38,
    height: 38,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  headerText: {flex: 1, minWidth: 0},
  headerTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: C.white,
    textAlign: 'left',
  },
  headerMeta: {fontSize: 11.5, color: C.oceanFoam, textAlign: 'left'},

  tabs: {flexDirection: 'row', gap: 6},
  tab: {
    paddingVertical: 9,
    paddingHorizontal: 18,
    borderTopLeftRadius: 10,
    borderTopRightRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  tabOn: {backgroundColor: C.cream},
  tabTxt: {fontSize: 14, fontWeight: '600', color: C.oceanFoam},
  tabTxtOn: {color: C.oceanDeep, fontWeight: '800'},

  body: {padding: 16, paddingBottom: 8},
  dayHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  theme: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
    color: C.oceanMid,
    textAlign: 'left',
  },
  dayCount: {fontSize: 12, color: C.textLight},

  arrival: {
    flexDirection: 'row',
    gap: 11,
    alignItems: 'flex-start',
    backgroundColor: 'rgba(27,107,123,0.08)',
    borderRadius: 14,
    padding: 13,
    marginBottom: 10,
  },
  arrivalBody: {flex: 1},
  arrivalTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    color: C.oceanDeep,
    textAlign: 'left',
  },
  arrivalBus: {
    fontSize: 12,
    color: C.oceanMid,
    marginTop: 2,
    textAlign: 'left',
  },

  stop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: C.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: C.line,
    padding: 13,
  },
  // Width is set inline (ms(48)) so it grows with the tablet's larger type.
  time: {alignItems: 'center'},
  timeTxt: {fontSize: 13, fontWeight: '800', color: C.textDark},
  timeSuffix: {fontSize: 10, fontWeight: '700', color: C.textLight},
  rule: {alignSelf: 'stretch', width: 1, backgroundColor: C.line},
  // A listed place: the shared site card, with the plan's facts around it.
  placeStop: {marginBottom: 2},
  placeHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 2,
    minHeight: 38,
  },
  placeTime: {fontSize: 13, fontWeight: '800', color: C.textDark},
  placeHeadSpacer: {flex: 1},
  // The card is (screen − 30) wide with 10 on each side, built for a list
  // with no padding; the body has 16, so give back 11 a side.
  cardWrap: {marginHorizontal: -11},
  placeNote: {paddingHorizontal: 4, marginTop: 4},
  stopBody: {flex: 1, minWidth: 0},
  stopTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  stopName: {fontSize: 15, fontWeight: '700', color: C.textDark},
  yours: {
    backgroundColor: 'rgba(27,107,123,0.12)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
  },
  yoursTxt: {fontSize: 10, fontWeight: '800', color: C.oceanMid},
  stayChip: {flexDirection: 'row', alignItems: 'center', gap: 3},
  stopNote: {
    fontSize: 12,
    color: C.textLight,
    marginTop: 3,
    lineHeight: 17,
    textAlign: 'left',
  },
  call: {
    width: 38,
    height: 38,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(27,107,123,0.08)',
  },

  leg: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingVertical: 9,
    paddingLeft: 20,
  },
  legTxt: {fontSize: 12.5, fontWeight: '600', color: C.textLight},
  legTxtBus: {color: C.oceanMid},

  warning: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'flex-start',
    backgroundColor: C.sandPale,
    borderRadius: 14,
    padding: 13,
    marginTop: 12,
  },
  warningTxt: {
    flex: 1,
    fontSize: 12.5,
    color: '#6B5614',
    lineHeight: 18,
    textAlign: 'left',
  },

  footer: {
    padding: 16,
    paddingBottom: 20,
    backgroundColor: C.white,
    borderTopWidth: 1,
    borderTopColor: C.line,
  },
  footerBtn: {
    height: 50,
    borderRadius: 999,
    backgroundColor: C.oceanMid,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footerTxt: {fontSize: 15, fontWeight: '700', color: C.white},

  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 30,
  },
  bigIcon: {
    width: 96,
    height: 96,
    borderRadius: 999,
    backgroundColor: 'rgba(184,228,234,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 26,
  },
  bigIconLight: {
    width: 104,
    height: 104,
    borderRadius: 999,
    backgroundColor: C.oceanFoam,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 24,
  },
  centerTitleLight: {
    fontSize: 23,
    fontWeight: '800',
    color: C.white,
    textAlign: 'center',
    marginBottom: 9,
  },
  centerBodyLight: {
    fontSize: 14.5,
    lineHeight: 22,
    color: C.oceanFoam,
    textAlign: 'center',
    marginBottom: 36,
  },
  centerTitle: {
    fontSize: 21,
    fontWeight: '800',
    color: C.textDark,
    textAlign: 'center',
    marginBottom: 10,
  },
  centerBody: {
    fontSize: 15,
    lineHeight: 23,
    color: C.textMid,
    textAlign: 'center',
    marginBottom: 20,
  },
  hint: {
    fontSize: 13.5,
    color: C.textLight,
    textAlign: 'center',
    marginBottom: 20,
  },

  steps: {alignSelf: 'stretch', gap: 15},
  step: {flexDirection: 'row', alignItems: 'center', gap: 13},
  stepDone: {
    width: 26,
    height: 26,
    borderRadius: 999,
    backgroundColor: C.oceanFoam,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepTodo: {
    width: 26,
    height: 26,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: 'rgba(184,228,234,0.3)',
  },
  stepTxt: {fontSize: 14.5, fontWeight: '600', color: C.white},
  stepTxtOff: {color: 'rgba(184,228,234,0.6)'},
  reassure: {
    fontSize: 12,
    color: 'rgba(184,228,234,0.65)',
    textAlign: 'center',
    lineHeight: 18,
    marginTop: 38,
  },

  primaryBtn: {
    alignSelf: 'stretch',
    height: 52,
    borderRadius: 999,
    backgroundColor: C.oceanMid,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryTxt: {fontSize: 16, fontWeight: '700', color: C.white},
  linkBtn: {marginTop: 14, padding: 8},
  linkTxt: {fontSize: 14.5, fontWeight: '600', color: C.oceanMid},
});

export default ItineraryScreen;
