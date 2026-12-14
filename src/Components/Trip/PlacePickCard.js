/**
 * PlacePickCard — the place behind a tapped pin on the picking map.
 *
 * A place is chosen by what it looks like and where it is as much as by its
 * name, so the card shows the photo (its main image, else its first gallery
 * photo; its category's art when it has none, as the trip's own cards do),
 * the town, the rating and what kind of place it is, above the one action
 * the map is there for: adding it to the trip.
 */
import React from 'react';
import {StyleSheet, TouchableOpacity, View} from 'react-native';
import PropTypes from 'prop-types';
import Ionicons from 'react-native-vector-icons/Ionicons';
import {useTranslation} from 'react-i18next';
import GlobalText from '../Customs/Text';
import CachedImage from '../Customs/CachedImage';
import CategoryArt from '../Common/CategoryArt';
import AddToTripButton from './AddToTripButton';
import {photoOf} from './TripStopCard';
import {C} from '../Marketplace/theme';
import {categoryNames} from '../../Services/trip';
import {useResponsive} from '../../Services/responsive';

const PlacePickCard = ({place, navigation, onClose}) => {
  const {t, i18n} = useTranslation();
  const {ms} = useResponsive();
  const mr = i18n.language === 'mr';

  const name = mr && place.mr_name ? place.mr_name : place.name;
  const town = (mr && place.town_mr) || place.town;
  // Only a real rating: the server sends null for a place nobody has rated.
  const rating =
    Number(place.rating_avg_rate) > 0
      ? Number(place.rating_avg_rate).toFixed(1)
      : null;
  const kind = categoryNames(place)[0];
  const photo = photoOf(place);
  const size = ms(96);

  return (
    <View style={s.card}>
      <View style={s.top}>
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

        <View style={s.info}>
          <View style={s.nameRow}>
            <GlobalText text={name} style={s.name} numberOfLines={2} />
            {!!place.verified && (
              <Ionicons name="shield-checkmark" size={15} color={C.oceanMid} />
            )}
          </View>

          {!!town && (
            <View style={s.metaRow}>
              <Ionicons name="location-outline" size={14} color={C.textLight} />
              <GlobalText text={town} style={s.meta} numberOfLines={1} />
            </View>
          )}

          {(!!rating || !!kind) && (
            <View style={s.metaRow}>
              {!!rating && (
                <>
                  <Ionicons name="star" size={13} color={C.sandMid} />
                  <GlobalText text={rating} style={s.metaStrong} />
                </>
              )}
              {!!rating && !!kind && <GlobalText text="·" style={s.meta} />}
              {!!kind && (
                <GlobalText text={kind} style={s.meta} numberOfLines={1} />
              )}
            </View>
          )}
        </View>

        <TouchableOpacity
          style={s.close}
          onPress={onClose}
          hitSlop={{top: 10, bottom: 10, left: 10, right: 10}}
          accessibilityRole="button"
          accessibilityLabel={t('TRIP.BACK')}>
          <Ionicons name="close" size={18} color={C.textLight} />
        </TouchableOpacity>
      </View>

      <AddToTripButton siteId={place.id} navigation={navigation} />
    </View>
  );
};

PlacePickCard.propTypes = {
  place: PropTypes.object.isRequired,
  navigation: PropTypes.object.isRequired,
  onClose: PropTypes.func.isRequired,
};

const s = StyleSheet.create({
  // No border or shadow of its own: it sits in the map screen's floating
  // card, which has the elevation (a border on an elevated view draws a halo
  // on Android).
  card: {gap: 12, padding: 12},
  top: {flexDirection: 'row', alignItems: 'flex-start', gap: 12},
  thumb: {
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: C.sandPale,
  },
  info: {flex: 1, gap: 6, paddingTop: 2},
  nameRow: {flexDirection: 'row', alignItems: 'center', gap: 6},
  name: {flexShrink: 1, fontSize: 16, fontWeight: '700', color: C.textDark, textAlign: 'left'},
  metaRow: {flexDirection: 'row', alignItems: 'center', gap: 4},
  meta: {flexShrink: 1, fontSize: 13, color: C.textMid, textAlign: 'left'},
  metaStrong: {fontSize: 13, fontWeight: '700', color: C.textDark},
  close: {padding: 2},
});

export default PlacePickCard;
