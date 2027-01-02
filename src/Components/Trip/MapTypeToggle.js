/**
 * Map / Satellite, for the trip maps and the place search map.
 *
 * Satellite is the "hybrid" map type: the photo with road and place names
 * over it, so a fort or a beach is recognisable and still named. Both kinds
 * are drawn by the phone's map SDK at no cost per view; nothing is fetched
 * from the server to switch.
 *
 * The choice is remembered on the phone and shared by the day map, the
 * whole-trip map and the search map, so a traveller who prefers the photo is
 * not switching it back on every day.
 */
import React, {useCallback, useEffect, useState} from 'react';
import {StyleSheet, TouchableOpacity} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Ionicons from 'react-native-vector-icons/Ionicons';
import {useTranslation} from 'react-i18next';
import PropTypes from 'prop-types';
import GlobalText from '../Customs/Text';
import {C} from '../Marketplace/theme';

const STORAGE_KEY = 'tripMapType';
const SATELLITE = 'hybrid';
const STANDARD = 'standard';

// Read once, as the app starts (this module is loaded with the screens that
// use it), and kept: a map that opened on the map's tiles and then switched to
// the stored satellite loaded two sets of tiles, the first for nothing.
let remembered = null;
const reading = AsyncStorage.getItem(STORAGE_KEY)
  .then(value => {
    // Unless a choice was made in the meantime, which is the newer one.
    if (remembered === null) {
      remembered = value === SATELLITE ? SATELLITE : STANDARD;
    }
  })
  .catch(() => {
    if (remembered === null) {
      remembered = STANDARD;
    }
  });

/**
 * `[mapType, toggle]` for <MapView mapType={mapType}>.
 *
 * `mapType` is null until the stored choice is known, which is only in the
 * first moments after the app starts: render the map once it is not, so it
 * loads one kind of tile.
 */
export const useMapType = () => {
  const [mapType, setMapType] = useState(remembered);

  useEffect(() => {
    if (remembered !== null) {
      return undefined;
    }
    let live = true;
    reading.then(() => {
      if (live) {
        setMapType(current => current ?? remembered);
      }
    });
    return () => {
      live = false;
    };
  }, []);

  const toggle = useCallback(() => {
    setMapType(current => {
      const next = current === SATELLITE ? STANDARD : SATELLITE;
      remembered = next;
      AsyncStorage.setItem(STORAGE_KEY, next).catch(() => {});
      return next;
    });
  }, []);

  return [mapType, toggle];
};

/** The button: names the look it switches to. */
const MapTypeToggle = ({mapType, onToggle, style}) => {
  const {t} = useTranslation();
  const satellite = mapType === SATELLITE;
  const label = t(satellite ? 'TRIP.MAP_VIEW_MAP' : 'TRIP.MAP_VIEW_SATELLITE');

  return (
    <TouchableOpacity
      style={[s.btn, style]}
      onPress={onToggle}
      activeOpacity={0.8}
      hitSlop={{top: 6, bottom: 6, left: 6, right: 6}}
      accessibilityRole="button"
      accessibilityLabel={label}>
      <Ionicons
        name={satellite ? 'map-outline' : 'earth'}
        size={17}
        color={C.oceanMid}
      />
      <GlobalText text={label} style={s.txt} numberOfLines={1} />
    </TouchableOpacity>
  );
};

MapTypeToggle.propTypes = {
  mapType: PropTypes.string.isRequired,
  onToggle: PropTypes.func.isRequired,
  style: PropTypes.oneOfType([PropTypes.object, PropTypes.array]),
};

const s = StyleSheet.create({
  btn: {
    position: 'absolute',
    top: 14,
    right: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    height: 38,
    borderRadius: 19,
    backgroundColor: C.white,
    // A hairline, and no shadow: on the map's satellite photo the shadow
    // showed as a dark smudge round the pill's edges.
    borderWidth: 1,
    borderColor: C.line,
  },
  txt: {fontSize: 13, fontWeight: '700', color: C.oceanMid},
});

export default MapTypeToggle;
