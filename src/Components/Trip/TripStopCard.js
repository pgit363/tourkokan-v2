/**
 * TripStopCard — one place in a planned trip.
 *
 * Made for the itinerary rather than borrowed from a list. The plan's facts
 * (when, whose choice, where they sleep) and the place's (photo, town,
 * rating, what kind of place) read as one card, left-aligned, so a day scans
 * top to bottom like a list of things to do.
 *
 * It replaces PackageCard here. That card is a list row: its title sits
 * right-aligned, a place with no photo gets a grey "image not available"
 * box, and it has nowhere for the time or the model's note, which ended up
 * floating outside it.
 *
 * A place with no photo gets its category's art, as the site search does, so
 * a day of photo-less places is still a row of visibly different things. The
 * traveller's own pasted pins get a pin tile and no town or rating — there is
 * no row behind them to read either from.
 */
import React from 'react';
import {Linking, StyleSheet, TouchableOpacity, View} from 'react-native';
import PropTypes from 'prop-types';
import Ionicons from 'react-native-vector-icons/Ionicons';
import {useTranslation} from 'react-i18next';
import {AWS_URL} from '@env';
import GlobalText from '../Customs/Text';
import CachedImage from '../Customs/CachedImage';
import CategoryArt from '../Common/CategoryArt';
import {C} from '../Marketplace/theme';
import {formatClock} from '../../Services/CommonMethods';
import {categoryNames} from '../../Services/trip';
import {useResponsive} from '../../Services/responsive';

/** The place's main image, else its first gallery photo — as the lists pick. */
export const photoOf = site => {
  if (site.image) {
    return `${AWS_URL}${site.image}`;
  }
  const path = site.gallery?.[0]?.path;
  return path ? `${AWS_URL}${path}` : null;
};

/**
 * In an editable plan the same card also takes the edits, so the plan is
 * rearranged where it is read: hold it to drag (`onLongPress`), tap its time
 * to change it (`onTimePress`), or ⋮ for the rest (`onMore`). `isActive` is
 * the card being dragged.
 */
const TripStopCard = ({
  stop,
  picked,
  onPress,
  onLongPress,
  onTimePress,
  onMore,
  isActive,
}) => {
  const {t, i18n} = useTranslation();
  const {ms} = useResponsive();
  const site = stop.site || {};
  const mr = i18n.language === 'mr';

  const name = mr && site.mr_name ? site.mr_name : site.name;
  const town = (mr && site.town_mr) || site.town;
  // Only a real rating. The server sends null for a place nobody has rated.
  const rating =
    Number(site.rating_avg_rate) > 0
      ? Number(site.rating_avg_rate).toFixed(1)
      : null;
  const kind = site.custom ? null : categoryNames(site)[0];
  const time = formatClock(stop.arrive, t);
  const photo = photoOf(site);
  const thumb = ms(84);
  // A stay the server added has no note of the model's to show.
  const note = stop.note || (stop.stay ? t('TRIP.STAY_NOTE') : '');

  const meta = [
    town ? {key: 'town', icon: 'location-outline', text: town} : null,
    rating ? {key: 'rating', icon: 'star', text: rating, star: true} : null,
    kind ? {key: 'kind', text: kind} : null,
  ].filter(Boolean);

  // The cheapest live room or stay package at this place, from the
  // marketplace — "From ₹2,400 / night", in the format and the unit words
  // the listings themselves use. Absent when nothing is listed.
  const unit = String(site.stay_from?.unit || 'per_night').replace(/^per_/, '');
  const price =
    Number(site.stay_from?.price) > 0
      ? t('TRIP.STAY_FROM', {
          price: '₹' + Number(site.stay_from.price).toLocaleString('en-IN'),
          unit: t('MARKETPLACE.UNITS.' + unit, {
            defaultValue: unit.replace(/_/g, ' '),
          }),
        })
      : null;

  return (
    <TouchableOpacity
      style={[s.card, stop.stay && s.cardStay, isActive && s.cardActive]}
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={250}
      disabled={isActive}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityLabel={[time, name].filter(Boolean).join(', ')}>
      <View style={s.top}>
        <View style={[s.thumb, {width: thumb, height: thumb}]}>
          {photo ? (
            <CachedImage
              source={{uri: photo}}
              style={StyleSheet.absoluteFill}
              resizeMode="cover"
            />
          ) : (
            <CategoryArt
              categories={site.categories}
              iconName={site.custom ? 'map-marker' : undefined}
              style={StyleSheet.absoluteFill}
            />
          )}
        </View>

        <View style={s.info}>
          <View style={s.head}>
            {!!time &&
              (onTimePress ? (
                <TouchableOpacity
                  style={[s.timeChip, s.timeChipEdit]}
                  onPress={onTimePress}
                  accessibilityRole="button"
                  accessibilityLabel={t('TRIP.EDIT_CHANGE_TIMES')}
                  hitSlop={{top: 6, bottom: 6, left: 4, right: 4}}>
                  <Ionicons name="time-outline" size={12} color={C.oceanMid} />
                  <GlobalText text={time} style={s.timeTxt} />
                  <Ionicons name="pencil" size={10} color={C.oceanMid} />
                </TouchableOpacity>
              ) : (
                <View style={s.timeChip}>
                  <Ionicons name="time-outline" size={12} color={C.oceanMid} />
                  <GlobalText text={time} style={s.timeTxt} />
                </View>
              ))}
            {/* Where they sleep that night — the server closes each night
                with one when they asked for a stay. */}
            {!!stop.stay && (
              <View style={[s.chip, s.chipStay]}>
                <Ionicons name="bed-outline" size={11} color={C.sandMid} />
                <GlobalText
                  text={t('TRIP.STAY_CHIP')}
                  style={[s.chipTxt, s.chipTxtStay]}
                />
              </View>
            )}
            {picked && (
              <View style={s.chip}>
                <GlobalText text={t('TRIP.YOURS')} style={s.chipTxt} />
              </View>
            )}
          </View>

          <View style={s.nameRow}>
            <GlobalText text={name} style={s.name} numberOfLines={2} />
            {!!site.verified && (
              <Ionicons name="shield-checkmark" size={14} color={C.oceanMid} />
            )}
          </View>

          {meta.length > 0 && (
            <View style={s.meta}>
              {meta.map((m, i) => (
                <View key={m.key} style={s.metaItem}>
                  {i > 0 && <GlobalText text="·" style={s.metaDot} />}
                  {!!m.icon && (
                    <Ionicons
                      name={m.icon}
                      size={12}
                      color={m.star ? C.sandMid : C.textLight}
                    />
                  )}
                  <GlobalText
                    text={m.text}
                    style={s.metaTxt}
                    numberOfLines={1}
                  />
                </View>
              ))}
            </View>
          )}

          {/* Tapping the card opens the place's page, where these rooms
              are listed with the enquiry button. */}
          {!!price && (
            <View style={s.price}>
              <Ionicons name="pricetag-outline" size={12} color={C.sandMid} />
              <GlobalText text={price} style={s.priceTxt} />
            </View>
          )}
        </View>

        {(!!site.phone || !!onMore) && (
          <View style={s.side}>
            {/* The live number from the row, so a traveller can ring ahead. */}
            {!!site.phone && (
              <TouchableOpacity
                style={s.call}
                accessibilityRole="button"
                accessibilityLabel={t('TRIP.CALL')}
                hitSlop={{top: 6, bottom: 6, left: 6, right: 6}}
                onPress={() => Linking.openURL(`tel:${site.phone}`)}>
                <Ionicons name="call-outline" size={16} color={C.oceanMid} />
              </TouchableOpacity>
            )}
            {!!onMore && (
              <TouchableOpacity
                style={s.more}
                accessibilityRole="button"
                accessibilityLabel={t('TRIP.EDIT_MORE_FOR', {place: name})}
                hitSlop={{top: 6, bottom: 6, left: 6, right: 6}}
                onPress={onMore}>
                <Ionicons
                  name="ellipsis-vertical"
                  size={16}
                  color={C.textMid}
                />
              </TouchableOpacity>
            )}
          </View>
        )}
      </View>

      {!!note && <GlobalText text={note} style={s.note} />}
    </TouchableOpacity>
  );
};

TripStopCard.propTypes = {
  stop: PropTypes.object.isRequired,
  picked: PropTypes.bool,
  onPress: PropTypes.func,
  onLongPress: PropTypes.func,
  onTimePress: PropTypes.func,
  onMore: PropTypes.func,
  isActive: PropTypes.bool,
};

const s = StyleSheet.create({
  card: {
    backgroundColor: C.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: C.line,
    padding: 10,
    gap: 8,
  },
  // The night's stay: the same card on a warmer edge, so the end of each day
  // reads at a glance.
  cardStay: {borderColor: 'rgba(196,151,42,0.45)'},
  // Lifted while it is being dragged: a stronger edge and a shadow, with no
  // border+elevation pair on the same view (that draws a square on Android).
  cardActive: {borderColor: C.oceanMid, borderWidth: 1.5, opacity: 0.96},
  timeChipEdit: {borderWidth: 1, borderColor: 'rgba(27,107,123,0.25)'},
  side: {alignItems: 'center', gap: 8},
  more: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.04)',
  },
  top: {flexDirection: 'row', alignItems: 'flex-start', gap: 12},
  thumb: {borderRadius: 12, overflow: 'hidden', backgroundColor: C.cream},
  info: {flex: 1, minWidth: 0, gap: 4},
  head: {flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6},
  timeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(27,107,123,0.08)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  timeTxt: {fontSize: 12, fontWeight: '800', color: C.oceanMid},
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(27,107,123,0.12)',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  chipStay: {backgroundColor: C.sandPale},
  chipTxt: {fontSize: 10, fontWeight: '800', color: C.oceanMid},
  chipTxtStay: {color: C.sandMid},
  nameRow: {flexDirection: 'row', alignItems: 'center', gap: 6},
  name: {
    flexShrink: 1,
    fontSize: 16,
    fontWeight: '800',
    color: C.textDark,
    textAlign: 'left',
  },
  meta: {flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', rowGap: 2},
  metaItem: {flexDirection: 'row', alignItems: 'center', gap: 3},
  metaDot: {fontSize: 12.5, color: C.textLight, marginHorizontal: 5},
  metaTxt: {fontSize: 12.5, color: C.textMid},
  price: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: C.sandPale,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  priceTxt: {fontSize: 12, fontWeight: '800', color: C.sandMid},
  call: {
    width: 34,
    height: 34,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(27,107,123,0.08)',
  },
  note: {
    fontSize: 12.5,
    color: C.textLight,
    lineHeight: 18,
    textAlign: 'left',
    paddingHorizontal: 2,
  },
});

export default TripStopCard;
