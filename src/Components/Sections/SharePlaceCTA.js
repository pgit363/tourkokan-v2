/**
 * SharePlaceCTA — the Home banner for the "Share your place" campaign.
 *
 * Sits beside VendorCTA and is built like it (gradient card, kicker, action
 * pill) so the two read as siblings: one asks businesses to list themselves,
 * this asks everyone else for the public places only locals know — a wadi, a
 * viewpoint, a bus stop.
 *
 * The points are the server's (`community/options`), asked once for a
 * signed-in account and read from the store after that. Until they are
 * known the card says "earn points" without a number, rather than print one
 * an admin may since have changed. Guests see the card too: the share screen
 * asks them to sign in.
 */
import React, {useEffect, useRef} from 'react';
import {View, Text, TouchableOpacity, StyleSheet} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import Ionicons from 'react-native-vector-icons/Ionicons';
import {useTranslation} from 'react-i18next';
import STRING from '../../Services/Constants/STRINGS';
import {isGuestUser} from '../Common/GuestGateModal';
import {useCommunityOptions} from '../../Services/community';
import {pointsFor} from '../../Services/communityPlace';

const C = {
  forest: '#2E5C3A',
  forestDeep: '#1A3320',
  white: '#FFFFFF',
  sand: '#E4B23E',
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
        activeOpacity={0.9}
        accessibilityRole="button"
        onPress={() => navigation.navigate(STRING.SCREEN.SHARE_PLACE)}>
        <LinearGradient
          colors={[C.forest, C.forestDeep]}
          start={{x: 0, y: 0}}
          end={{x: 1, y: 1}}
          style={s.card}>
          <View style={s.badge}>
            <Text style={s.badgeText}>
              {points
                ? t('COMMUNITY.CTA_TAG', {count: points})
                : t('COMMUNITY.CTA_TAG_NO_POINTS')}
            </Text>
          </View>

          <Text style={s.kicker}>{t('COMMUNITY.CTA_KICKER')}</Text>
          <Text style={s.title}>{t('COMMUNITY.CTA_TITLE')}</Text>
          <Text style={s.desc}>
            {points
              ? t('COMMUNITY.CTA_DESC', {count: points})
              : t('COMMUNITY.CTA_DESC_NO_POINTS')}
          </Text>

          <View style={s.action}>
            <Ionicons name="location" size={15} color={C.forest} />
            <Text style={s.actionText}>{t('COMMUNITY.CTA_ACTION')}</Text>
            <Ionicons name="arrow-forward" size={16} color={C.forest} />
          </View>
        </LinearGradient>
      </TouchableOpacity>
    </View>
  );
};

const s = StyleSheet.create({
  wrap: {paddingHorizontal: 20, marginTop: 8, marginBottom: 4},
  card: {borderRadius: 18, padding: 16, overflow: 'hidden'},
  badge: {
    position: 'absolute',
    top: 12,
    right: 12,
    backgroundColor: C.sand,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#3A2A00',
    textTransform: 'uppercase',
  },
  kicker: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: 'rgba(255,255,255,0.8)',
    maxWidth: '70%',
  },
  title: {
    fontSize: 19,
    fontWeight: '800',
    color: C.white,
    marginTop: 4,
    maxWidth: '82%',
  },
  desc: {
    fontSize: 12.5,
    color: 'rgba(255,255,255,0.92)',
    marginTop: 4,
    maxWidth: '90%',
    lineHeight: 18,
  },
  action: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: C.white,
    borderRadius: 10,
    paddingHorizontal: 13,
    paddingVertical: 8,
    marginTop: 12,
  },
  actionText: {fontSize: 13, fontWeight: '800', color: C.forest},
});

export default SharePlaceCTA;
