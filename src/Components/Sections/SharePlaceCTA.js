/**
 * SharePlaceCTA — the Home card for the "Share your place" campaign: one
 * light row asking everyone for the public places only locals know — a wadi,
 * a viewpoint, a bus stop — and what sharing one earns.
 *
 * The points are the server's (`community/options`), asked once for a
 * signed-in account and read from the store after that. Until they are
 * known the card says "earn points" without a number, rather than print one
 * an admin may since have changed. Guests see the card too: the share screen
 * asks them to sign in.
 */
import React, {useEffect, useRef} from 'react';
import {View, Text, TouchableOpacity, StyleSheet} from 'react-native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import {useTranslation} from 'react-i18next';
import STRING from '../../Services/Constants/STRINGS';
import {isGuestUser} from '../Common/GuestGateModal';
import {useCommunityOptions} from '../../Services/community';
import {pointsFor} from '../../Services/communityPlace';

const C = {
  forest: '#2E5C3A',
  pale: '#E5EFE7',
  line: '#C9DCCD',
  ink: '#1C1917',
  white: '#FFFFFF',
};

const SharePlaceCTA = ({navigation}) => {
  const {t} = useTranslation();
  const {options, load} = useCommunityOptions();
  const points = pointsFor(options, 'place_contributed');
  const asked = useRef(false);

  // Once per mount of Home, and only while the store has none: signing in
  // from a guest session remounts Home, so the new account asks again.
  useEffect(() => {
    if (asked.current || options) {
      return;
    }
    asked.current = true;
    isGuestUser()
      .then(guest => {
        if (!guest) {
          load(null, navigation);
        }
      })
      .catch(() => {});
  }, [load, options, navigation]);

  return (
    <View style={s.wrap}>
      <TouchableOpacity
        style={s.card}
        activeOpacity={0.85}
        accessibilityRole="button"
        onPress={() => navigation.navigate(STRING.SCREEN.SHARE_PLACE)}>
        <View style={s.icon}>
          <Ionicons name="location" size={21} color={C.white} />
        </View>
        <View style={s.text}>
          <Text style={s.title}>{t('COMMUNITY.CTA_TITLE')}</Text>
          <Text style={s.sub}>
            {points
              ? t('COMMUNITY.CTA_SHORT', {count: points})
              : t('COMMUNITY.CTA_SHORT_NO_POINTS')}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={C.forest} />
      </TouchableOpacity>
    </View>
  );
};

const s = StyleSheet.create({
  wrap: {paddingHorizontal: 20, marginTop: 16},
  card: {
    minHeight: 76,
    borderRadius: 22,
    backgroundColor: C.pale,
    borderWidth: 1,
    borderColor: C.line,
    paddingVertical: 14,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  icon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: C.forest,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {flex: 1, gap: 2},
  title: {fontSize: 15, lineHeight: 20, fontWeight: '700', color: C.ink},
  sub: {fontSize: 13, lineHeight: 17, fontWeight: '600', color: C.forest},
});

export default SharePlaceCTA;
