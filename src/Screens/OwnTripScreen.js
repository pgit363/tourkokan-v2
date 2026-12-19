/**
 * Build my own trip: the traveller's shortlist and their own days, no AI.
 *
 * Two tabs over one saved trip (see OwnTrip on the backend):
 *  - Shortlist: places they like (the trip's cart). Each can be called or
 *    messaged, marked as contacted, and added to a day once they have
 *    confirmed it with the place themselves.
 *  - My trip: the confirmed places on Day 1…N, in their order. Each day opens
 *    on a map with numbered pins and straight lines, which costs nothing; the
 *    road route is drawn only when they ask for it, and "Open in Google Maps"
 *    hands the day's stops to the Google Maps app, which is free to us.
 *
 * Every change is saved at once, so the trip is always the same on the server
 * and on the phone. Nothing here asks the AI or spends a free plan.
 */
import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {SystemBars} from 'react-native-edge-to-edge';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {useFocusEffect} from '@react-navigation/native';
import LinearGradient from 'react-native-linear-gradient';
import Ionicons from 'react-native-vector-icons/Ionicons';
import {useTranslation} from 'react-i18next';
import PropTypes from 'prop-types';
import GlobalText from '../Components/Customs/Text';
import CachedImage from '../Components/Customs/CachedImage';
import CategoryArt from '../Components/Common/CategoryArt';
import TripDayMap from '../Components/Trip/TripDayMap';
import {AddPlaceSheet, placeName} from '../Components/Trip/PlanEditor';
import {photoOf} from '../Components/Trip/TripStopCard';
import {C, TONE} from '../Components/Marketplace/theme';
import {backPage} from '../Services/CommonMethods';
import {createLogger} from '../Services/Logger';
import {categoryNames, useTripAddable, useTripForm} from '../Services/trip';
import {dayColor, mapStops, navigateUrl} from '../Services/tripMap';
import {
  addToCart,
  getOwnTrip,
  markContacted,
  removeFromCart,
  saveOwnTrip,
} from '../Services/Api/TripServices';
import {MediaListSkeleton} from '../Components/Common/Skeleton';

const log = createLogger('OwnTrip');

/** Shown once, before the first place is confirmed. */
const NOTE_SEEN_KEY = 'ownTripConfirmNoteSeen';

const digits = phone => String(phone || '').replace(/[^\d+]/g, '');

/** Each day's site ids, in order: what the server is sent back. */
const idsByDay = itinerary =>
  (itinerary?.days || []).map(d => (d.stops || []).map(st => st.site?.id));

const toPayload = byDay =>
  byDay.map(ids => ({stops: ids.map(id => ({site_id: id}))}));

// ── Pieces ──────────────────────────────────────────────────────────────────

const Thumb = ({place, size = 56}) => {
  const photo = photoOf(place);
  return (
    <View style={[s.thumb, {width: size, height: size}]}>
      {photo ? (
        <CachedImage
          source={{uri: photo}}
          style={StyleSheet.absoluteFill}
          resizeMode="cover"
        />
      ) : (
        <CategoryArt
          categories={place.categories}
          style={StyleSheet.absoluteFill}
        />
      )}
    </View>
  );
};

Thumb.propTypes = {place: PropTypes.object.isRequired, size: PropTypes.number};

/** A round icon button with a label for screen readers. */
const IconBtn = ({icon, color = C.oceanMid, label, onPress, style}) => (
  <TouchableOpacity
    style={[s.iconBtn, style]}
    onPress={onPress}
    accessibilityRole="button"
    accessibilityLabel={label}
    hitSlop={{top: 6, bottom: 6, left: 6, right: 6}}
    activeOpacity={0.8}>
    <Ionicons name={icon} size={17} color={color} />
  </TouchableOpacity>
);

IconBtn.propTypes = {
  icon: PropTypes.string.isRequired,
  color: PropTypes.string,
  label: PropTypes.string.isRequired,
  onPress: PropTypes.func.isRequired,
  style: PropTypes.any,
};

/** A sheet from the bottom with a list of choices. */
const ChoiceSheet = ({visible, title, body, choices, onClose}) => {
  const insets = useSafeAreaInsets();
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}>
      <Pressable style={s.sheetBackdrop} onPress={onClose}>
        <Pressable
          style={[s.sheet, {paddingBottom: insets.bottom + 16}]}
          onPress={() => {}}>
          <GlobalText text={title} style={s.sheetTitle} />
          {!!body && <GlobalText text={body} style={s.sheetBody} />}
          {choices.map(c => (
            <TouchableOpacity
              key={c.key}
              style={s.sheetRow}
              onPress={c.onPress}
              disabled={c.disabled}
              accessibilityRole="button"
              accessibilityState={{disabled: !!c.disabled}}>
              <GlobalText
                text={c.label}
                style={[s.sheetRowText, c.disabled && s.muted]}
              />
              {!!c.sub && <GlobalText text={c.sub} style={s.sheetRowSub} />}
            </TouchableOpacity>
          ))}
        </Pressable>
      </Pressable>
    </Modal>
  );
};

ChoiceSheet.propTypes = {
  visible: PropTypes.bool,
  title: PropTypes.string.isRequired,
  body: PropTypes.string,
  choices: PropTypes.array.isRequired,
  onClose: PropTypes.func.isRequired,
};

/** Tick the towns the trip is around; "Find places" looks near them. */
const TownSheet = ({visible, towns, chosen, onDone, onClose}) => {
  const {t, i18n} = useTranslation();
  const insets = useSafeAreaInsets();
  const [picked, setPicked] = useState(chosen);

  useEffect(() => {
    if (visible) {
      setPicked(chosen);
    }
  }, [visible, chosen]);

  const toggle = id =>
    setPicked(p => (p.includes(id) ? p.filter(x => x !== id) : [...p, id]));

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}>
      <Pressable style={s.sheetBackdrop} onPress={onClose}>
        <Pressable
          style={[s.sheet, s.townSheet, {paddingBottom: insets.bottom + 16}]}
          onPress={() => {}}>
          <GlobalText text={t('OWN_TRIP.TOWNS_TITLE')} style={s.sheetTitle} />
          <ScrollView style={s.townList}>
            {towns.map(town => {
              const on = picked.includes(town.site_id);
              return (
                <TouchableOpacity
                  key={town.site_id}
                  style={s.townRow}
                  onPress={() => toggle(town.site_id)}
                  accessibilityRole="checkbox"
                  accessibilityState={{checked: on}}>
                  <Ionicons
                    name={on ? 'checkbox' : 'square-outline'}
                    size={22}
                    color={on ? C.oceanMid : C.textLight}
                  />
                  <GlobalText
                    text={placeName(town, i18n.language)}
                    style={s.sheetRowText}
                  />
                </TouchableOpacity>
              );
            })}
          </ScrollView>
          <TouchableOpacity
            style={[s.addBtn, s.doneBtn]}
            onPress={() => onDone(picked)}
            accessibilityRole="button">
            <GlobalText text={t('OWN_TRIP.DONE')} style={s.addBtnText} />
          </TouchableOpacity>
        </Pressable>
      </Pressable>
    </Modal>
  );
};

TownSheet.propTypes = {
  visible: PropTypes.bool,
  towns: PropTypes.array.isRequired,
  chosen: PropTypes.array.isRequired,
  onDone: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired,
};

// ── Screen ──────────────────────────────────────────────────────────────────

const OwnTripScreen = ({navigation, route}) => {
  const {t, i18n} = useTranslation();
  const insets = useSafeAreaInsets();
  const lang = i18n.language;

  const [data, setData] = useState(route?.params?.data ?? null);
  const tripId = data?.trip_id ?? route?.params?.tripId ?? null;
  const [loading, setLoading] = useState(!data);
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState(
    route?.params?.data ? 'shortlist' : 'trip',
  );
  // The place waiting for a day to go on, and the stop whose actions are open.
  const [placing, setPlacing] = useState(null);
  const [acting, setActing] = useState(null);
  const [mapDay, setMapDay] = useState(null);
  // Days the traveller asked to see along the roads: the one paid request.
  const [roadDays, setRoadDays] = useState({});
  const [adding, setAdding] = useState(false);
  const [choosingTowns, setChoosingTowns] = useState(false);
  const addable = useTripAddable();
  // The towns on offer: the same list the plan form serves.
  const {options, load: loadOptions} = useTripForm();
  useEffect(() => {
    if (!options) {
      loadOptions(navigation);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const load = useCallback(async () => {
    if (!tripId) {
      return;
    }
    const res = await getOwnTrip(tripId, navigation);
    if (res?.data?.success) {
      setData(res.data.data);
    } else {
      log.warn('could not load own trip', tripId);
      Alert.alert('', res?.data?.message || t('TRIP.TRIP_GONE'));
    }
    setLoading(false);
  }, [tripId, navigation, t]);

  // Fresh on every focus: a place's number or photo may have changed.
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const itinerary = data?.itinerary;
  const days = useMemo(() => itinerary?.days || [], [itinerary]);
  const shortlist = useMemo(() => data?.shortlist || [], [data]);
  const contacted = useMemo(() => new Set(data?.contacted || []), [data]);
  const maxDays = data?.max_days || 14;
  const townIds = useMemo(() => data?.town_site_ids || [], [data]);
  const townNames = useMemo(() => {
    const byId = new Map((options?.towns || []).map(tw => [tw.site_id, tw]));
    return townIds
      .map(id => byId.get(id))
      .filter(Boolean)
      .map(tw => placeName(tw, lang));
  }, [townIds, options, lang]);

  /** Which day each place is on, for the badge beside it. */
  const dayOf = useMemo(() => {
    const out = new Map();
    days.forEach(d => (d.stops || []).forEach(st => out.set(st.site?.id, d.day)));
    return out;
  }, [days]);

  /** Save a new arrangement; the server's answer replaces what is shown. */
  const save = useCallback(
    async (byDay, extra) => {
      setSaving(true);
      const res = await saveOwnTrip(tripId, toPayload(byDay), navigation, extra);
      setSaving(false);
      if (res?.data?.success) {
        setData(res.data.data);
        return true;
      }
      Alert.alert('', res?.data?.message || t('ALERT.WENT_WRONG'));
      return false;
    },
    [tripId, navigation, t],
  );

  const current = () => idsByDay(itinerary);

  // ── Confirming a place onto a day ─────────────────────────────────────────

  const askDay = async place => {
    const seen = await AsyncStorage.getItem(NOTE_SEEN_KEY);
    if (seen) {
      setPlacing(place);
      return;
    }
    Alert.alert(t('OWN_TRIP.CONFIRM_NOTE_TITLE'), t('OWN_TRIP.CONFIRM_NOTE'), [
      {text: t('OWN_TRIP.CANCEL'), style: 'cancel'},
      {
        text: t('OWN_TRIP.CONFIRM_NOTE_OK'),
        onPress: () => {
          AsyncStorage.setItem(NOTE_SEEN_KEY, String(Date.now()));
          setPlacing(place);
        },
      },
    ]);
  };

  const putOnDay = async (place, dayIndex) => {
    setPlacing(null);
    const byDay = current().map(ids => ids.filter(id => id !== place.id));
    while (byDay.length <= dayIndex) {
      byDay.push([]);
    }
    byDay[dayIndex].push(place.id);
    if (await save(byDay)) {
      setTab('trip');
    }
  };

  const takeOut = place => {
    setActing(null);
    save(current().map(ids => ids.filter(id => id !== place.id)));
  };

  const shift = (place, dir) => {
    setActing(null);
    const byDay = current();
    const d = byDay.findIndex(ids => ids.includes(place.id));
    const i = byDay[d].indexOf(place.id);
    const j = i + dir;
    if (j < 0 || j >= byDay[d].length) {
      return;
    }
    [byDay[d][i], byDay[d][j]] = [byDay[d][j], byDay[d][i]];
    save(byDay);
  };

  // ── Days ──────────────────────────────────────────────────────────────────

  const addDay = () => {
    if (days.length >= maxDays) {
      return;
    }
    save([...current(), []]);
  };

  const removeLastDay = () => {
    const byDay = current();
    if (byDay.length <= 1) {
      return;
    }
    if (byDay[byDay.length - 1].length > 0) {
      Alert.alert('', t('OWN_TRIP.LAST_DAY_NOT_EMPTY', {n: byDay.length}));
      return;
    }
    save(byDay.slice(0, -1));
  };

  // ── Contacting a place ────────────────────────────────────────────────────

  const setContacted = async (place, value) => {
    const res = await markContacted(tripId, place.id, value, navigation);
    if (res?.data?.success) {
      setData(d => ({...d, contacted: res.data.data.contacted}));
    }
  };

  const reach = (place, url) => {
    Linking.openURL(url).catch(() => Alert.alert('', t('ALERT.WENT_WRONG')));
    if (!contacted.has(place.id)) {
      setContacted(place, true);
    }
  };

  // ── The shortlist ─────────────────────────────────────────────────────────

  // The sheet stays open so several can be added in a row; each then reads
  // "On your list".
  const addToShortlist = async place => {
    const res = await addToCart(place.id, tripId, navigation);
    if (res?.data?.success) {
      load();
    } else {
      Alert.alert('', res?.data?.message || t('ALERT.WENT_WRONG'));
    }
  };

  const dropFromShortlist = place => {
    Alert.alert('', t('OWN_TRIP.REMOVE_FROM_SHORTLIST_Q', {name: placeName(place, lang)}), [
      {text: t('OWN_TRIP.CANCEL'), style: 'cancel'},
      {
        text: t('OWN_TRIP.REMOVE'),
        style: 'destructive',
        onPress: async () => {
          await removeFromCart(place.id, tripId, navigation);
          load();
        },
      },
    ]);
  };

  const saveTowns = async ids => {
    setChoosingTowns(false);
    if (await save(current(), {town_site_ids: ids})) {
      // Straight on to the places near them, which is why they were chosen.
      if (ids.length > 0) {
        setAdding(true);
      }
    }
  };

  /** Find places needs somewhere to look: the towns, or the shortlist's own. */
  const findPlaces = () => {
    if (townIds.length === 0 && shortlist.length === 0) {
      setChoosingTowns(true);
      return;
    }
    setAdding(true);
  };

  const shortlistIds = useMemo(
    () => new Map(shortlist.map(p => [p.id, true])),
    [shortlist],
  );

  // ── Rendering ─────────────────────────────────────────────────────────────

  if (loading || !data) {
    return (
      <View style={[s.root, {paddingTop: insets.top + 12}]}>
        <SystemBars style="dark" />
        <MediaListSkeleton count={5} thumb={64} style={s.skeleton} />
      </View>
    );
  }

  const shownMapDay = mapDay != null ? days.find(d => d.day === mapDay) : null;

  if (shownMapDay) {
    const {points} = mapStops(shownMapDay);
    const url = navigateUrl(points);
    const roadOn = !!roadDays[shownMapDay.day];
    return (
      <View style={s.root}>
        <SystemBars style="dark" />
        <View style={[s.mapHead, {paddingTop: insets.top + 8}]}>
          <IconBtn
            icon="arrow-back"
            color={C.oceanDeep}
            label={t('TRIP.BACK')}
            onPress={() => setMapDay(null)}
          />
          <GlobalText
            text={t('OWN_TRIP.DAY', {n: shownMapDay.day})}
            style={s.mapTitle}
          />
        </View>
        <View style={s.mapActions}>
          {!roadOn && points.length >= 2 && (
            <TouchableOpacity
              style={s.chip}
              onPress={() => setRoadDays(r => ({...r, [shownMapDay.day]: true}))}
              accessibilityRole="button">
              <Ionicons name="trail-sign-outline" size={15} color={C.oceanMid} />
              <GlobalText text={t('OWN_TRIP.SHOW_ROAD')} style={s.chipText} />
            </TouchableOpacity>
          )}
          {!!url && (
            <TouchableOpacity
              style={s.chip}
              onPress={() => Linking.openURL(url)}
              accessibilityRole="button">
              <Ionicons name="navigate-outline" size={15} color={C.oceanMid} />
              <GlobalText text={t('OWN_TRIP.OPEN_IN_MAPS')} style={s.chipText} />
            </TouchableOpacity>
          )}
        </View>
        <TripDayMap
          day={shownMapDay}
          tripId={tripId}
          allowRoad={roadOn}
          straightNote={t('OWN_TRIP.MAP_STRAIGHT')}
          navigation={navigation}
        />
      </View>
    );
  }

  const placeRow = place => {
    const onDay = dayOf.get(place.id);
    const isContacted = contacted.has(place.id);
    const kind = categoryNames(place)[0];
    const town = (lang === 'mr' && place.town_mr) || place.town;
    return (
      <View key={place.id} style={s.card}>
        <View style={s.cardTop}>
          <Thumb place={place} />
          <View style={s.cardInfo}>
            <GlobalText
              text={placeName(place, lang)}
              style={s.cardName}
              numberOfLines={2}
            />
            {!!(town || kind) && (
              <GlobalText
                text={[town, kind].filter(Boolean).join(' · ')}
                style={s.cardMeta}
                numberOfLines={1}
              />
            )}
          </View>
          <IconBtn
            icon="close"
            color={C.textLight}
            label={t('OWN_TRIP.REMOVE_FROM_SHORTLIST')}
            onPress={() => dropFromShortlist(place)}
            style={s.iconBtnPlain}
          />
        </View>

        <View style={s.cardActions}>
          {!!place.phone && (
            <IconBtn
              icon="call-outline"
              label={t('TRIP.CALL')}
              onPress={() => reach(place, `tel:${digits(place.phone)}`)}
            />
          )}
          {!!place.whatsapp && (
            <IconBtn
              icon="logo-whatsapp"
              color={C.wa}
              label={t('TRIP.WHATSAPP')}
              onPress={() =>
                reach(place, `whatsapp://send?phone=${digits(place.whatsapp)}`)
              }
            />
          )}
          <TouchableOpacity
            style={[s.pill, isContacted && s.pillOn]}
            onPress={() => setContacted(place, !isContacted)}
            accessibilityRole="checkbox"
            accessibilityState={{checked: isContacted}}>
            <Ionicons
              name={isContacted ? 'checkmark-circle' : 'ellipse-outline'}
              size={15}
              color={isContacted ? TONE.live.fg : C.textLight}
            />
            <GlobalText
              text={t('OWN_TRIP.CONTACTED')}
              style={[s.pillText, isContacted && s.pillTextOn]}
            />
          </TouchableOpacity>
          <View style={s.flex} />
          {onDay != null ? (
            <View style={[s.dayBadge, {backgroundColor: dayColor(onDay)}]}>
              <GlobalText
                text={t('OWN_TRIP.ON_DAY', {n: onDay})}
                style={s.dayBadgeText}
              />
            </View>
          ) : (
            <TouchableOpacity
              style={s.addBtn}
              onPress={() => askDay(place)}
              accessibilityRole="button">
              <Ionicons name="add" size={16} color={C.white} />
              <GlobalText text={t('OWN_TRIP.ADD_TO_TRIP')} style={s.addBtnText} />
            </TouchableOpacity>
          )}
        </View>
      </View>
    );
  };

  const dayBlock = d => {
    const {points} = mapStops(d);
    const url = navigateUrl(points);
    return (
      <View key={d.day} style={s.day}>
        <View style={s.dayHead}>
          <View style={[s.dayDot, {backgroundColor: dayColor(d.day)}]} />
          <GlobalText text={t('OWN_TRIP.DAY', {n: d.day})} style={s.dayTitle} />
          <View style={s.flex} />
          {points.length > 0 && (
            <TouchableOpacity
              style={s.linkBtn}
              onPress={() => setMapDay(d.day)}
              accessibilityRole="button">
              <Ionicons name="map-outline" size={15} color={C.oceanMid} />
              <GlobalText text={t('OWN_TRIP.MAP')} style={s.linkText} />
            </TouchableOpacity>
          )}
          {!!url && (
            <TouchableOpacity
              style={s.linkBtn}
              onPress={() => Linking.openURL(url)}
              accessibilityRole="button"
              accessibilityLabel={t('OWN_TRIP.OPEN_IN_MAPS')}>
              <Ionicons name="navigate-outline" size={15} color={C.oceanMid} />
              <GlobalText text={t('OWN_TRIP.GOOGLE_MAPS')} style={s.linkText} />
            </TouchableOpacity>
          )}
        </View>

        {(d.stops || []).length === 0 ? (
          <GlobalText text={t('OWN_TRIP.DAY_EMPTY')} style={s.dayEmpty} />
        ) : (
          (d.stops || []).map((st, i) => {
            const leg = (d.legs || [])[i - 1];
            return (
              <View key={st.site.id}>
                {!!leg && leg.distance_km != null && (
                  <GlobalText
                    text={t('OWN_TRIP.LEG_KM', {km: Math.round(leg.distance_km)})}
                    style={s.leg}
                  />
                )}
                <TouchableOpacity
                  style={s.stop}
                  onPress={() => setActing(st.site)}
                  accessibilityRole="button">
                  <View style={[s.stopNum, {backgroundColor: dayColor(d.day)}]}>
                    <GlobalText text={String(i + 1)} style={s.stopNumText} />
                  </View>
                  <Thumb place={st.site} size={44} />
                  <GlobalText
                    text={placeName(st.site, lang)}
                    style={s.stopName}
                    numberOfLines={2}
                  />
                  <Ionicons name="ellipsis-vertical" size={16} color={C.textLight} />
                </TouchableOpacity>
              </View>
            );
          })
        )}
      </View>
    );
  };

  const actingDay = acting ? dayOf.get(acting.id) : null;
  const actingIds = actingDay ? current()[actingDay - 1] : [];
  const actingAt = acting ? actingIds.indexOf(acting.id) : -1;

  return (
    <View style={s.root}>
      <SystemBars style="light" />
      <LinearGradient
        colors={[C.oceanDeep, '#1A3320']}
        start={{x: 0, y: 0}}
        end={{x: 1, y: 1}}
        style={[s.header, {paddingTop: insets.top + 10}]}>
        <View style={s.headerRow}>
          <TouchableOpacity
            style={s.backBtn}
            onPress={() => backPage(navigation)}
            accessibilityRole="button"
            accessibilityLabel={t('TRIP.BACK')}
            hitSlop={{top: 8, bottom: 8, left: 8, right: 8}}>
            <Ionicons name="arrow-back" size={20} color={C.white} />
          </TouchableOpacity>
          <View style={s.flex}>
            <GlobalText
              text={data.title || t('OWN_TRIP.TITLE')}
              style={s.headerTitle}
              numberOfLines={1}
            />
            <GlobalText text={t('OWN_TRIP.SUB')} style={s.headerSub} />
          </View>
          {saving && <ActivityIndicator size="small" color={C.white} />}
        </View>

        <View style={s.tabs}>
          {['shortlist', 'trip'].map(key => (
            <TouchableOpacity
              key={key}
              style={[s.tab, tab === key && s.tabOn]}
              onPress={() => setTab(key)}
              accessibilityRole="tab"
              accessibilityState={{selected: tab === key}}>
              <GlobalText
                text={
                  key === 'shortlist'
                    ? t('OWN_TRIP.TAB_SHORTLIST', {count: shortlist.length})
                    : t('OWN_TRIP.TAB_TRIP', {count: dayOf.size})
                }
                style={[s.tabText, tab === key && s.tabTextOn]}
              />
            </TouchableOpacity>
          ))}
        </View>
      </LinearGradient>

      <ScrollView
        contentContainerStyle={[s.body, {paddingBottom: insets.bottom + 32}]}>
        {tab === 'shortlist' ? (
          <>
            <View style={s.towns}>
              <Ionicons name="location-outline" size={16} color={C.oceanMid} />
              <GlobalText
                text={
                  townNames.length
                    ? townNames.join(' · ')
                    : t('OWN_TRIP.CHOOSE_TOWNS')
                }
                style={[s.townsText, !townNames.length && s.muted]}
                numberOfLines={2}
              />
              <TouchableOpacity
                onPress={() => setChoosingTowns(true)}
                accessibilityRole="button"
                hitSlop={{top: 8, bottom: 8, left: 8, right: 8}}>
                <GlobalText
                  text={t(townNames.length ? 'OWN_TRIP.CHANGE' : 'OWN_TRIP.CHOOSE')}
                  style={s.linkText}
                />
              </TouchableOpacity>
            </View>
            <GlobalText text={t('OWN_TRIP.SHORTLIST_HINT')} style={s.hint} />
            {shortlist.length === 0 && (
              <GlobalText text={t('OWN_TRIP.SHORTLIST_EMPTY')} style={s.empty} />
            )}
            {shortlist.map(placeRow)}
            <TouchableOpacity
              style={s.outlineBtn}
              onPress={findPlaces}
              accessibilityRole="button">
              <Ionicons name="search" size={16} color={C.oceanMid} />
              <GlobalText text={t('OWN_TRIP.FIND_PLACES')} style={s.outlineText} />
            </TouchableOpacity>
          </>
        ) : (
          <>
            {dayOf.size === 0 && (
              <GlobalText text={t('OWN_TRIP.TRIP_EMPTY')} style={s.hint} />
            )}
            {days.map(dayBlock)}
            <View style={s.daysRow}>
              <TouchableOpacity
                style={[s.outlineBtn, s.flex]}
                onPress={removeLastDay}
                disabled={days.length <= 1}
                accessibilityRole="button">
                <Ionicons name="remove" size={16} color={C.oceanMid} />
                <GlobalText text={t('OWN_TRIP.REMOVE_DAY')} style={s.outlineText} />
              </TouchableOpacity>
              <TouchableOpacity
                style={[s.outlineBtn, s.flex]}
                onPress={addDay}
                disabled={days.length >= maxDays}
                accessibilityRole="button">
                <Ionicons name="add" size={16} color={C.oceanMid} />
                <GlobalText text={t('OWN_TRIP.ADD_DAY')} style={s.outlineText} />
              </TouchableOpacity>
            </View>
          </>
        )}
      </ScrollView>

      <ChoiceSheet
        visible={!!placing}
        title={
          placing
            ? t('OWN_TRIP.WHICH_DAY', {name: placeName(placing, lang)})
            : ''
        }
        choices={[
          ...days.map((d, i) => ({
            key: `d${d.day}`,
            label: t('OWN_TRIP.DAY', {n: d.day}),
            sub: t('OWN_TRIP.PLACES_COUNT', {count: (d.stops || []).length}),
            onPress: () => putOnDay(placing, i),
          })),
          ...(days.length < maxDays
            ? [
                {
                  key: 'new',
                  label: t('OWN_TRIP.NEW_DAY', {n: days.length + 1}),
                  onPress: () => putOnDay(placing, days.length),
                },
              ]
            : []),
        ]}
        onClose={() => setPlacing(null)}
      />

      <ChoiceSheet
        visible={!!acting}
        title={acting ? placeName(acting, lang) : ''}
        choices={
          acting
            ? [
                {
                  key: 'up',
                  label: t('OWN_TRIP.MOVE_UP'),
                  disabled: actingAt <= 0,
                  onPress: () => shift(acting, -1),
                },
                {
                  key: 'down',
                  label: t('OWN_TRIP.MOVE_DOWN'),
                  disabled: actingAt < 0 || actingAt >= actingIds.length - 1,
                  onPress: () => shift(acting, 1),
                },
                {
                  key: 'move',
                  label: t('OWN_TRIP.MOVE_TO_DAY'),
                  disabled: days.length < 2,
                  onPress: () => {
                    const place = acting;
                    setActing(null);
                    setPlacing(place);
                  },
                },
                {
                  key: 'out',
                  label: t('OWN_TRIP.TAKE_OUT'),
                  sub: t('OWN_TRIP.TAKE_OUT_SUB'),
                  onPress: () => takeOut(acting),
                },
              ]
            : []
        }
        onClose={() => setActing(null)}
      />

      <TownSheet
        visible={choosingTowns}
        towns={options?.towns || []}
        chosen={townIds}
        onDone={saveTowns}
        onClose={() => setChoosingTowns(false)}
      />

      <AddPlaceSheet
        visible={adding}
        title={t('OWN_TRIP.FIND_PLACES')}
        places={addable.places}
        loading={addable.loading}
        failed={addable.failed}
        onSearch={q => addable.search(tripId, q, navigation)}
        inPlan={shortlistIds}
        inPlanLabel={() => t('OWN_TRIP.ON_SHORTLIST')}
        onPick={addToShortlist}
        onClose={() => setAdding(false)}
      />
    </View>
  );
};

OwnTripScreen.propTypes = {
  navigation: PropTypes.object.isRequired,
  route: PropTypes.object,
};

const s = StyleSheet.create({
  skeleton: {paddingHorizontal: 16, paddingTop: 12},
  root: {flex: 1, backgroundColor: C.cream},
  center: {alignItems: 'center', justifyContent: 'center'},
  flex: {flex: 1},
  muted: {color: C.textLight},

  header: {paddingHorizontal: 20, paddingBottom: 14},
  headerRow: {flexDirection: 'row', alignItems: 'center', gap: 12},
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {fontSize: 21, fontWeight: '700', color: C.white, textAlign: 'left'},
  headerSub: {fontSize: 12.5, color: C.oceanFoam, marginTop: 2, textAlign: 'left'},
  tabs: {
    flexDirection: 'row',
    marginTop: 14,
    padding: 3,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  tab: {flex: 1, paddingVertical: 8, borderRadius: 10, alignItems: 'center'},
  tabOn: {backgroundColor: C.white},
  tabText: {fontSize: 13.5, fontWeight: '700', color: C.white},
  tabTextOn: {color: C.oceanDeep},

  body: {padding: 16, gap: 12},
  hint: {fontSize: 13, color: C.textMid, lineHeight: 19, textAlign: 'left'},
  empty: {fontSize: 14, color: C.textLight, textAlign: 'center', paddingVertical: 24},

  card: {
    backgroundColor: C.white,
    borderRadius: 14,
    padding: 12,
    gap: 10,
    borderWidth: 1,
    borderColor: C.line,
  },
  cardTop: {flexDirection: 'row', alignItems: 'center', gap: 12},
  cardInfo: {flex: 1, gap: 3},
  cardName: {fontSize: 15.5, fontWeight: '700', color: C.textDark, textAlign: 'left'},
  cardMeta: {fontSize: 12.5, color: C.textLight, textAlign: 'left'},
  cardActions: {flexDirection: 'row', alignItems: 'center', gap: 8},
  thumb: {borderRadius: 10, overflow: 'hidden', backgroundColor: C.sandPale},

  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.cream,
    borderWidth: 1,
    borderColor: C.line,
  },
  iconBtnPlain: {backgroundColor: 'transparent', borderWidth: 0},
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: C.line,
  },
  pillOn: {backgroundColor: TONE.live.bg, borderColor: 'transparent'},
  pillText: {fontSize: 12.5, fontWeight: '600', color: C.textMid},
  pillTextOn: {color: TONE.live.fg},
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: C.oceanMid,
  },
  addBtnText: {fontSize: 13, fontWeight: '700', color: C.white},
  dayBadge: {paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999},
  dayBadgeText: {fontSize: 12, fontWeight: '700', color: C.white},

  outlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.oceanMid,
    backgroundColor: C.white,
  },
  outlineText: {fontSize: 14, fontWeight: '700', color: C.oceanMid},
  daysRow: {flexDirection: 'row', gap: 10},

  day: {
    backgroundColor: C.white,
    borderRadius: 14,
    padding: 12,
    gap: 8,
    borderWidth: 1,
    borderColor: C.line,
  },
  dayHead: {flexDirection: 'row', alignItems: 'center', gap: 8},
  dayDot: {width: 10, height: 10, borderRadius: 5},
  dayTitle: {fontSize: 16, fontWeight: '700', color: C.textDark},
  dayEmpty: {fontSize: 13, color: C.textLight, textAlign: 'left'},
  linkBtn: {flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 4, paddingHorizontal: 6},
  linkText: {fontSize: 13, fontWeight: '700', color: C.oceanMid},
  leg: {fontSize: 12, color: C.textLight, marginLeft: 40, marginVertical: 2, textAlign: 'left'},
  stop: {flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4},
  stopNum: {width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center'},
  stopNumText: {fontSize: 13, fontWeight: '700', color: C.white},
  stopName: {flex: 1, fontSize: 14.5, fontWeight: '600', color: C.textDark, textAlign: 'left'},

  mapHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingBottom: 8,
    backgroundColor: C.cream,
  },
  mapTitle: {fontSize: 18, fontWeight: '700', color: C.oceanDeep},
  mapActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: 16,
    paddingBottom: 10,
    backgroundColor: C.cream,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.line,
  },
  chipText: {fontSize: 13, fontWeight: '700', color: C.oceanMid},

  sheetBackdrop: {flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.35)'},
  sheet: {
    backgroundColor: C.white,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 20,
    paddingTop: 18,
    gap: 4,
  },
  sheetTitle: {fontSize: 17, fontWeight: '700', color: C.textDark, marginBottom: 6, textAlign: 'left'},
  sheetBody: {fontSize: 13.5, color: C.textMid, marginBottom: 6, textAlign: 'left'},
  sheetRow: {paddingVertical: 13, borderTopWidth: 1, borderTopColor: C.line},
  sheetRowText: {fontSize: 15, fontWeight: '600', color: C.textDark, textAlign: 'left'},
  sheetRowSub: {fontSize: 12.5, color: C.textLight, marginTop: 2, textAlign: 'left'},
  townSheet: {maxHeight: '80%'},
  townList: {flexGrow: 0},
  townRow: {flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12},
  doneBtn: {justifyContent: 'center', paddingVertical: 13, marginTop: 10},
  towns: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 12,
    backgroundColor: C.white,
    borderWidth: 1,
    borderColor: C.line,
  },
  townsText: {flex: 1, fontSize: 14, fontWeight: '600', color: C.textDark, textAlign: 'left'},
});

export default OwnTripScreen;
