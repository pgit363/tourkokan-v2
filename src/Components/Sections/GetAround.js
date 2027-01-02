/**
 * GetAround — the home screen's shortcuts: eight tiles for the things people
 * come back for (buses, stays, their trips, emergency numbers, the gallery,
 * categories, sharing a place, messages).
 *
 * Four to a row on a phone, all eight in one row on a tablet. The share tile
 * carries the campaign's points once the server has said them (SharePlaceCTA
 * asks), and the messages tile the unread count the bell shows.
 */
import React from 'react';
import {View, Text, TouchableOpacity, StyleSheet, Image} from 'react-native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import {useTranslation} from 'react-i18next';
import {useSelector} from 'react-redux';
import PropTypes from 'prop-types';
import STRING from '../../Services/Constants/STRINGS';
import {useCommunityOptions} from '../../Services/community';
import {pointsFor} from '../../Services/communityPlace';
import {useResponsive} from '../../Services/responsive';
import {openWithTimetable} from '../../Services/Timetable/offlineTimetable';

const TILES = [
  {
    key: 'bus',
    icon: 'bus-outline',
    // The red MSRTC (ST) bus, as on the Next buses card.
    image: require('../../Assets/Images/Bus1_png_high.png'),
    bg: '#FBF3DC',
    fg: '#7A5A0E',
    label: 'HOME.TILE_BUS',
    online: true,
    // Open with no connection when the timetable is on the phone (TK-11).
    timetable: true,
    screen: () => STRING.SCREEN.BUS_ROUTE_LIST,
  },
  {
    key: 'stays',
    icon: 'bed-outline',
    bg: '#E6F4F6',
    fg: '#16606E',
    label: 'HOME.TILE_STAYS',
    online: true,
    screen: () => STRING.SCREEN.MARKETPLACE,
  },
  {
    key: 'trips',
    icon: 'map-outline',
    bg: '#F8E3D9',
    fg: '#9C4221',
    label: 'HOME.TILE_MY_TRIPS',
    screen: () => STRING.SCREEN.MY_TRIPS,
  },
  {
    key: 'emergency',
    icon: 'medkit-outline',
    bg: '#FBE4E2',
    fg: '#A32A1F',
    label: 'HOME.TILE_EMERGENCY',
    screen: () => STRING.SCREEN.EMERGENCY,
  },
  // Tabs are registered under their translated names.
  {
    key: 'gallery',
    icon: 'images-outline',
    bg: '#E8ECF2',
    fg: '#3F5A73',
    label: 'HOME.TILE_GALLERY',
    screen: t => t('SCREEN.GALLERY'),
  },
  {
    key: 'categories',
    icon: 'grid-outline',
    bg: '#E5EFE7',
    fg: '#2E5C3A',
    label: 'HOME.TILE_CATEGORIES',
    screen: t => t('SCREEN.CATEGORIES'),
  },
  {
    key: 'share',
    icon: 'location-outline',
    bg: '#E5EFE7',
    fg: '#2E5C3A',
    label: 'HOME.TILE_SHARE',
    screen: () => STRING.SCREEN.SHARE_PLACE,
  },
  {
    key: 'messages',
    icon: 'chatbubble-ellipses-outline',
    bg: '#E6F4F6',
    fg: '#16606E',
    label: 'HOME.TILE_MESSAGES',
    online: true,
    screen: () => STRING.SCREEN.INBOX,
  },
];

const GetAround = ({navigation, ensureOnline}) => {
  const {t} = useTranslation();
  const {isTablet} = useResponsive();
  const unread = useSelector(st => st.notifications.unreadCount);
  const {options} = useCommunityOptions();
  const points = pointsFor(options, 'place_contributed');

  const badgeFor = key => {
    if (key === 'share' && points) {
      return `+${points}`;
    }
    if (key === 'messages' && unread > 0) {
      return unread > 99 ? '99+' : String(unread);
    }
    return null;
  };

  const open = tile => {
    const go = () => navigation.navigate(tile.screen(t));
    if (tile.timetable && ensureOnline) {
      openWithTimetable(ensureOnline)(go);
    } else if (tile.online && ensureOnline) {
      ensureOnline(go);
    } else {
      go();
    }
  };

  return (
    <View style={s.section}>
      <Text style={s.title}>{t('HOME.GET_AROUND')}</Text>
      <View style={s.grid}>
        {TILES.map(tile => {
          const badge = badgeFor(tile.key);
          const label = t(tile.label);
          const oneWord = !label.includes(' ');
          return (
            <TouchableOpacity
              key={tile.key}
              style={[s.tile, {width: isTablet ? '12.5%' : '25%'}]}
              onPress={() => open(tile)}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel={label}>
              <View style={[s.icon, {backgroundColor: tile.bg}]}>
                {tile.image ? (
                  <Image source={tile.image} style={s.image} resizeMode="contain" />
                ) : (
                  <Ionicons name={tile.icon} size={26} color={tile.fg} />
                )}
                {!!badge && (
                  <View style={s.badge}>
                    <Text style={s.badgeText}>{badge}</Text>
                  </View>
                )}
              </View>
              {/* A one-word label shrinks to fit rather than break mid-word
                  under a large system font; two words wrap at the space.
                  Only one-word labels shrink: on Android, shrink-to-fit on a
                  wrapped label drops its second line ("माझ्या ट्रिप्स"
                  showed as "माझ्या"). */}
              <Text
                style={s.label}
                numberOfLines={oneWord ? 1 : 2}
                adjustsFontSizeToFit={oneWord}
                minimumFontScale={0.75}>
                {label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
};

GetAround.propTypes = {
  navigation: PropTypes.object.isRequired,
  ensureOnline: PropTypes.func,
};

const s = StyleSheet.create({
  section: {paddingHorizontal: 20, marginTop: 26},
  title: {fontSize: 19, fontWeight: '800', color: '#1C1917', marginBottom: 12},
  grid: {flexDirection: 'row', flexWrap: 'wrap', rowGap: 14},
  tile: {alignItems: 'center', gap: 7, paddingHorizontal: 2},
  icon: {
    width: 60,
    height: 60,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  image: {width: 36, height: 34},
  badge: {
    position: 'absolute',
    top: -6,
    right: -8,
    minWidth: 22,
    height: 20,
    paddingHorizontal: 6,
    borderRadius: 10,
    backgroundColor: '#0D3D4A',
    borderWidth: 2,
    borderColor: '#FAF7F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {fontSize: 10.5, fontWeight: '800', color: '#FFFFFF'},
  // The full tile width, not the text's own: sized to its measured width,
  // Android drew the text a hair wider, wrapped it, and clipped the second
  // line (in Marathi, "माझ्या ट्रिप्स" showed as "माझ्या").
  label: {
    alignSelf: 'stretch',
    fontSize: 12.5,
    // Room for Devanagari's vowel signs above and below the line.
    lineHeight: 17,
    fontWeight: '500',
    color: '#1C1917',
    textAlign: 'center',
  },
});

export default GetAround;
